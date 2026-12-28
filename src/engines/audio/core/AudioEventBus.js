

export class AudioEventBus {
  #listeners = new Map();

  on(type, callback, options = {}) {
    if (typeof callback !== "function") {
      throw new TypeError("Listener must be a function.");
    }

    const set = this.#listeners.get(type) || new Set();

    this.#listeners.set(type, set);

    const item = {
      callback,
      once: Boolean(options.once)
    };

    set.add(item);

    return () => {
      set.delete(item);

      if (!set.size) {
        this.#listeners.delete(type);
      }
    };
  }

  once(type, callback) {
    return this.on(type, callback, { once: true });
  }

  emit(type, detail = {}) {
    const set = this.#listeners.get(type);

    if (!set) {
      if (type === "audio:error") console.warn("[audio]", detail.error ?? detail);
      return;
    }

    for (const item of [...set]) {
      try {
        item.callback(detail);
      } catch (error) {
        if (type !== "audio:error") {
          this.emit("audio:error", {
            error,
            sourceEvent: type
          });
        }
      }

      if (item.once) {
        set.delete(item);
      }
    }

    if (!set.size) {
      this.#listeners.delete(type);
    }
  }

  clear() {
    this.#listeners.clear();
  }
}
