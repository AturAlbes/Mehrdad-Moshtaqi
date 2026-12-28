export class AmbienceManager {
  constructor(trackManager) {
    this.tracks = trackManager;
    this.desired = new Map(); // looping layers that should be audible
    this.ids = new Set();
  }

  async play(options = {}) {
    // A stable id means the same sound is never layered twice by accident.
    const id = options.id || `ambience:${options.key || options.src}`;
    const sceneId = options.sceneId === undefined ? this.tracks.getScene() : options.sceneId;
    const request = { priority: 5, ...options, id, sceneId, bus: "ambience", loop: options.loop !== false };

    if (request.loop) this.desired.set(id, request);
    if (!this.tracks.canPlay()) return null;

    const current = this.tracks.get(id);
    if (current && current.state === "playing" && current.src === options.src && request.loop) {
      current.sceneId = sceneId;
      return current;
    }

    try {
      const track = await this.tracks.play(request);
      if (track) this.ids.add(id);
      return track;
    } catch (error) {
      if (error?.name === "AbortError") return null;
      if (this.desired.get(id) === request) this.desired.delete(id);
      throw error;
    }
  }

  async restore() {
    await Promise.all([...this.desired.values()].map(request =>
      this.play(request).catch(error =>
        this.tracks.events.emit("audio:error", { error, id: request.id }))));
  }

  stop(id, fade = 0.4) {
    this.desired.delete(id);
    this.ids.delete(id);
    return this.tracks.stop(id, fade, "ambience-stop");
  }

  stopScene(sceneId, fade = 0.4) {
    for (const [id, request] of [...this.desired]) {
      if (request.sceneId === sceneId) this.stop(id, fade);
    }
  }

  stopAll(fade = 0.4) {
    for (const id of new Set([...this.ids, ...this.desired.keys()])) this.stop(id, fade);
  }

  destroy() {
    this.stopAll(0);
  }
}
