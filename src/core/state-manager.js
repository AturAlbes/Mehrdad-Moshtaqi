/*
 * Mehrdad Moshtaqi Website
 * State Manager
 * Version: 1.0.0
 *
 * Manages the central application state.
 *
 * Features:
 * - Centralized state management.
 * - Immutable state snapshots.
 * - Nested state path access.
 * - State updates and patches.
 * - Change subscriptions.
 * - Batch updates.
 * - Optional EventBus integration.
 * - Reset and lifecycle cleanup.
 */

const isPlainObject = (value) => {
  if (
    value === null ||
    typeof value !== "object"
  ) {
    return false;
  }

  const prototype = Object.getPrototypeOf(value);

  return (
    prototype === Object.prototype ||
    prototype === null
  );
};

const cloneValue = (value, seen = new WeakMap()) => {
  if (
    value === null ||
    typeof value !== "object"
  ) {
    if (typeof value === "function") {
      throw new TypeError(
        "Functions cannot be stored in application state."
      );
    }

    return value;
  }

  if (
    !Array.isArray(value) &&
    !isPlainObject(value)
  ) {
    throw new TypeError(
      "Application state only supports plain objects and arrays."
    );
  }

  if (seen.has(value)) {
    return seen.get(value);
  }

  const clone = Array.isArray(value)
    ? []
    : Object.create(Object.getPrototypeOf(value));

  seen.set(value, clone);

  for (const key of Object.keys(value)) {
    clone[key] = cloneValue(value[key], seen);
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
  if (Array.isArray(path)) {
    if (
      path.length === 0 ||
      path.some(
        item =>
          typeof item !== "string" &&
          typeof item !== "number"
      )
    ) {
      throw new TypeError(
        "State path must contain valid string or numeric segments."
      );
    }

    return path.map(String);
  }

  if (
    typeof path !== "string" ||
    !path.trim()
  ) {
    throw new TypeError(
      "State path must be a non-empty string or array."
    );
  }

  const segments = path
    .trim()
    .split(".")
    .filter(Boolean);

  if (segments.length === 0) {
    throw new TypeError(
      "State path must contain at least one segment."
    );
  }

  return segments;
};

const getAtPath = (state, path) => {
  let current = state;

  for (const segment of path) {
    if (
      current === null ||
      typeof current !== "object" ||
      !Object.prototype.hasOwnProperty.call(
        current,
        segment
      )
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

    if (
      current[segment] === null ||
      typeof current[segment] !== "object"
    ) {
      current[segment] = /^\d+$/.test(nextSegment)
        ? []
        : {};
    }

    current = current[segment];
  }

  current[path[path.length - 1]] = cloneValue(value);

  return root;
};

export class StateManager {
  constructor(options = {}) {
    if (
      options === null ||
      typeof options !== "object" ||
      Array.isArray(options)
    ) {
      throw new TypeError(
        "StateManager options must be an object."
      );
    }

    const initialState = options.initialState ?? {};

    if (!isPlainObject(initialState)) {
      throw new TypeError(
        "Initial application state must be a plain object."
      );
    }

    if (
      options.eventBus !== undefined &&
      (
        !options.eventBus ||
        typeof options.eventBus.emit !== "function"
      )
    ) {
      throw new TypeError(
        "eventBus must provide an emit() method."
      );
    }

    if (
      options.onError !== undefined &&
      typeof options.onError !== "function"
    ) {
      throw new TypeError(
        "onError must be a function."
      );
    }

    this.initialState = deepFreeze(
      cloneValue(initialState)
    );

    this.state = cloneValue(initialState);

    this.eventBus = options.eventBus || null;
    this.onError = options.onError || null;

    this.subscribers = new Set();

    this.version = 0;
    this.destroyed = false;

    this.batchDepth = 0;
    this.pendingChanges = [];
    this.batchInitialState = null;
  }

  #assertActive() {
    if (this.destroyed) {
      throw new Error(
        "StateManager has been destroyed."
      );
    }
  }

  #snapshot() {
    return deepFreeze(
      cloneValue(this.state)
    );
  }

  #reportError(error, context = {}) {
    if (!this.onError) {
      return;
    }

    try {
      this.onError(error, context);
    } catch {
      // Error reporting must not interrupt state management.
    }
  }

  #notify(change) {
    for (const subscriber of [...this.subscribers]) {
      if (!subscriber.active) {
        continue;
      }

      try {
        subscriber.listener(
          this.#snapshot(),
          change
        );
      } catch (error) {
        this.#reportError(error, {
          source: "state-subscriber",
          change
        });
      }
    }

    if (this.eventBus) {
      try {
        this.eventBus.emit(
          "state:changed",
          {
            version: this.version,
            change,
            state: this.#snapshot()
          }
        );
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

    const previousState = this.state;

    this.state = nextState;
    this.version += 1;

    const record = Object.freeze({
      ...change,
      version: this.version
    });

    if (this.batchDepth > 0) {
      this.pendingChanges.push(record);
      return true;
    }

    this.#notify(record);

    return previousState !== nextState;
  }

  getState() {
    this.#assertActive();

    return this.#snapshot();
  }

  get(path) {
    this.#assertActive();

    const segments = normalizePath(path);

    const value = getAtPath(
      this.state,
      segments
    );

    return value === undefined
      ? undefined
      : deepFreeze(cloneValue(value));
  }

  has(path) {
    this.#assertActive();

    const segments = normalizePath(path);

    let current = this.state;

    for (const segment of segments) {
      if (
        current === null ||
        typeof current !== "object" ||
        !Object.prototype.hasOwnProperty.call(
          current,
          segment
        )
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

    const nextState = setAtPath(
      this.state,
      segments,
      value
    );

    return this.#commit(nextState, {
      type: "set",
      path: segments.join(".")
    });
  }

  update(path, updater) {
    this.#assertActive();

    if (typeof updater !== "function") {
      throw new TypeError(
        "State updater must be a function."
      );
    }

    const segments = normalizePath(path);

    const currentValue = this.get(path);

    const nextValue = updater(currentValue);

    return this.set(
      segments,
      nextValue
    );
  }

  patch(patchObject) {
    this.#assertActive();

    if (!isPlainObject(patchObject)) {
      throw new TypeError(
        "State patch must be a plain object."
      );
    }

    const nextState = cloneValue(this.state);

    for (const [key, value] of Object.entries(patchObject)) {
      nextState[key] = cloneValue(value);
    }

    return this.#commit(nextState, {
      type: "patch",
      keys: Object.keys(patchObject)
    });
  }

  replace(nextState) {
    this.#assertActive();

    if (!isPlainObject(nextState)) {
      throw new TypeError(
        "Replacement state must be a plain object."
      );
    }

    return this.#commit(
      cloneValue(nextState),
      {
        type: "replace"
      }
    );
  }

  subscribe(listener, options = {}) {
    this.#assertActive();

    if (typeof listener !== "function") {
      throw new TypeError(
        "State subscriber must be a function."
      );
    }

    if (
      options === null ||
      typeof options !== "object" ||
      Array.isArray(options)
    ) {
      throw new TypeError(
        "Subscription options must be an object."
      );
    }

    const subscriber = {
      listener,
      active: true
    };

    this.subscribers.add(subscriber);

    if (options.immediate === true) {
      try {
        listener(
          this.#snapshot(),
          {
            type: "initial",
            version: this.version
          }
        );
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

      return this.subscribers.delete(subscriber);
    };
  }

  batch(callback) {
    this.#assertActive();

    if (typeof callback !== "function") {
      throw new TypeError(
        "Batch callback must be a function."
      );
    }

    const outermost = this.batchDepth === 0;

    if (outermost) {
      this.batchInitialState = cloneValue(this.state);
      this.pendingChanges = [];
    }

    this.batchDepth += 1;

    let result;
    let succeeded = false;

    try {
      result = callback(this);

      if (
        result !== null &&
        typeof result === "object" &&
        typeof result.then === "function"
      ) {
        throw new TypeError(
          "State batches must be synchronous."
        );
      }

      succeeded = true;
    } finally {
      this.batchDepth -= 1;

      if (outermost) {
        if (succeeded) {
          const changes = this.pendingChanges;

          this.pendingChanges = [];
          this.batchInitialState = null;

          if (changes.length > 0) {
            this.#notify({
              type: "batch",
              changes,
              version: this.version
            });
          }
        } else {
          this.state = this.batchInitialState;
          this.pendingChanges = [];
          this.batchInitialState = null;
        }
      }
    }

    return result;
  }

  reset() {
    this.#assertActive();

    return this.#commit(
      cloneValue(this.initialState),
      {
        type: "reset"
      }
    );
  }

  getVersion() {
    this.#assertActive();

    return this.version;
  }

  getSubscriberCount() {
    this.#assertActive();

    return this.subscribers.size;
  }

  destroy() {
    if (this.destroyed) {
      return;
    }

    for (const subscriber of this.subscribers) {
      subscriber.active = false;
    }

    this.subscribers.clear();

    this.pendingChanges = [];
    this.batchInitialState = null;
    this.batchDepth = 0;

    this.eventBus = null;
    this.onError = null;

    this.destroyed = true;
  }
}

export function createStateManager(options = {}) {
  return new StateManager(options);
}

export default createStateManager;
