

export class AmbienceScheduler {
  constructor(engine) {
    this.engine = engine;
    this.jobs = new Map();
  }

  schedule(
    key,
    options,
    {
      minDelay = 10000,
      maxDelay = 30000,
      repeat = true
    } = {}
  ) {
    this.cancel(key);

    const job = {
      timer: null,
      stopped: false
    };

    this.jobs.set(key, job);

    const run = async () => {
      if (
        job.stopped ||
        this.jobs.get(key) !== job
      ) {
        return;
      }

      try {
        await this.engine.ambience.play({
          ...options,
          id: `ambience-scheduled:${key}`
        });
      } catch (error) {
        this.engine.events.emit("audio:error", {
          error,
          source: "ambience-scheduler",
          key
        });
      }

      if (repeat && !job.stopped) {
        const delay =
          minDelay +
          Math.random() *
          Math.max(0, maxDelay - minDelay);

        job.timer = setTimeout(run, delay);
      } else {
        this.jobs.delete(key);
      }
    };

    job.timer = setTimeout(
      run,
      Math.max(0, minDelay)
    );

    return () => this.cancel(key);
  }

  cancel(key) {
    const job = this.jobs.get(key);

    if (!job) return false;

    job.stopped = true;

    clearTimeout(job.timer);

    this.engine.trackManager?.stop(
      `ambience-scheduled:${key}`,
      0.1,
      "schedule-cancelled"
    );

    this.jobs.delete(key);

    return true;
  }

  stopAll() {
    for (const key of [...this.jobs.keys()]) {
      this.cancel(key);
    }
  }
}
