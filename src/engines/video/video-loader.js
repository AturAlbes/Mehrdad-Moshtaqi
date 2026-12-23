
/*
 * Mehrdad Moshtaqi Website
 * Video Loader
 * Version: 1.0.0
 *
 * Responsibilities:
 * - Create and load HTML video elements.
 * - Handle loading, errors and timeouts.
 * - Support AbortSignal cancellation.
 * - Track active loading operations.
 * - Release video resources safely.
 * - Prevent stale operations after destruction.
 */

const DEFAULT_TIMEOUT = 30000;

function isObject(value) {
  return value !== null && typeof value === "object";
}

function createAbortError(message = "Video loading was aborted.") {
  if (typeof DOMException === "function") {
    return new DOMException(message, "AbortError");
  }

  const error = new Error(message);
  error.name = "AbortError";
  return error;
}

function createTimeoutError(timeout) {
  const error = new Error(
    `Video loading timed out after ${timeout}ms.`
  );

  error.name = "TimeoutError";
  return error;
}

function normalizeSource(source) {
  if (typeof source !== "string" || !source.trim()) {
    throw new TypeError(
      "Video source must be a non-empty string."
    );
  }

  return source.trim();
}

function normalizeOptions(options = {}) {
  if (
    !isObject(options) ||
    Array.isArray(options)
  ) {
    throw new TypeError(
      "Video loader options must be an object."
    );
  }

  const timeout =
    options.timeout === undefined
      ? DEFAULT_TIMEOUT
      : options.timeout;

  if (
    !Number.isFinite(timeout) ||
    timeout < 0
  ) {
    throw new TypeError(
      "timeout must be a non-negative finite number."
    );
  }

  const preload = options.preload ?? "auto";

  if (
    !["none", "metadata", "auto"].includes(preload)
  ) {
    throw new TypeError(
      "preload must be none, metadata or auto."
    );
  }

  const crossOrigin = options.crossOrigin ?? null;

  if (
    crossOrigin !== null &&
    !["anonymous", "use-credentials"].includes(crossOrigin)
  ) {
    throw new TypeError(
      "crossOrigin must be anonymous, use-credentials or null."
    );
  }

  const signal = options.signal ?? null;

  if (
    signal !== null &&
    (
      !isObject(signal) ||
      typeof signal.aborted !== "boolean" ||
      typeof signal.addEventListener !== "function" ||
      typeof signal.removeEventListener !== "function"
    )
  ) {
    throw new TypeError(
      "signal must be a valid AbortSignal."
    );
  }

  const volume = options.volume ?? 1;

  if (
    !Number.isFinite(volume) ||
    volume < 0 ||
    volume > 1
  ) {
    throw new TypeError(
      "volume must be between 0 and 1."
    );
  }

  return {
    ...options,
    timeout,
    preload,
    crossOrigin,
    signal,
    volume,
    muted: Boolean(options.muted),
    loop: Boolean(options.loop),
    autoplay: Boolean(options.autoplay),
    controls: Boolean(options.controls),
    playsInline: options.playsInline !== false,
    deferSrc: Boolean(options.deferSrc)
  };
}

function getVideoConstructor() {
  if (typeof document === "undefined") {
    throw new Error(
      "VideoLoader requires a browser document."
    );
  }

  if (typeof document.createElement !== "function") {
    throw new Error(
      "The current document cannot create video elements."
    );
  }

  return document;
}

export class VideoLoader {
  #document;
  #active = new Map();
  #destroyed = false;

  constructor(options = {}) {
    if (
      options === null ||
      typeof options !== "object" ||
      Array.isArray(options)
    ) {
      throw new TypeError(
        "VideoLoader constructor options must be an object."
      );
    }

    this.#document =
      options.document ?? getVideoConstructor();

    if (
      !this.#document ||
      typeof this.#document.createElement !== "function"
    ) {
      throw new TypeError(
        "A valid document object is required."
      );
    }
  }

  #assertActive() {
    if (this.#destroyed) {
      throw new Error(
        "VideoLoader has been destroyed."
      );
    }
  }

  #createVideo(options) {
    const video = this.#document.createElement("video");

    video.preload = options.preload;
    video.volume = options.volume;
    video.muted = options.muted;
    video.loop = options.loop;
    video.autoplay = options.autoplay;
    video.controls = options.controls;
    video.playsInline = options.playsInline;

    if (options.crossOrigin !== null) {
      video.crossOrigin = options.crossOrigin;
    }

    if (options.poster) {
      video.poster = options.poster;
    }

    if (options.className) {
      video.className = String(options.className);
    }

    if (options.id) {
      video.id = String(options.id);
    }

    if (options.attributes) {
      if (
        !isObject(options.attributes) ||
        Array.isArray(options.attributes)
      ) {
        throw new TypeError(
          "attributes must be an object."
        );
      }

      for (const [name, value] of Object.entries(options.attributes)) {
        if (
          typeof name !== "string" ||
          !/^[a-zA-Z_:][a-zA-Z0-9_.:-]*$/.test(name)
        ) {
          throw new TypeError(
            `Invalid video attribute name: ${name}`
          );
        }

        if (value === null || value === undefined) {
          continue;
        }

        video.setAttribute(name, String(value));
      }
    }

    return video;
  }

  #releaseElement(video) {
    if (!video) {
      return false;
    }

    try {
      video.pause();
    } catch {
      // Continue releasing the remaining resources.
    }

    try {
      video.removeAttribute("src");
    } catch {
      // Continue cleanup.
    }

    try {
      video.removeAttribute("srcset");
    } catch {
      // Continue cleanup.
    }

    try {
      const sources = video.querySelectorAll("source");

      for (const source of sources) {
        source.removeAttribute("src");
      }
    } catch {
      // The video may not support querySelectorAll.
    }

    try {
      video.load();
    } catch {
      // Resource release is best-effort.
    }

    return true;
  }

  load(source, suppliedOptions = {}) {
    this.#assertActive();

    const normalizedSource = normalizeSource(source);
    const options = normalizeOptions(suppliedOptions);

    if (options.signal?.aborted) {
      return Promise.reject(createAbortError());
    }

    let video;

    try {
      video = this.#createVideo(options);
    } catch (error) {
      return Promise.reject(error);
    }

    if (options.deferSrc) {
      return Promise.resolve(video);
    }

    return new Promise((resolve, reject) => {
      let settled = false;
      let timeoutId = null;

      const operation = {
        video,
        cancel: null
      };

      const cleanupListeners = () => {
        video.removeEventListener("loadeddata", onLoaded);
        video.removeEventListener("error", onError);
        video.removeEventListener("abort", onMediaAbort);

        options.signal?.removeEventListener(
          "abort",
          onSignalAbort
        );

        if (timeoutId !== null) {
          clearTimeout(timeoutId);
          timeoutId = null;
        }
      };

      const finish = (callback, value, release = false) => {
        if (settled) {
          return false;
        }

        settled = true;

        cleanupListeners();

        if (this.#active.get(operationKey) === operation) {
          this.#active.delete(operationKey);
        }

        if (release) {
          this.#releaseElement(video);
        }

        callback(value);

        return true;
      };

      const onLoaded = () => {
        if (video.readyState < 2) {
          return;
        }

        finish(resolve, video);
      };

      const onError = () => {
        const mediaError = video.error;

        const error = new Error(
          mediaError?.message ||
          "The browser could not load the video."
        );

        error.name = "VideoLoadError";
        error.mediaErrorCode = mediaError?.code ?? null;

        finish(reject, error, true);
      };

      const onMediaAbort = () => {
        finish(
          reject,
          createAbortError(
            "The browser aborted video loading."
          ),
          true
        );
      };

      const onSignalAbort = () => {
        finish(
          reject,
          createAbortError(),
          true
        );
      };

      const operationKey = Symbol("video-operation");

      operation.cancel = () => {
        return finish(
          reject,
          createAbortError(),
          true
        );
      };

      this.#active.set(operationKey, operation);

      video.addEventListener("loadeddata", onLoaded);
      video.addEventListener("error", onError);
      video.addEventListener("abort", onMediaAbort);

      options.signal?.addEventListener(
        "abort",
        onSignalAbort,
        { once: true }
      );

      if (options.timeout > 0) {
        timeoutId = setTimeout(() => {
          finish(
            reject,
            createTimeoutError(options.timeout),
            true
          );
        }, options.timeout);
      }

      try {
        video.src = normalizedSource;
        video.load();
      } catch (error) {
        finish(reject, error, true);
      }
    });
  }

  release(video) {
    if (!video || typeof video !== "object") {
      return false;
    }

    for (const [key, operation] of this.#active) {
      if (operation.video === video) {
        operation.cancel();
        this.#active.delete(key);
        break;
      }
    }

    return this.#releaseElement(video);
  }

  cancelAll() {
    this.#assertActive();

    let count = 0;

    for (const operation of [...this.#active.values()]) {
      if (operation.cancel()) {
        count += 1;
      }
    }

    this.#active.clear();

    return count;
  }

  get activeCount() {
    this.#assertActive();

    return this.#active.size;
  }

  get destroyed() {
    return this.#destroyed;
  }

  destroy() {
    if (this.#destroyed) {
      return false;
    }

    for (const operation of [...this.#active.values()]) {
      operation.cancel();
    }

    this.#active.clear();
    this.#destroyed = true;

    return true;
  }
}

export function createVideoLoader(options = {}) {
  return new VideoLoader(options);
}

export default createVideoLoader;

