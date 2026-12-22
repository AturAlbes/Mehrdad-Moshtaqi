
/*
 * Mehrdad Moshtaqi Website
 * State Manager
 * Version: 1.1.0
 *
 * Manages the central application state.
 *
 * Features:
 * - Encapsulated centralized state management.
 * - Immutable state snapshots.
 * - Safe nested state path access.
 * - State updates, patches and replacement.
 * - Change subscriptions.
 * - Nested synchronous batches with savepoint rollback.
 * - Optional EventBus integration.
 * - Reset and lifecycle cleanup.
 * - Prototype-pollution protection.
 */

const FORBIDDEN_KEYS = new Set([
  "__proto__",
  "prototype",
  "constructor"
]);

const isPlainObject = (value) => {
  if (value === null || typeof value !== "object") {
    return false;
  }

  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
};

const assertSafeKey = (key) => {
  if (FORBIDDEN_KEYS.has(key)) {
    throw new TypeError(`Unsafe state key: "${key}".`);
  }
};

const cloneValue = (value, seen = new WeakMap()) => {
  if (value === null || typeof value !== "object") {
    if (typeof value === "function" || typeof value === "symbol" || typeof value === "bigint") {
      throw new TypeError("State values cannot contain functions, symbols or bigints.");
    }

    return value;
  }

  if (!Array.isArray(value) && !isPlainObject(value)) {
    throw new TypeError("Application state only supports plain objects and arrays.");
  }

  if (seen.has(value)) {
    return seen.get(value);
  }

  const clone = Array.isArray(value)
    ? []
    : Object.create(Object.getPrototypeOf(value));

  seen.set(value, clone);

  for (const key of Object.keys(value)) {
    assertSafeKey(key);

    const descriptor = Object.getOwnPropertyDescriptor(value, key);

    if (!descriptor || !Object.prototype.hasOwnProperty.call(descriptor, "value")) {
      throw new TypeError("Accessor properties are not allowed in application state.");
    }

    Object.defineProperty(clone, key, {
      value: cloneValue(descriptor.value, seen),
      enumerable: true,
      configurable: true,
      writable: true
    });
  }

  return clone;
};

const deepFreeze = (value, seen = new WeakSet()) => {
  if (
    value === null ||
    typeof value !== "object" ||
    seen.has(value)
  ) {
    return value;
  }

  seen.add(value);

  for (const key of Object.keys(value)) {
    deepFreeze(value[key], seen);
  }

  return Object.freeze(value);
};

const normalizePath = (path) => {
  let segments;

  if (Array.isArray(path)) {
    if (path.length === 0) {
      throw new TypeError("State path cannot be empty.");
    }

    segments = path.map((item) => {
      if (typeof item === "number") {
        if (!Number.isSafeInteger(item) || item < 0) {
          throw new TypeError("Numeric state path segments must be non-negative safe integers.");
        }

        return String(item);
      }

      if (typeof item !== "string" || item.trim() === "") {
        throw new TypeError("State path segments must be non-empty strings or non-negative integers.");
      }

      return item.trim();
    });
  } else {
    if (typeof path !== "string" || path.trim() === "") {
      throw new TypeError("State path must be a non-empty string or array.");
    }

    segments = path.trim().split(".");

    if (segments.some((segment) => segment.trim() === "")) {
      throw new TypeError("State path cannot contain empty segments.");
    }

    segments = segments.map((segment) => segment.trim());
  }

  for (const segment of segments) {
    assertSafeKey(segment);
  }

  return segments;
};

const getAtPath = (state, path) => {
  let current = state;

  for (const segment of path) {
    if (
      current === null ||
      typeof current !== "object" ||
      !Object.prototype.hasOwnProperty.call(current, segment)
    ) {
      return undefined;
    }

    current = current[segment];
  }

  return current;
};

const setAtPath = (state, path, value) => {
  const root = cloneValue(state);
  let current = root;

  for (let index = 0; index < path.length - 1; index += 1) {
    const segment = path[index];
    const nextSegment = path[index + 1];
    const existing = current[segment];

    if (existing === null || typeof existing !== "object") {
      const nextContainer = /^\d+$/.test(nextSegment) ? [] : {};

      Object.defineProperty(current, segment, {
        value: nextContainer,
        enumerable: true,
        configurable: true,
        writable: true
      });

      current = nextContainer;
    } else {
      current = existing;
    }
  }

  const finalKey = path[path.length - 1];

  Object.defineProperty(current, finalKey, {
    value: cloneValue(value),
    enumerable: true,
    configurable: true,
    writable: true
  });

  return root;
};

export class StateManager {
  #initialState;
  #state;
  #eventBus;
  #onError;
  #subscribers = new Set();
  #version = 0;
  #destroyed = false;
  #batchFrames = [];
  #pendingChanges = [];

  constructor(options = {}) {
    if (
      options === null ||
      typeof options !== "object" ||
      Array.isArray(options)
    ) {
      throw new TypeError("StateManager options must be an object.");
    }

    const initialState = options.initialState ?? {};

    if (!isPlainObject(initialState)) {
      throw new TypeError("Initial application state must be a plain object.");
    }

    if (
      options.eventBus != null &&
      typeof options.eventBus.emit !== "function"
    ) {
      throw new TypeError("eventBus must provide an emit() method.");
    }

    if (options.onError != null && typeof options.onError !== "function") {
      throw new TypeError("onError must be a function.");
    }

    this.#initialState = deepFreeze(cloneValue(initialState));
    this.#state = cloneValue(initialState);
    this.#eventBus = options.eventBus ?? null;
    this.#onError = options.onError ?? null;
  }

  #assertActive() {
    if (this.#destroyed) {
      throw new Error("StateManager has been destroyed.");
    }
  }

  #snapshot(value = this.#state) {
    return deepFreeze(cloneValue(value));
  }

  #reportError(error, context = {}) {
    if (!this.#onError) {
      return;
    }

    try {
      const result = this.#onError(error, context);

      if (result && typeof result.then === "function") {
        Promise.resolve(result).catch(() => {});
      }
    } catch {
      // Error reporting must not interrupt state management.
    }
  }

  #notify(change) {
    const snapshot = this.#snapshot();

    for (const subscriber of [...this.#subscribers]) {
      if (!subscriber.active) {
        continue;
      }

      try {
        const result = subscriber.listener(snapshot, change);

        if (result && typeof result.then === "function") {
          Promise.resolve(result).catch((error) => {
            this.#reportError(error, {
              source: "state-subscriber",
              change,
              asynchronous: true
            });
          });
        }
      } catch (error) {
        this.#reportError(error, {
          source: "state-subscriber",
          change,
          asynchronous: false
        });
      }
    }

    if (this.#eventBus) {
      try {
        this.#eventBus.emit("state:changed", {
          version: this.#version,
          change,
          state: snapshot
        });
      } catch (error) {
        this.#reportError(error, {
          source: "event-bus",
          eventName: "state:changed"
        });
      }
    }
  }

  #commit(nextState, change) {
    this.#assertActive();

    const previousState = this.#state;
    this.#state = nextState;
    this.#version += 1;

    const record = Object.freeze({
      ...change,
      version: this.#version
    });

    if (this.#batchFrames.length > 0) {
      this.#pendingChanges.push(record);
      return true;
    }

    this.#notify(record);
    return previousState !== nextState;
  }

  get state() {
    this.#assertActive();
    return this.#snapshot();
  }

  get initialState() {
    this.#assertActive();
    return this.#initialState;
  }

  get version() {
    return this.#version;
  }

  get destroyed() {
    return this.#destroyed;
  }

  getState() {
    this.#assertActive();
    return this.#snapshot();
  }

  get(path) {
    this.#assertActive();

    const value = getAtPath(this.#state, normalizePath(path));

    return value === undefined ? undefined : this.#snapshot(value);
  }

  has(path) {
    this.#assertActive();

    let current = this.#state;

    for (const segment of normalizePath(path)) {
      if (
        current === null ||
        typeof current !== "object" ||
        !Object.prototype.hasOwnProperty.call(current, segment)
      ) {
        return false;
      }

      current = current[segment];
    }

    return true;
  }

  set(path, value) {
    this.#assertActive();

    const segments = normalizePath(path);

    return this.#commit(setAtPath(this.#state, segments, value), {
      type: "set",
      path: segments.join(".")
    });
  }

  update(path, updater) {
    this.#assertActive();

    if (typeof updater !== "function") {
      throw new TypeError("State updater must be a function.");
    }

    const segments = normalizePath(path);
    const nextValue = updater(this.get(segments));

    if (nextValue && typeof nextValue.then === "function") {
      Promise.resolve(nextValue).catch(() => {});
      throw new TypeError("State updater must be synchronous.");
    }

    return this.set(segments, nextValue);
  }

  patch(patchObject) {
    this.#assertActive();

    if (!isPlainObject(patchObject)) {
      throw new TypeError("State patch must be a plain object.");
    }

    const nextState = cloneValue(this.#state);

    for (const key of Object.keys(patchObject)) {
      assertSafeKey(key);

      Object.defineProperty(nextState, key, {
        value: cloneValue(patchObject[key]),
        enumerable: true,
        configurable: true,
        writable: true
      });
    }

    return this.#commit(nextState, {
      type: "patch",
      keys: Object.freeze(Object.keys(patchObject))
    });
  }

  replace(nextState) {
    this.#assertActive();

    if (!isPlainObject(nextState)) {
      throw new TypeError("Replacement state must be a plain object.");
    }

    return this.#commit(cloneValue(nextState), { type: "replace" });
  }

  subscribe(listener, options = {}) {
    this.#assertActive();

    if (typeof listener !== "function") {
      throw new TypeError("State subscriber must be a function.");
    }

    if (
      options === null ||
      typeof options !== "object" ||
      Array.isArray(options)
    ) {
      throw new TypeError("Subscription options must be an object.");
    }

    const subscriber = { listener, active: true };
    this.#subscribers.add(subscriber);

    if (options.immediate === true) {
      try {
        const result = listener(this.#snapshot(), {
          type: "initial",
          version: this.#version
        });

        if (result && typeof result.then === "function") {
          Promise.resolve(result).catch((error) => {
            this.#reportError(error, {
              source: "state-subscriber",
              type: "initial",
              asynchronous: true
            });
          });
        }
      } catch (error) {
        this.#reportError(error, {
          source: "state-subscriber",
          type: "initial"
        });
      }
    }

    return () => {
      if (!subscriber.active) {
        return false;
      }

      subscriber.active = false;
      return this.#subscribers.delete(subscriber);
    };
  }

  batch(callback) {
    this.#assertActive();

    if (typeof callback !== "function") {
      throw new TypeError("Batch callback must be a function.");
    }

    const frame = {
      state: cloneValue(this.#state),
      version: this.#version,
      pendingLength: this.#pendingChanges.length
    };

    this.#batchFrames.push(frame);

    let result;

    try {
      result = callback(this);

      if (
        result !== null &&
        (typeof result === "object" || typeof result === "function") &&
        typeof result.then === "function"
      ) {
        Promise.resolve(result).catch(() => {});
        throw new TypeError("State batches must be synchronous.");
      }

      return result;
    } catch (error) {
      this.#state = frame.state;
      this.#version = frame.version;
      this.#pendingChanges.length = frame.pendingLength;
      throw error;
    } finally {
      this.#batchFrames.pop();

      if (this.#batchFrames.length === 0) {
        const changes = this.#pendingChanges;
        this.#pendingChanges = [];

        if (!this.#destroyed && changes.length > 0) {
          this.#notify({
            type: "batch",
            changes: Object.freeze(changes.slice()),
            version: this.#version
          });
        }
      }
    }
  }

  reset() {
    this.#assertActive();

    return this.#commit(cloneValue(this.#initialState), {
      type: "reset"
    });
  }

  getVersion() {
    this.#assertActive();
    return this.#version;
  }

  getSubscriberCount() {
    this.#assertActive();
    return this.#subscribers.size;
  }

  destroy() {
    if (this.#destroyed) {
      return;
    }

    this.#destroyed = true;

    for (const subscriber of this.#subscribers) {
      subscriber.active = false;
    }

    this.#subscribers.clear();
    this.#pendingChanges = [];
    this.#batchFrames = [];
    this.#eventBus = null;
    this.#onError = null;
  }
}

export function createStateManager(options = {}) {
  return new StateManager(options);
}

export default createStateManager;
