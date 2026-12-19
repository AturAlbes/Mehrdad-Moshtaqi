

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
      stopped: false,
      trackId: `ambience-scheduled:${key}`
    };

    this.jobs.set(key, job);

    const scheduleNext = () => {
      if (
        !repeat ||
        job.stopped ||
        this.jobs.get(key) !== job
      ) {
        this.jobs.delete(key);
        return;
      }

      const delay = Math.max(
        0,
        minDelay +
        Math.random() * Math.max(0, maxDelay - minDelay)
      );

      job.timer = setTimeout(run, delay);
    };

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
          id: job.trackId,

          onEnded: () => {
            options.onEnded?.();
            scheduleNext();
          }
        });

        // A looping ambience stays active until explicitly cancelled.
        if (options.loop !== false && repeat) {
          job.looping = true;
        }

      } catch (error) {
        if (!job.stopped) {
          this.engine.events.emit("audio:error", {
            error,
            source: "ambience-scheduler",
            key
          });

          scheduleNext();
        }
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

    if (job.timer) {
      clearTimeout(job.timer);
    }

    this.engine.trackManager?.stop(
      job.trackId,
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
