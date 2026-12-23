
/*
 * Mehrdad Moshtaqi Website
 * Image Loader
 * Version: 1.0.2
 *
 * Responsibilities:
 * - Create and load image elements.
 * - Support asynchronous image loading.
 * - Support cancellation through AbortSignal.
 * - Apply loading and decoding options.
 * - Track active loading operations.
 * - Release image resources safely.
 */

import {
  createMediaSource
} from "../media/media-source.js";

const isObject = (value) =>
  value !== null &&
  typeof value === "object" &&
  !Array.isArray(value);

const isNonEmptyString = (value) =>
  typeof value === "string" && value.trim().length > 0;

const createAbortError = () => {
  if (typeof DOMException === "function") {
    return new DOMException(
      "Image loading was aborted.",
      "AbortError"
    );
  }

  const error = new Error("Image loading was aborted.");
  error.name = "AbortError";
  return error;
};

export class ImageLoader {
  #source;
  #operations = new Map();
  #nextId = 0;
  #destroyed = false;

  constructor(options = {}) {
    if (!isObject(options)) {
      throw new TypeError("ImageLoader options must be an object.");
    }

    this.#source = options.mediaSource || createMediaSource(
      options.sourceOptions || {}
    );

    if (
      !this.#source ||
      typeof this.#source.createImage !== "function" ||
      typeof this.#source.release !== "function"
    ) {
      throw new TypeError(
        "ImageLoader requires a valid MediaSource instance."
      );
    }

    this.ownsMediaSource = !options.mediaSource;
  }

  #assertActive() {
    if (this.#destroyed) {
      throw new Error("ImageLoader has been destroyed.");
    }
  }

  #removeOperation(id) {
    this.#operations.delete(id);
  }

  load(src, options = {}) {
    if (this.#destroyed) {
      return Promise.reject(
        new Error("ImageLoader has been destroyed.")
      );
    }

    if (!isNonEmptyString(src)) {
      return Promise.reject(
        new TypeError("Image source must be a non-empty string.")
      );
    }

    if (!isObject(options)) {
      return Promise.reject(
        new TypeError("Image loading options must be an object.")
      );
    }

    if (typeof document === "undefined") {
      return Promise.reject(
        new Error("Image loading requires a browser environment.")
      );
    }

    const signal = options.signal || null;

    if (
      signal !== null &&
      (
        typeof signal !== "object" ||
        typeof signal.addEventListener !== "function" ||
        typeof signal.removeEventListener !== "function" ||
        typeof signal.aborted !== "boolean"
      )
    ) {
      return Promise.reject(
        new TypeError("signal must be an AbortSignal.")
      );
    }

    if (signal?.aborted) {
      return Promise.reject(createAbortError());
    }

    const operationId = ++this.#nextId;

    let image;

    try {
      image = this.#source.createImage(src, {
        alt: options.alt ?? "",
        width: options.width,
        height: options.height,
        loading: options.loading || "eager",
        decoding: options.decoding || "async",
        fetchPriority: options.fetchPriority,
        crossOrigin: options.crossOrigin,
        referrerPolicy: options.referrerPolicy,
        deferSrc: true
      });

      if (options.sizes) {
        image.sizes = String(options.sizes);
      }

      if (options.srcset) {
        image.srcset = String(options.srcset);
      }

      if (options.className) {
        image.className = String(options.className);
      }

      if (options.draggable !== undefined) {
        image.draggable = options.draggable === true;
      }
    } catch (error) {
      return Promise.reject(error);
    }

    return new Promise((resolve, reject) => {
      let settled = false;

      const cleanup = () => {
        image.removeEventListener("load", onLoad);
        image.removeEventListener("error", onError);

        if (signal) {
          signal.removeEventListener("abort", onAbort);
        }

        this.#removeOperation(operationId);
      };

      const release = () => {
        try {
          this.#source.release(image);
        } catch {
          image.removeAttribute("src");
          image.removeAttribute("srcset");
        }
      };

      const finish = (callback, value) => {
        if (settled) {
          return false;
        }

        settled = true;
        cleanup();
        callback(value);

        return true;
      };

      const onLoad = () => {
        if (!image.naturalWidth || !image.naturalHeight) {
          const completed = finish(
            reject,
            new Error("The loaded image has invalid dimensions.")
          );

          if (completed) {
            release();
          }

          return;
        }

        finish(resolve, image);
      };

      const onError = () => {
        const completed = finish(
          reject,
          new Error(`Failed to load image: ${src}`)
        );

        if (completed) {
          release();
        }
      };

      const onAbort = () => {
        const completed = finish(
          reject,
          createAbortError()
        );

        if (completed) {
          release();
        }
      };

      const operation = {
        id: operationId,
        image,
        cancel: onAbort
      };

      this.#operations.set(operationId, operation);

      image.addEventListener("load", onLoad, { once: true });
      image.addEventListener("error", onError, { once: true });

      if (signal) {
        signal.addEventListener("abort", onAbort, { once: true });
      }

      try {
        image.src = src;
      } catch (error) {
        const completed = finish(reject, error);

        if (completed) {
          release();
        }

        return;
      }

      if (image.complete) {
        if (image.naturalWidth > 0) {
          onLoad();
        } else {
          onError();
        }
      }
    });
  }

  async decode(image) {
    this.#assertActive();

    if (
      !image ||
      typeof image.decode !== "function"
    ) {
      return image;
    }

    await image.decode();

    return image;
  }

  cancelAll() {
    this.#assertActive();

    const operations = [...this.#operations.values()];

    for (const operation of operations) {
      operation.cancel();
    }

    return operations.length;
  }

  release(image) {
    this.#assertActive();

    if (!image) {
      return false;
    }

    return this.#source.release(image);
  }

  get activeCount() {
    this.#assertActive();

    return this.#operations.size;
  }

  get destroyed() {
    return this.#destroyed;
  }

  destroy() {
    if (this.#destroyed) {
      return;
    }

    for (const operation of [...this.#operations.values()]) {
      operation.cancel();
    }

    this.#operations.clear();

    if (this.ownsMediaSource) {
      this.#source.destroy();
    }

    this.#destroyed = true;
  }
}

export function createImageLoader(options = {}) {
  return new ImageLoader(options);
}

export default createImageLoader;

