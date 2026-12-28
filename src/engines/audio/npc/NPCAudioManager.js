import { randomDelay } from "../core/utils.js";

export class NPCAudioManager {
  constructor(engine) {
    this.engine = engine;
    this.npcs = new Map();
    this.paused = false;
  }

  register(id, { position = { x: 0, y: 0, z: 0 }, sounds = {} } = {}) {
    if (!id) throw new TypeError("NPC id is required.");
    this.unregister(id);
    const npc = { id, position, sounds, active: true, jobs: new Map(), trackIds: new Set(), trackSerial: 0 };
    this.npcs.set(id, npc);
    return npc;
  }

  async play(id, behavior, choice, config = {}) {
    const npc = this.npcs.get(id);
    if (!npc?.active) throw new Error(`NPC ${id} is not registered or active.`);
    const selected = choice || npc.sounds[behavior];
    if (!selected?.src) throw new Error("NPC sound requires src.");

    const trackId = `npc:${id}:${behavior}:${++npc.trackSerial}`;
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
        panning: { mode: "3d", position: config.position || npc.position },
        onEnded: detail => {
          npc.trackIds.delete(detail.id);
          config.onEnded?.(detail);
        }
      });
      if (!track) npc.trackIds.delete(trackId);
      return track;
    } catch (error) {
      npc.trackIds.delete(trackId);
      throw error;
    }
  }

  // Repeats by default. Pass repeat:false for a single play.
  schedule(id, behavior, choice, { minDelay = 5000, maxDelay = 15000, repeat = true, ...config } = {}) {
    const npc = this.npcs.get(id);
    if (!npc?.active) throw new Error("NPC is not active.");
    this.cancel(id, behavior);
    const sceneId = config.sceneId === undefined
      ? this.engine.trackManager.getScene()
      : config.sceneId;
    const job = { behavior, choice, minDelay, maxDelay, repeat, config: { ...config, sceneId }, timer: null, run: 0 };
    npc.jobs.set(behavior, job);
    if (!this.paused && this.engine.enabled) this.#arm(npc, job);
    return () => this.cancel(id, behavior);
  }

  #arm(npc, job) {
    clearTimeout(job.timer);
    const run = ++job.run;
    const alive = () => !this.paused && run === job.run && npc.jobs.get(job.behavior) === job;
    const next = () => {
      if (!alive()) return;
      if (job.repeat) this.#arm(npc, job);
      else npc.jobs.delete(job.behavior);
    };

    job.timer = setTimeout(async () => {
      if (!alive()) return;
      try {
        const track = await this.play(npc.id, job.behavior, job.choice, {
          ...job.config,
          onEnded: detail => {
            job.config.onEnded?.(detail);
            next();
          }
        });
        if (!track) next();
      } catch (error) {
        if (error?.name !== "AbortError") {
          this.engine.events.emit("audio:error", { error, npcId: npc.id, behavior: job.behavior });
        }
        next();
      }
    }, randomDelay(job.minDelay, job.maxDelay));
  }

  cancel(id, behavior) {
    const npc = this.npcs.get(id);
    const job = npc?.jobs.get(behavior);
    if (!job) return false;
    job.run++;
    clearTimeout(job.timer);
    npc.jobs.delete(behavior);
    return true;
  }

  setPosition(id, position) {
    const npc = this.npcs.get(id);
    if (!npc) return false;
    npc.position = position;
    for (const track of this.engine.trackManager.getAll()) {
      if (track.npcId === id) this.engine.spatial.setSourcePosition(track.id, position);
    }
    return true;
  }

  pause() {
    this.paused = true;
    for (const npc of this.npcs.values()) {
      for (const job of npc.jobs.values()) {
        job.run++;
        clearTimeout(job.timer);
      }
    }
  }

  resume() {
    if (!this.paused) return;
    this.paused = false;
    for (const npc of this.npcs.values()) {
      if (!npc.active) continue;
      for (const job of npc.jobs.values()) this.#arm(npc, job);
    }
  }

  stopScene(sceneId) {
    for (const npc of this.npcs.values()) {
      for (const [behavior, job] of [...npc.jobs]) {
        if (job.config.sceneId === sceneId) this.cancel(npc.id, behavior);
      }
    }
  }

  stop(id) {
    const npc = this.npcs.get(id);
    if (!npc) return false;
    npc.active = false;
    for (const behavior of [...npc.jobs.keys()]) this.cancel(id, behavior);
    for (const trackId of [...npc.trackIds]) this.engine.trackManager.stop(trackId, 0.12, "npc-stopped");
    npc.trackIds.clear();
    return true;
  }

  unregister(id) {
    this.stop(id);
    return this.npcs.delete(id);
  }

  stopAll() {
    for (const id of this.npcs.keys()) this.stop(id);
  }
}
