
/*
 * Mehrdad Moshtaqi Website
 * Event Bus
 * Version: 1.0.0
 *
 * Provides centralized event communication between application modules.
 *
 * Features:
 * - Subscribe and unsubscribe to events.
 * - One-time event listeners.
 * - Multiple listeners per event.
 * - Safe listener removal during event dispatch.
 * - Listener error isolation.
 * - Optional error reporting callback.
 * - Lifecycle cleanup.
 */

const isValidEventName = (value) =>
  typeof value === "string" &&
  value.trim().length > 0;

const isValidListener = (value) =>
  typeof value === "function";

export class EventBus {
  constructor(options = {}) {
    if (
      options === null ||
      typeof options !== "object" ||
      Array.isArray(options)
    ) {
      throw new TypeError(
        "EventBus options must be an object."
      );
    }

    if (
      options.onError !== undefined &&
      !isValidListener(options.onError)
    ) {
      throw new TypeError(
        "EventBus onError must be a function."
      );
    }

    this.listeners = new Map();
    this.onError = options.onError || null;
    this.destroyed = false;
  }

  #assertActive() {
    if (this.destroyed) {
      throw new Error(
        "EventBus has been destroyed."
      );
    }
  }

  #normalizeEventName(eventName) {
    if (!isValidEventName(eventName)) {
      throw new TypeError(
        "Event name must be a non-empty string."
      );
    }

    return eventName.trim();
  }

  on(eventName, listener) {
    this.#assertActive();

    const name = this.#normalizeEventName(eventName);

    if (!isValidListener(listener)) {
      throw new TypeError(
        "Event listener must be a function."
      );
    }

    let eventListeners = this.listeners.get(name);

    if (!eventListeners) {
      eventListeners = new Set();
      this.listeners.set(name, eventListeners);
    }

    const entry = {
      listener,
      once: false,
      active: true
    };

    eventListeners.add(entry);

    return () => {
      this.#removeEntry(name, entry);
    };
  }

  once(eventName, listener) {
    this.#assertActive();

    const name = this.#normalizeEventName(eventName);

    if (!isValidListener(listener)) {
      throw new TypeError(
        "Event listener must be a function."
      );
    }

    let eventListeners = this.listeners.get(name);

    if (!eventListeners) {
      eventListeners = new Set();
      this.listeners.set(name, eventListeners);
    }

    const entry = {
      listener,
      once: true,
      active: true
    };

    eventListeners.add(entry);

    return () => {
      this.#removeEntry(name, entry);
    };
  }

  #removeEntry(eventName, entry) {
    if (!entry.active) {
      return false;
    }

    entry.active = false;

    const eventListeners = this.listeners.get(eventName);

    if (!eventListeners) {
      return false;
    }

    const removed = eventListeners.delete(entry);

    if (eventListeners.size === 0) {
      this.listeners.delete(eventName);
    }

    return removed;
  }

  off(eventName, listener) {
    this.#assertActive();

    const name = this.#normalizeEventName(eventName);

    if (!isValidListener(listener)) {
      throw new TypeError(
        "Event listener must be a function."
      );
    }

    const eventListeners = this.listeners.get(name);

    if (!eventListeners) {
      return false;
    }

    let removed = false;

    for (const entry of [...eventListeners]) {
      if (entry.listener === listener) {
        removed = this.#removeEntry(name, entry) || removed;
      }
    }

    return removed;
  }

  emit(eventName, payload) {
    this.#assertActive();

    const name = this.#normalizeEventName(eventName);
    const eventListeners = this.listeners.get(name);

    if (!eventListeners || eventListeners.size === 0) {
      return {
        emitted: false,
        listenerCount: 0,
        errors: []
      };
    }

    const snapshot = [...eventListeners];
    const errors = [];
    let invoked = 0;

    for (const entry of snapshot) {
      if (!entry.active) {
        continue;
      }

      if (entry.once) {
        this.#removeEntry(name, entry);
      }

      try {
        entry.listener(payload, name);
        invoked += 1;
      } catch (error) {
        errors.push(error);

        if (this.onError) {
          try {
            this.onError(error, {
              eventName: name,
              listener: entry.listener,
              payload
            });
          } catch (reportingError) {
            errors.push(reportingError);
          }
        }
      }
    }

    return {
      emitted: invoked > 0,
      listenerCount: invoked,
      errors
    };
  }

  listenerCount(eventName) {
    this.#assertActive();

    const name = this.#normalizeEventName(eventName);

    return this.listeners.get(name)?.size || 0;
  }

  hasListeners(eventName) {
    return this.listenerCount(eventName) > 0;
  }

  eventNames() {
    this.#assertActive();

    return [...this.listeners.keys()];
  }

  clear(eventName) {
    this.#assertActive();

    if (eventName === undefined) {
      for (const eventListeners of this.listeners.values()) {
        for (const entry of eventListeners) {
          entry.active = false;
        }
      }

      this.listeners.clear();
      return true;
    }

    const name = this.#normalizeEventName(eventName);
    const eventListeners = this.listeners.get(name);

    if (!eventListeners) {
      return false;
    }

    for (const entry of eventListeners) {
      entry.active = false;
    }

    this.listeners.delete(name);

    return true;
  }

  destroy() {
    if (this.destroyed) {
      return;
    }

    this.clear();
    this.onError = null;
    this.destroyed = true;
  }
}

export function createEventBus(options = {}) {
  return new EventBus(options);
}

export default createEventBus;
