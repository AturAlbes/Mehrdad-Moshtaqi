

export class MusicManager {
  constructor(trackManager) {
    this.tracks = trackManager;
    this.currentId = null;
    this.serial = 0;
  }

  async play(options = {}) {
    const id =
      options.id ||
      `music:${++this.serial}`;

    const track = await this.tracks.play({
      ...options,
      id,
      bus: "music",
      loop: options.loop !== false
    });

    this.currentId = id;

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
