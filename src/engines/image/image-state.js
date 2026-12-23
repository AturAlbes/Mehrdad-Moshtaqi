/*
 * Mehrdad Moshtaqi Website
 * Image State Manager
 * Version: 1.0.1
 *
 * Responsibilities:
 * - Track image loading states.
 * - Store image metadata and errors.
 * - Notify subscribers about state changes.
 * - Provide immutable state snapshots.
 * - Support reset and lifecycle cleanup.
 */

const VALID_STATUSES = new Set([
  "idle",
  "loading",
  "loaded",
  "error",
  "aborted"
]);

const isNonEmptyString = (value) =>
  typeof value === "string" && value.trim().length > 0;

const normalizeError = (error) => {
  if (error instanceof Error) {
    return Object.freeze({
      name: error.name,
      message: error.message
    });
  }

  if (
    error !== null &&
    typeof error === "object" &&
    typeof error.message === "string"
  ) {
    return Object.freeze({
      name:
        typeof error.name === "string"
          ? error.name
          : "ImageLoadError",
      message: error.message
    });
  }

  const message =
    error === null || error === undefined
      ? "Image loading failed."
      : String(error);

  return Object.freeze({
    name: "ImageLoadError",
    message: message || "Image loading failed."
  });
};

const createRecord = (id, values = {}) =>
  Object.freeze({
    id,
    status: values.status || "idle",
    src: values.src || null,
    currentSrc: values.currentSrc || null,
    width: values.width || 0,
    height: values.height || 0,
    naturalWidth: values.naturalWidth || 0,
    naturalHeight: values.naturalHeight || 0,
    error: values.error || null,
    updatedAt: values.updatedAt || Date.now()
  });

export class ImageState {
  #records = new Map();
  #listeners = new Set();
  #destroyed = false;

  constructor(options = {}) {
    if (
      options === null ||
      typeof options !== "object" ||
      Array.isArray(options)
    ) {
      throw new TypeError("ImageState options must be an object.");
    }

    this.clock =
      typeof options.clock === "function"
        ? options.clock
        : Date.now;
  }

  #assertActive() {
    if (this.#destroyed) {
      throw new Error("ImageState has been destroyed.");
    }
  }

  #notify(record, previous) {
    for (const listener of [...this.#listeners]) {
      if (!this.#listeners.has(listener)) {
        continue;
      }

      try {
        listener(record, previous);
      } catch {
        // A subscriber must not interrupt state updates.
      }
    }
  }

  #update(id, changes) {
    this.#assertActive();

    if (!isNonEmptyString(id)) {
      throw new TypeError("Image ID must be a non-empty string.");
    }

    const key = id.trim();
    const previous = this.#records.get(key) || null;

    const next = createRecord(key, {
      ...(previous || {}),
      ...changes,
      updatedAt: this.clock()
    });

    this.#records.set(key, next);
    this.#notify(next, previous);

    return next;
  }

  register(id, src = null) {
    this.#assertActive();

    if (!isNonEmptyString(id)) {
      throw new TypeError("Image ID must be a non-empty string.");
    }

    const key = id.trim();
    const existing = this.#records.get(key);

    if (existing) {
      if (src !== null && src !== existing.src) {
        return this.#update(key, {
          src,
          status: "idle",
          currentSrc: null,
          width: 0,
          height: 0,
          naturalWidth: 0,
          naturalHeight: 0,
          error: null
        });
      }

      return existing;
    }

    return this.#update(key, {
      src,
      status: "idle"
    });
  }

  setLoading(id, src = null) {
    const previous = this.get(id);

    return this.#update(id, {
      status: "loading",
      src:
        src !== null
          ? src
          : (previous?.src ?? null),
      currentSrc: null,
      width: 0,
      height: 0,
      naturalWidth: 0,
      naturalHeight: 0,
      error: null
    });
  }

  setLoaded(id, image, src = null) {
    if (!image || typeof image !== "object") {
      throw new TypeError("A loaded image element is required.");
    }

    return this.#update(id, {
      status: "loaded",
      src,
      currentSrc: image.currentSrc || image.src || src,
      width: image.width || 0,
      height: image.height || 0,
      naturalWidth: image.naturalWidth || 0,
      naturalHeight: image.naturalHeight || 0,
      error: null
    });
  }

  setError(id, error, src = null) {
    return this.#update(id, {
      status: "error",
      src,
      error: normalizeError(error)
    });
  }

  setAborted(id, src = null) {
    return this.#update(id, {
      status: "aborted",
      src,
      error: null
    });
  }

  get(id) {
    this.#assertActive();

    if (!isNonEmptyString(id)) {
      return null;
    }

    return this.#records.get(id.trim()) || null;
  }

  has(id) {
    return this.get(id) !== null;
  }

  getAll() {
    this.#assertActive();

    return Object.freeze(
      [...this.#records.values()]
    );
  }

  getByStatus(status) {
    this.#assertActive();

    if (!VALID_STATUSES.has(status)) {
      throw new TypeError("Invalid image status.");
    }

    return Object.freeze(
      [...this.#records.values()].filter(
        (record) => record.status === status
      )
    );
  }

  remove(id) {
    this.#assertActive();

    if (!isNonEmptyString(id)) {
      return false;
    }

    const key = id.trim();
    const previous = this.#records.get(key);

    if (!previous) {
      return false;
    }

    this.#records.delete(key);
    this.#notify(null, previous);

    return true;
  }

  reset() {
    this.#assertActive();

    const previous = [...this.#records.values()];
    this.#records.clear();

    for (const record of previous) {
      this.#notify(null, record);
    }

    return previous.length;
  }

  subscribe(listener) {
    this.#assertActive();

    if (typeof listener !== "function") {
      throw new TypeError("Subscriber must be a function.");
    }

    this.#listeners.add(listener);

    return () => {
      this.#listeners.delete(listener);
    };
  }

  get size() {
    this.#assertActive();
    return this.#records.size;
  }

  get destroyed() {
    return this.#destroyed;
  }

  destroy() {
    if (this.#destroyed) {
      return;
    }

    this.#records.clear();
    this.#listeners.clear();
    this.#destroyed = true;
  }
}

export function createImageState(options = {}) {
  return new ImageState(options);
}

export default createImageState;
