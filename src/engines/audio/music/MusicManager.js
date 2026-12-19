

export class MusicManager {
  constructor(trackManager) {
    this.tracks = trackManager;
    this.currentId = null;
    this.serial = 0;
  }

  async play(options = {}) {
    const previousId = this.currentId;
    const id = options.id || `music:${++this.serial}`;

    // Start the replacement before fading out the previous music.
    const track = await this.tracks.play({
      ...options,
      id,
      bus: "music",
      loop: options.loop !== false
    });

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
    if (!this.currentId) return false;

    const id = this.currentId;
    this.currentId = null;

    return this.tracks.stop(
      id,
      fade,
      "music-stop"
    );
  }
}
