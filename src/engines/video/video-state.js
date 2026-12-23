
/*
 * Mehrdad Moshtaqi Website
 * Video State
 * Version: 1.0.0
 *
 * Responsibilities:
 * - Store video loading states.
 * - Track video resources and metadata.
 * - Notify subscribers about state changes.
 * - Provide safe state access and cleanup.
 * - Prevent updates after destruction.
 */

const VALID_STATUSES = new Set([
  "idle",
  "loading",
  "loaded",
  "error",
  "aborted"
]);

function normalizeId(value) {
  if (
    typeof value !== "string" &&
    typeof value !== "number"
  ) {
    throw new TypeError(
      "Video id must be a string or number."
    );
  }

  const id = String(value).trim();

  if (!id) {
    throw new TypeError(
      "Video id cannot be empty."
    );
  }

  return id;
}

function normalizeSource(source) {
  if (source === null || source === undefined) {
    return null;
  }

  if (typeof source !== "string") {
    throw new TypeError(
      "Video source must be a string or null."
    );
  }

  const normalized = source.trim();

  return normalized || null;
}

function createAbortError() {
  const error = new Error(
    "Video loading was aborted."
  );

  error.name = "AbortError";

  return error;
}

function createRecord(id, overrides = {}) {
  const now = Date.now();

  return {
    id,
    status: "idle",
    source: null,
    video: null,
    error: null,
    duration: null,
    width: null,
    height: null,
    readyState: 0,
    networkState: 0,
    createdAt: now,
    updatedAt: now,
    loadedAt: null,
    ...overrides
  };
}

function cloneRecord(record) {
  return {
    ...record
  };
}

export class VideoState {
  #records = new Map();
  #listeners = new Set();
  #destroyed = false;

  #assertActive() {
    if (this.#destroyed) {
      throw new Error(
        "VideoState has been destroyed."
      );
    }
  }

  #notify(change) {
    if (this.#destroyed) {
      return [];
    }

    const errors = [];

    const event = Object.freeze({
      ...change,
      timestamp: Date.now()
    });

    for (const listener of [...this.#listeners]) {
      try {
        listener(event);
      } catch (error) {
        errors.push(error);
      }
    }

    return errors;
  }

  #commit(id, updates, eventType) {
    this.#assertActive();

    const key = normalizeId(id);
    const previous = this.#records.get(key);

    const now = Date.now();

    const next = {
      ...(previous ?? createRecord(key)),
      ...updates,
      id: key,
      updatedAt: now
    };

    this.#records.set(key, next);

    this.#notify({
      type: eventType,
      id: key,
      previous: previous
        ? cloneRecord(previous)
        : null,
      current: cloneRecord(next)
    });

    return cloneRecord(next);
  }

  setLoading(id, source = null) {
    const normalizedSource =
      normalizeSource(source);

    return this.#commit(
      id,
      {
        status: "loading",
        source: normalizedSource,
        video: null,
        error: null,
        duration: null,
        width: null,
        height: null,
        readyState: 0,
        networkState: 0,
        loadedAt: null
      },
      "loading"
    );
  }

  setLoaded(id, video, source = null) {
    this.#assertActive();

    if (!video || typeof video !== "object") {
      throw new TypeError(
        "Loaded video must be a video element."
      );
    }

    const normalizedSource =
      normalizeSource(source);

    const duration = Number.isFinite(video.duration)
      ? video.duration
      : null;

    const width = Number.isFinite(video.videoWidth)
      ? video.videoWidth
      : null;

    const height = Number.isFinite(video.videoHeight)
      ? video.videoHeight
      : null;

    return this.#commit(
      id,
      {
        status: "loaded",
        source: normalizedSource,
        video,
        error: null,
        duration,
        width,
        height,
        readyState: Number.isFinite(video.readyState)
          ? video.readyState
          : 0,
        networkState: Number.isFinite(video.networkState)
          ? video.networkState
          : 0,
        loadedAt: Date.now()
      },
      "loaded"
    );
  }

  setError(id, error, source = null) {
    const normalizedSource =
      normalizeSource(source);

    const normalizedError =
      error instanceof Error
        ? error
        : new Error(String(error ?? "Unknown video error."));

    return this.#commit(
      id,
      {
        status: "error",
        source: normalizedSource,
        video: null,
        error: normalizedError,
        duration: null,
        width: null,
        height: null,
        readyState: 0,
        networkState: 0,
        loadedAt: null
      },
      "error"
    );
  }

  setAborted(id, source = null) {
    const normalizedSource =
      normalizeSource(source);

    return this.#commit(
      id,
      {
        status: "aborted",
        source: normalizedSource,
        video: null,
        error: createAbortError(),
        duration: null,
        width: null,
        height: null,
        readyState: 0,
        networkState: 0,
        loadedAt: null
      },
      "aborted"
    );
  }

  get(id) {
    this.#assertActive();

    const record = this.#records.get(
      normalizeId(id)
    );

    return record
      ? cloneRecord(record)
      : null;
  }

  has(id) {
    this.#assertActive();

    return this.#records.has(
      normalizeId(id)
    );
  }

  getAll() {
    this.#assertActive();

    return Array.from(
      this.#records.values(),
      cloneRecord
    );
  }

  getByStatus(status) {
    this.#assertActive();

    if (!VALID_STATUSES.has(status)) {
      throw new TypeError(
        `Invalid video status: ${status}`
      );
    }

    return this.getAll().filter(
      record => record.status === status
    );
  }

  remove(id) {
    this.#assertActive();

    const key = normalizeId(id);
    const previous = this.#records.get(key);

    if (!previous) {
      return false;
    }

    this.#records.delete(key);

    this.#notify({
      type: "removed",
      id: key,
      previous: cloneRecord(previous),
      current: null
    });

    return true;
  }

  reset() {
    this.#assertActive();

    const previous = this.getAll();

    if (previous.length === 0) {
      return 0;
    }

    this.#records.clear();

    this.#notify({
      type: "reset",
      previous,
      current: []
    });

    return previous.length;
  }

  subscribe(listener) {
    this.#assertActive();

    if (typeof listener !== "function") {
      throw new TypeError(
        "Video state listener must be a function."
      );
    }

    this.#listeners.add(listener);

    let active = true;

    return () => {
      if (!active) {
        return false;
      }

      active = false;

      return this.#listeners.delete(listener);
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
      return false;
    }

    this.#records.clear();
    this.#listeners.clear();

    this.#destroyed = true;

    return true;
  }
}

export function createVideoState() {
  return new VideoState();
}

export default createVideoState;

