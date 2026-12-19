

export class MusicManager {
  constructor(trackManager) {
    this.tracks = trackManager;
    this.currentId = null;
    this.serial = 0;
    this.requestGeneration = 0;
  }

  async play(options = {}) {
    const generation = ++this.requestGeneration;
    const previousId = this.currentId;

    const id =
      options.id || `music:${++this.serial}`;

    const track = await this.tracks.play({
      ...options,
      id,
      bus: "music",
      loop: options.loop !== false
    });

    // A newer request may have completed while this one was loading.
    if (generation !== this.requestGeneration) {
      this.tracks.stop(
        id,
        0,
        "music-request-superseded"
      );

      return null;
    }

    this.currentId = id;

    if (previousId && previousId !== id) {
      this.tracks.stop(
        previousId,
        options.crossfade ?? 0.8,
        "music-replaced"
      );
    }

    return track;
  }

  stop(fade = 0.5) {
    ++this.requestGeneration;

    const id = this.currentId;
    this.currentId = null;

    if (!id) return false;

    return this.tracks.stop(
      id,
      fade,
      "music-stop"
    );
  }
}
