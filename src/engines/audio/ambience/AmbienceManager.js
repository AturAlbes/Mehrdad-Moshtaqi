

export class AmbienceManager {
  constructor(trackManager, events) {
    this.tracks = trackManager;
    this.events = events;
    this.ids = new Set();

    this.unsubscribe = events.on(
      "track:ended",
      ({ id }) => this.ids.delete(id)
    );
  }

  async play(options = {}) {
    const id =
      options.id ||
      `ambience:${options.key || Date.now()}`;

    const track = await this.tracks.play({
      ...options,
      id,
      bus: "ambience",
      loop: options.loop !== false
    });

    this.ids.add(id);

    return track;
  }

  stop(id, fade = 0.4) {
    this.ids.delete(id);

    return this.tracks.stop(
      id,
      fade,
      "ambience-stop"
    );
  }

  stopAll(fade = 0.4) {
    for (const id of [...this.ids]) {
      this.stop(id, fade);
    }
  }

  destroy() {
    this.stopAll(0);
    this.unsubscribe?.();
  }
}
