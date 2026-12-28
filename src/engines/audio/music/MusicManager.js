export class MusicManager {
  constructor(trackManager) {
    this.tracks = trackManager;
    this.currentId = null;
    this.desired = null;      // what should be playing (restored after sound off/on)
    this.inFlight = null;
    this.serial = 0;
    this.requestGeneration = 0;
  }

  play(options = {}) {
    const sceneId = options.sceneId === undefined ? this.tracks.getScene() : options.sceneId;
    const request = { ...options, sceneId };

    // Sound is off: remember the request and start it when sound returns.
    if (!this.tracks.canPlay()) {
      this.desired = request;
      return Promise.resolve(null);
    }

    if (!options.restart) {
      // Same music already playing: keep it, never restart from the beginning.
      const current = this.currentId && this.tracks.get(this.currentId);
      if (current && current.state === "playing" && current.src === options.src) {
        ++this.requestGeneration;
        this.#cancelInFlight();
        current.sceneId = sceneId;
        this.desired = request;
        return Promise.resolve(current);
      }
      if (this.inFlight && this.inFlight.src === options.src && this.inFlight.sceneId === sceneId) {
        return this.inFlight.promise;
      }
    }

    this.#cancelInFlight();
    const before = this.desired;
    this.desired = request;
    const id = options.id || `music:${++this.serial}`;
    const flight = { id, src: options.src, sceneId };
    this.inFlight = flight;
    flight.promise = this.#start(id, request, before, ++this.requestGeneration)
      .finally(() => { if (this.inFlight === flight) this.inFlight = null; });
    return flight.promise;
  }

  #cancelInFlight() {
    if (this.inFlight) this.tracks.cancelPending(this.inFlight.id);
    this.inFlight = null;
  }

  async #start(id, request, before, generation) {
    const previousId = this.currentId;
    const crossfade = request.crossfade ?? 0.8;
    let track;

    try {
      track = await this.tracks.play({
        priority: 10,
        ...request,
        id,
        bus: "music",
        loop: request.loop !== false,
        replaceFade: crossfade,
        onEnded: detail => {
          // Non-looping music that finished by itself must not come back later.
          const finished = !detail.reason || detail.reason === "ended";
          if (finished && request.loop === false && this.desired === request) {
            this.desired = null;
            this.currentId = null;
          }
          request.onEnded?.(detail);
        }
      });
    } catch (error) {
      if (generation !== this.requestGeneration || error?.name === "AbortError") return null;
      this.desired = before;
      throw error;
    }

    if (!track) return null;
    this.currentId = id;
    if (previousId && previousId !== id) this.tracks.stop(previousId, crossfade, "music-replaced");
    return track;
  }

  restore() {
    return this.desired ? this.play(this.desired) : Promise.resolve(null);
  }

  // Sound switched off: forget the running track but keep the desired music.
  pause() {
    ++this.requestGeneration;
    this.inFlight = null;
    this.currentId = null;
  }

  stopScene(sceneId, fade = 0.5) {
    if (this.desired?.sceneId !== sceneId) return;
    this.stop(fade);
  }

  stop(fade = 0.5) {
    ++this.requestGeneration;
    this.#cancelInFlight();
    this.desired = null;
    const id = this.currentId;
    this.currentId = null;
    return id ? this.tracks.stop(id, fade, "music-stop") : false;
  }
}
