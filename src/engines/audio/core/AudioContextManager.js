

export class AudioContextManager {
  constructor(options = {}) {
    this.options = options;
    this.context = null;
    this.unlocked = false;
  }

  initialize() {
    if (this.context && this.context.state !== "closed") {
      return this.context;
    }

    const ContextClass =
      globalThis.AudioContext ||
      globalThis.webkitAudioContext;

    if (!ContextClass) {
      throw new Error(
        "Web Audio API is not supported in this browser."
      );
    }

    this.context = new ContextClass(
      this.options.contextOptions
    );

    this.unlocked = this.context.state === "running";

    return this.context;
  }

  async unlock() {
    const context = this.initialize();

    if (context.state !== "running") {
      await context.resume();
    }

    this.unlocked = context.state === "running";

    return this.unlocked;
  }

  async resume() {
    if (!this.context) return false;

    if (this.context.state !== "running") {
      await this.context.resume();
    }

    this.unlocked = this.context.state === "running";

    return this.unlocked;
  }

  async suspend() {
    if (!this.context || this.context.state !== "running") {
      return false;
    }

    await this.context.suspend();

    return true;
  }

  async close() {
    const context = this.context;

    this.context = null;
    this.unlocked = false;

    if (context && context.state !== "closed") {
      await context.close();
    }
  }
}
