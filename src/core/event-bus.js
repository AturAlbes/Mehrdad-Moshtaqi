
/*
 * Mehrdad Moshtaqi Website
 * Event Bus
 * Version: 1.1.0
 *
 * Provides centralized event communication between application modules.
 *
 * Features:
 * - Subscribe and unsubscribe to events.
 * - One-time event listeners.
 * - Multiple listeners per event.
 * - Safe listener removal during event dispatch.
 * - Synchronous and asynchronous listener error isolation.
 * - Optional error reporting callback.
 * - Lifecycle cleanup.
 */

const isValidEventName = (value) =>
  typeof value === "string" && value.trim().length > 0;

const isValidListener = (value) =>
  typeof value === "function";

export class EventBus {
  #listeners = new Map();
  #onError;
  #destroyed = false;

  constructor(options = {}) {
    if (
      options === null ||
      typeof options !== "object" ||
      Array.isArray(options)
    ) {
      throw new TypeError("EventBus options must be an object.");
    }

    if (options.onError != null && !isValidListener(options.onError)) {
      throw new TypeError("EventBus onError must be a function.");
    }

    this.#onError = options.onError ?? null;
  }

  #assertActive() {
    if (this.#destroyed) {
      throw new Error("EventBus has been destroyed.");
    }
  }

  #normalizeEventName(eventName) {
    if (!isValidEventName(eventName)) {
      throw new TypeError("Event name must be a non-empty string.");
    }

    return eventName.trim();
  }

  #getOrCreateEntries(name) {
    let entries = this.#listeners.get(name);

    if (!entries) {
      entries = new Set();
      this.#listeners.set(name, entries);
    }

    return entries;
  }

  #removeEntry(name, entry) {
    if (!entry.active) {
      return false;
    }

    entry.active = false;

    const entries = this.#listeners.get(name);

    if (!entries) {
      return false;
    }

    const removed = entries.delete(entry);

    if (entries.size === 0) {
      this.#listeners.delete(name);
    }

    return removed;
  }

  #reportError(error, context) {
    if (!this.#onError) {
      return;
    }

    try {
      const result = this.#onError(error, context);

      if (result && typeof result.then === "function") {
        Promise.resolve(result).catch(() => {
          // Reporting failures must not create unhandled rejections.
        });
      }
    } catch {
      // Reporting failures must not interrupt event dispatch.
    }
  }

  #subscribe(eventName, listener, once) {
    this.#assertActive();

    const name = this.#normalizeEventName(eventName);

    if (!isValidListener(listener)) {
      throw new TypeError("Event listener must be a function.");
    }

    const entry = { listener, once, active: true };
    this.#getOrCreateEntries(name).add(entry);

    return () => this.#removeEntry(name, entry);
  }

  on(eventName, listener) {
    return this.#subscribe(eventName, listener, false);
  }

  once(eventName, listener) {
    return this.#subscribe(eventName, listener, true);
  }

  off(eventName, listener) {
    this.#assertActive();

    const name = this.#normalizeEventName(eventName);

    if (!isValidListener(listener)) {
      throw new TypeError("Event listener must be a function.");
    }

    const entries = this.#listeners.get(name);

    if (!entries) {
      return false;
    }

    let removed = false;

    for (const entry of [...entries]) {
      if (entry.listener === listener) {
        removed = this.#removeEntry(name, entry) || removed;
      }
    }

    return removed;
  }

  emit(eventName, payload) {
    this.#assertActive();

    const name = this.#normalizeEventName(eventName);
    const entries = this.#listeners.get(name);

    if (!entries || entries.size === 0) {
      return { emitted: false, listenerCount: 0, errors: [] };
    }

    const snapshot = [...entries];
    const errors = [];
    let invoked = 0;
    let pending = 0;

    for (const entry of snapshot) {
      if (!entry.active) {
        continue;
      }

      if (entry.once) {
        this.#removeEntry(name, entry);
      }

      try {
        const result = entry.listener(payload, name);
        invoked += 1;

        if (result !== null && result !== undefined) {
          const then = result.then;

          if (typeof then === "function") {
            pending += 1;

            Promise.resolve(result).catch((error) => {
              errors.push(error);
              this.#reportError(error, {
                eventName: name,
                listener: entry.listener,
                payload,
                asynchronous: true
              });
            });
          }
        }
      } catch (error) {
        errors.push(error);
        this.#reportError(error, {
          eventName: name,
          listener: entry.listener,
          payload,
          asynchronous: false
        });
      }
    }

    return {
      emitted: invoked > 0,
      listenerCount: invoked,
      pending,
      errors
    };
  }

  listenerCount(eventName) {
    this.#assertActive();

    const name = this.#normalizeEventName(eventName);
    return this.#listeners.get(name)?.size ?? 0;
  }

  hasListeners(eventName) {
    return this.listenerCount(eventName) > 0;
  }

  eventNames() {
    this.#assertActive();
    return [...this.#listeners.keys()];
  }

  clear(eventName) {
    this.#assertActive();

    if (eventName === undefined) {
      for (const entries of this.#listeners.values()) {
        for (const entry of entries) {
          entry.active = false;
        }
      }

      this.#listeners.clear();
      return true;
    }

    const name = this.#normalizeEventName(eventName);
    const entries = this.#listeners.get(name);

    if (!entries) {
      return false;
    }

    for (const entry of entries) {
      entry.active = false;
    }

    this.#listeners.delete(name);
    return true;
  }

  destroy() {
    if (this.#destroyed) {
      return;
    }

    this.clear();
    this.#onError = null;
    this.#destroyed = true;
  }

  get destroyed() {
    return this.#destroyed;
  }
}

export function createEventBus(options = {}) {
  return new EventBus(options);
}

export default createEventBus;
