

export class NPCAudioManager {
  constructor(engine) {
    this.engine = engine;
    this.npcs = new Map();
  }

  register(id, {
    position = { x: 0, y: 0, z: 0 },
    sounds = {}
  } = {}) {
    if (!id) {
      throw new TypeError("NPC id is required.");
    }

    this.stop(id);

    const npc = {
      id,
      position,
      sounds,
      active: true,
      timers: new Map(),
      trackIds: new Set(),
      generation: 0
    };

    this.npcs.set(id, npc);

    return npc;
  }

  async play(id, behavior, choice, config = {}) {
    const npc = this.npcs.get(id);

    if (!npc || !npc.active) {
      throw new Error(
        `NPC ${id} is not registered or active.`
      );
    }

    const selected =
      choice || npc.sounds[behavior];

    if (!selected?.src) {
      throw new Error("NPC sound requires src.");
    }

    const generation = npc.generation;
    const trackId =
      `npc:${id}:${behavior}:${++npc.generation}`;

    npc.trackIds.add(trackId);

    try {
      const track = await this.engine.trackManager.play({
        ...selected,
        ...config,

        id: trackId,
        bus: config.bus || "npc",
        volume: config.volume ?? 0.3,
        loop: false,

        voiceGroup: `npc:${id}`,
        npcId: id,

        priority: config.priority ?? 1,

        panning: {
          mode: "3d",
          position: config.position || npc.position
        },

        onEnded: ({ id: endedId, reason }) => {
          npc.trackIds.delete(endedId);
          config.onEnded?.({ id: endedId, reason });
        }
      });

      // The NPC may have been stopped during buffer loading.
      if (
        !npc.active ||
        npc.generation !== generation + 1
      ) {
        this.engine.trackManager.stop(
          trackId,
          0,
          "npc-cancelled"
        );

        throw new DOMException(
          "NPC playback cancelled.",
          "AbortError"
        );
      }

      return track;

    } catch (error) {
      npc.trackIds.delete(trackId);
      throw error;
    }
  }

  schedule(
    id,
    behavior,
    choice,
    {
      minDelay = 5000,
      maxDelay = 15000,
      ...config
    } = {}
  ) {
    const npc = this.npcs.get(id);

    if (!npc || !npc.active) {
      throw new Error("NPC is not active.");
    }

    this.cancel(id, behavior);

    const timer = setTimeout(async () => {
      if (
        npc.timers.get(behavior) !== timer ||
        !npc.active
      ) {
        return;
      }

      npc.timers.delete(behavior);

      try {
        await this.play(
          id,
          behavior,
          choice,
          config
        );
      } catch (error) {
        if (error?.name !== "AbortError") {
          this.engine.events.emit("audio:error", {
            error,
            npcId: id,
            behavior
          });
        }
      }
    }, Math.max(
      0,
      minDelay +
      Math.random() *
      Math.max(0, maxDelay - minDelay)
    ));

    npc.timers.set(behavior, timer);

    return () => this.cancel(id, behavior);
  }

  cancel(id, behavior) {
    const npc = this.npcs.get(id);

    if (!npc) return false;

    const timer = npc.timers.get(behavior);

    if (timer) {
      clearTimeout(timer);
    }

    npc.timers.delete(behavior);

    return Boolean(timer);
  }

  setPosition(id, position) {
    const npc = this.npcs.get(id);

    if (!npc) return false;

    npc.position = position;

    for (const track of this.engine.trackManager.getAll()) {
      if (track.npcId === id) {
        this.engine.spatial.setSourcePosition(
          track.id,
          position
        );
      }
    }

    return true;
  }

  stop(id) {
    const npc = this.npcs.get(id);

    if (!npc) return false;

    npc.active = false;
    npc.generation++;

    for (const timer of npc.timers.values()) {
      clearTimeout(timer);
    }

    npc.timers.clear();

    // Stop pending loads as well as already playing tracks.
    for (const trackId of npc.trackIds) {
      this.engine.trackManager.stop(
        trackId,
        0.12,
        "npc-stopped"
      );
    }

    npc.trackIds.clear();

    // Also catch any active track not present in the local set.
    for (const track of this.engine.trackManager.getAll()) {
      if (track.npcId === id) {
        this.engine.trackManager.stop(
          track.id,
          0.12,
          "npc-stopped"
        );
      }
    }

    return true;
  }

  unregister(id) {
    this.stop(id);
    return this.npcs.delete(id);
  }

  stopAll() {
    for (const id of this.npcs.keys()) {
      this.stop(id);
    }
  }
}
