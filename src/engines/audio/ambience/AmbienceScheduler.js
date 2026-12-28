import { randomDelay } from "../core/utils.js";

export class AmbienceScheduler {
  constructor(engine) {
    this.engine = engine;
    this.jobs = new Map();
    this.paused = false;
  }

  // Plays a sound "every now and then". Pass repeat:false to play it once.
  schedule(key, options, { minDelay = 10000, maxDelay = 30000, repeat = true } = {}) {
    this.cancel(key);
    const sceneId = options.sceneId === undefined
      ? this.engine.trackManager.getScene()
      : options.sceneId;
    const job = {
      key, options, sceneId, minDelay, maxDelay, repeat,
      trackId: `ambience-scheduled:${key}`, timer: null, run: 0
    };
    this.jobs.set(key, job);
    if (!this.paused && this.engine.enabled) this.#arm(job);
    return () => this.cancel(key);
  }

  #arm(job) {
    clearTimeout(job.timer);
    job.timer = setTimeout(() => this.#run(job), randomDelay(job.minDelay, job.maxDelay));
  }

  #next(job) {
    if (this.paused || this.jobs.get(job.key) !== job) return;
    if (job.repeat) this.#arm(job);
    else this.jobs.delete(job.key);
  }

  async #run(job) {
    if (this.paused || this.jobs.get(job.key) !== job) return;
    const run = ++job.run;
    try {
      const track = await this.engine.trackManager.play({
        priority: 2,
        ...job.options,
        id: job.trackId,
        sceneId: job.sceneId,
        bus: "ambience",
        loop: false,
        onEnded: detail => {
          job.options.onEnded?.(detail);
          if (run === job.run) this.#next(job);
        }
      });
      // Skipped because the browser has not allowed sound yet.
      if (!track) this.#next(job);
    } catch (error) {
      if (run !== job.run) return;
      if (error?.name !== "AbortError") {
        this.engine.events.emit("audio:error", { error, source: "ambience-scheduler", key: job.key });
      }
      this.#next(job);
    }
  }

  cancel(key) {
    const job = this.jobs.get(key);
    if (!job) return false;
    this.jobs.delete(key);
    job.run++;
    clearTimeout(job.timer);
    this.engine.trackManager.stop(job.trackId, 0.1, "schedule-cancelled");
    return true;
  }

  pause() {
    this.paused = true;
    for (const job of this.jobs.values()) {
      job.run++;
      clearTimeout(job.timer);
    }
  }

  resume() {
    if (!this.paused) return;
    this.paused = false;
    for (const job of this.jobs.values()) this.#arm(job);
  }

  stopScene(sceneId) {
    for (const [key, job] of [...this.jobs]) {
      if (job.sceneId === sceneId) this.cancel(key);
    }
  }

  stopAll() {
    for (const key of [...this.jobs.keys()]) this.cancel(key);
    this.paused = false;
  }
}
