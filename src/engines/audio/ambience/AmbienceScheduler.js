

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
      trackId: `ambience-scheduled:${key}`,
      generation: 0
    };

    this.jobs.set(key, job);

    const scheduleNext = () => {
      if (
        job.stopped ||
        this.jobs.get(key) !== job
      ) {
        return;
      }

      if (!repeat) {
        this.jobs.delete(key);
        return;
      }

      const low = Math.max(
        0,
        Number(minDelay) || 0
      );

      const high = Math.max(
        low,
        Number(maxDelay) || low
      );

      job.timer = setTimeout(
        run,
        low + Math.random() * (high - low)
      );
    };

    const run = async () => {
      if (
        job.stopped ||
        this.jobs.get(key) !== job
      ) {
        return;
      }

      const generation = ++job.generation;

      try {
        await this.engine.ambience.play({
          ...options,
          id: job.trackId,

          onEnded: detail => {
            options.onEnded?.(detail);

            if (generation === job.generation) {
              scheduleNext();
            }
          }
        });

        // Looping ambience stays active until cancelled.
        if (options.loop !== false) {
          job.looping = true;
        }

      } catch (error) {
        if (
          !job.stopped &&
          generation === job.generation
        ) {
          this.engine.events.emit("audio:error", {
            error,
            source: "ambience-scheduler",
            key
          });

          scheduleNext();
        }
      }
    };

    const initialLow = Math.max(
      0,
      Number(minDelay) || 0
    );

    job.timer = setTimeout(run, initialLow);

    return () => this.cancel(key);
  }

  cancel(key) {
    const job = this.jobs.get(key);

    if (!job) return false;

    job.stopped = true;
    job.generation++;

    if (job.timer !== null) {
      clearTimeout(job.timer);
    }

    this.engine.trackManager.stop(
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
