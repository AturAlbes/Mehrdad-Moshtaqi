
/*
 * Mehrdad Moshtaqi Website
 * Image Engine
 * Version: 1.1.0
 *
 * Responsibilities:
 * - Load images directly or through MediaSelector.
 * - Coordinate ImageLoader and ImageState.
 * - Track active image operations.
 * - Prevent stale operation results.
 * - Handle cancellation and external AbortSignals.
 * - Manage loaded image resources and cleanup.
 * - Keep image resources and state records consistent.
 */

import { createImageLoader } from "./image-loader.js";
import { createImageState } from "./image-state.js";

const LOADER_METHODS = [
  "load",
  "release"
];

const STATE_METHODS = [
  "setLoading",
  "setLoaded",
  "setError",
  "setAborted",
  "get",
  "getAll",
  "remove",
  "subscribe"
];

function isObject(value) {
  return (
    value !== null &&
    typeof value === "object"
  );
}

function isFunction(value) {
  return typeof value === "function";
}

function createAbortError(message = "Image loading was aborted.") {
  if (
    typeof DOMException === "function"
  ) {
    return new DOMException(message, "AbortError");
  }

  const error = new Error(message);
  error.name = "AbortError";

  return error;
}

function isAbortError(error) {
  return (
    error?.name === "AbortError" ||
    error?.code === 20
  );
}

function validateMethods(target, methods, label) {
  if (!isObject(target)) {
    throw new TypeError(
      `${label} must be an object.`
    );
  }

  for (const method of methods) {
    if (!isFunction(target[method])) {
      throw new TypeError(
        `${label}.${method} must be a function.`
      );
    }
  }
}

function safeStateUpdate(callback) {
  try {
    return {
      ok: true,
      value: callback(),
      error: null
    };
  } catch (error) {
    return {
      ok: false,
      value: undefined,
      error
    };
  }
}

function normalizeId(value, label = "Image id") {
  if (
    typeof value !== "string" &&
    typeof value !== "number"
  ) {
    throw new TypeError(
      `${label} must be a string or number.`
    );
  }

  const id = String(value).trim();

  if (!id) {
    throw new TypeError(
      `${label} cannot be empty.`
    );
  }

  return id;
}

function normalizeSource(value) {
  if (typeof value === "string") {
    const source = value.trim();

    return source || null;
  }

  if (!isObject(value)) {
    return null;
  }

  const candidates = [
    value.src,
    value.url,
    value.href,
    value.file?.src,
    value.file?.url
  ];

  for (const candidate of candidates) {
    if (
      typeof candidate === "string" &&
      candidate.trim()
    ) {
      return candidate.trim();
    }
  }

  return null;
}

function normalizeOptions(options = {}) {
  if (
    options === null ||
    typeof options !== "object" ||
    Array.isArray(options)
  ) {
    throw new TypeError(
      "Image options must be an object."
    );
  }

  const signal = options.signal ?? null;

  if (signal !== null) {
    if (
      !isObject(signal) ||
      typeof signal.aborted !== "boolean" ||
      !isFunction(signal.addEventListener) ||
      !isFunction(signal.removeEventListener)
    ) {
      throw new TypeError(
        "signal must be a valid AbortSignal."
      );
    }
  }

  return {
    ...options,
    signal
  };
}

export class ImageEngine {
  #loader;
  #state;
  #mediaSelector;

  #ownsLoader = false;
  #ownsState = false;

  #operations = new Map();
  #images = new Map();

  #destroyed = false;

  constructor(options = {}) {
    if (
      options === null ||
      typeof options !== "object" ||
      Array.isArray(options)
    ) {
      throw new TypeError(
        "ImageEngine options must be an object."
      );
    }

    let loader = options.loader ?? null;
    let state = options.state ?? null;

    let ownsLoader = false;
    let ownsState = false;

    try {
      if (!loader) {
        loader = createImageLoader(
          options.loaderOptions ?? {}
        );

        ownsLoader = true;
      }

      if (!state) {
        state = createImageState(
          options.stateOptions ?? {}
        );

        ownsState = true;
      }

      validateMethods(
        loader,
        LOADER_METHODS,
        "ImageLoader"
      );

      validateMethods(
        state,
        STATE_METHODS,
        "ImageState"
      );

      if (
        ownsLoader &&
        !isFunction(loader.destroy)
      ) {
        throw new TypeError(
          "Owned ImageLoader must provide destroy()."
        );
      }

      if (
        ownsState &&
        !isFunction(state.destroy)
      ) {
        throw new TypeError(
          "Owned ImageState must provide destroy()."
        );
      }

      if (
        options.mediaSelector !== undefined &&
        options.mediaSelector !== null
      ) {
        if (
          !isObject(options.mediaSelector) ||
          !isFunction(options.mediaSelector.select) ||
          !isFunction(options.mediaSelector.selectBySlot)
        ) {
          throw new TypeError(
            "mediaSelector must provide select() and selectBySlot()."
          );
        }
      }

      this.#loader = loader;
      this.#state = state;
      this.#mediaSelector =
        options.mediaSelector ?? null;

      this.#ownsLoader = ownsLoader;
      this.#ownsState = ownsState;
    } catch (error) {
      if (
        ownsLoader &&
        isFunction(loader?.destroy)
      ) {
        try {
          loader.destroy();
        } catch {
          // Preserve the original constructor error.
        }
      }

      if (
        ownsState &&
        isFunction(state?.destroy)
      ) {
        try {
          state.destroy();
        } catch {
          // Preserve the original constructor error.
        }
      }

      throw error;
    }
  }

  #assertActive() {
    if (this.#destroyed) {
      throw new Error(
        "ImageEngine has been destroyed."
      );
    }
  }

  #reportStateError(result) {
    if (!result?.ok) {
      return false;
    }

    return true;
  }

  #releaseImage(image) {
    if (!image) {
      return false;
    }

    try {
      this.#loader.release(image);
      return true;
    } catch {
      return false;
    }
  }

  #releaseStoredImage(id) {
    const image = this.#images.get(id);

    if (!image) {
      return false;
    }

    this.#images.delete(id);

    this.#releaseImage(image);

    return true;
  }

  #resolveSelectedSource(selected) {
    if (!selected || !isObject(selected)) {
      return null;
    }

    const candidates = [
      selected.source,
      selected.variant?.source,
      selected.variant,
      selected.asset?.source,
      selected.asset,
      selected
    ];

    for (const candidate of candidates) {
      const source = normalizeSource(candidate);

      if (source) {
        return source;
      }
    }

    return null;
  }

  #createOperation(id, options) {
    const controller = new AbortController();

    const operation = {
      id,
      controller,
      signal: controller.signal,
      externalSignal: options.signal,
      externalAbortHandler: null,
      cancelled: false,
      suppressStateUpdate: false,
      startedAt: Date.now()
    };

    if (options.signal) {
      operation.externalAbortHandler = () => {
        operation.cancelled = true;

        if (!controller.signal.aborted) {
          controller.abort();
        }
      };

      options.signal.addEventListener(
        "abort",
        operation.externalAbortHandler,
        { once: true }
      );
    }

    return operation;
  }

  #removeExternalAbortListener(operation) {
    const signal = operation?.externalSignal;
    const handler = operation?.externalAbortHandler;

    if (!signal || !handler) {
      return;
    }

    try {
      signal.removeEventListener(
        "abort",
        handler
      );
    } catch {
      // Listener cleanup must not interrupt operation cleanup.
    }

    operation.externalAbortHandler = null;
  }

  #isCurrentOperation(operation) {
    return (
      this.#operations.get(operation.id) === operation
    );
  }

  async #load(id, source, options = {}) {
    this.#assertActive();

    const key = normalizeId(id);
    const normalizedOptions = normalizeOptions(options);

    if (
      typeof source !== "string" ||
      !source.trim()
    ) {
      throw new TypeError(
        "Image source must be a non-empty string."
      );
    }

    if (normalizedOptions.signal?.aborted) {
      throw createAbortError();
    }

    const previousOperation =
      this.#operations.get(key);

    if (previousOperation) {
      previousOperation.cancelled = true;

      if (!previousOperation.signal.aborted) {
        previousOperation.controller.abort();
      }
    }

    const operation = this.#createOperation(
      key,
      normalizedOptions
    );

    this.#operations.set(key, operation);

    const loadingResult = safeStateUpdate(() =>
      this.#state.setLoading(key, source)
    );

    if (!this.#reportStateError(loadingResult)) {
      this.#removeExternalAbortListener(operation);

      if (this.#isCurrentOperation(operation)) {
        this.#operations.delete(key);
      }

      operation.suppressStateUpdate = true;
      operation.controller.abort();

      throw loadingResult.error;
    }

    try {
      const image = await this.#loader.load(
        source,
        {
          ...normalizedOptions,
          signal: operation.signal
        }
      );

      if (
        this.#destroyed ||
        operation.cancelled ||
        operation.signal.aborted ||
        !this.#isCurrentOperation(operation)
      ) {
        this.#releaseImage(image);

        throw createAbortError();
      }

      const previousImage = this.#images.get(key);

      this.#images.set(key, image);

      const loadedResult = safeStateUpdate(() =>
        this.#state.setLoaded(
          key,
          image,
          source
        )
      );

      if (!loadedResult.ok) {
        if (this.#images.get(key) === image) {
          this.#images.delete(key);
        }

        this.#releaseImage(image);

        safeStateUpdate(() =>
          this.#state.remove(key)
        );

        if (previousImage) {
          this.#images.set(key, previousImage);
        }

        throw loadedResult.error;
      }

      if (
        previousImage &&
        previousImage !== image
      ) {
        this.#releaseImage(previousImage);
      }

      return image;
    } catch (error) {
      const aborted =
        operation.cancelled ||
        operation.signal.aborted ||
        isAbortError(error);

      if (
        !operation.suppressStateUpdate &&
        !this.#destroyed &&
        this.#isCurrentOperation(operation)
      ) {
        if (aborted) {
          safeStateUpdate(() =>
            this.#state.setAborted(
              key,
              source
            )
          );
        } else {
          safeStateUpdate(() =>
            this.#state.setError(
              key,
              error,
              source
            )
          );
        }
      }

      throw error;
    } finally {
      this.#removeExternalAbortListener(operation);

      if (this.#isCurrentOperation(operation)) {
        this.#operations.delete(key);
      }
    }
  }

  load(id, source, options = {}) {
    this.#assertActive();

    return this.#load(
      id,
      source,
      options
    );
  }

  loadAsset(assetId, options = {}) {
    this.#assertActive();

    if (!this.#mediaSelector) {
      throw new Error(
        "MediaSelector has not been configured."
      );
    }

    const key = normalizeId(
      assetId,
      "Asset id"
    );

    const normalizedOptions =
      normalizeOptions(options);

    const selected = this.#mediaSelector.select(
      key,
      normalizedOptions.context ?? {}
    );

    if (!selected) {
      throw new Error(
        `No media source could be selected for asset "${key}".`
      );
    }

    const source =
      this.#resolveSelectedSource(selected);

    if (!source) {
      throw new Error(
        `Selected asset "${key}" has no usable image source.`
      );
    }

    const imageId =
      normalizedOptions.id !== undefined
        ? normalizeId(normalizedOptions.id)
        : key;

    return this.#load(
      imageId,
      source,
      normalizedOptions
    );
  }

  loadSlot(slotId, options = {}) {
    this.#assertActive();

    if (!this.#mediaSelector) {
      throw new Error(
        "MediaSelector has not been configured."
      );
    }

    const key = normalizeId(
      slotId,
      "Slot id"
    );

    const normalizedOptions =
      normalizeOptions(options);

    const selectedItems =
      this.#mediaSelector.selectBySlot(
        key,
        normalizedOptions.context ?? {}
      );

    if (!Array.isArray(selectedItems)) {
      throw new TypeError(
        "MediaSelector.selectBySlot() must return an array."
      );
    }

    const imageItems = selectedItems.filter(item =>
      item?.asset?.type === "image" ||
      item?.type === "image"
    );

    const results = [];

    for (let index = 0; index < imageItems.length; index += 1) {
      const selected = imageItems[index];

      const source =
        this.#resolveSelectedSource(selected);

      if (!source) {
        continue;
      }

      const imageId =
        `${key}:${selected.asset?.id ?? index}`;

      results.push({
        id: imageId,
        source,
        selected
      });
    }

    return Promise.all(
      results.map(item =>
        this.#load(
          item.id,
          item.source,
          normalizedOptions
        )
      )
    );
  }

  cancel(id) {
    this.#assertActive();

    const key = normalizeId(id);
    const operation = this.#operations.get(key);

    if (!operation) {
      return false;
    }

    operation.cancelled = true;

    if (!operation.signal.aborted) {
      operation.controller.abort();
    }

    return true;
  }

  cancelAll() {
    this.#assertActive();

    let cancelledCount = 0;

    for (const operation of this.#operations.values()) {
      if (!operation.cancelled) {
        operation.cancelled = true;
        cancelledCount += 1;
      }

      if (!operation.signal.aborted) {
        operation.controller.abort();
      }
    }

    return cancelledCount;
  }

  release(id) {
    this.#assertActive();

    const key = normalizeId(id);
    const operation = this.#operations.get(key);

    if (operation) {
      operation.suppressStateUpdate = true;
      operation.cancelled = true;

      if (!operation.signal.aborted) {
        operation.controller.abort();
      }
    }

    const hadImage = this.#images.has(key);

    this.#releaseStoredImage(key);

    const stateResult = safeStateUpdate(() =>
      this.#state.remove(key)
    );

    const hadRecord =
      stateResult.ok &&
      stateResult.value !== undefined &&
      stateResult.value !== null;

    return hadImage || hadRecord;
  }

  reset() {
    this.#assertActive();

    const ids = new Set([
      ...this.#images.keys()
    ]);

    const stateResult = safeStateUpdate(() =>
      this.#state.getAll()
    );

    if (
      stateResult.ok &&
      Array.isArray(stateResult.value)
    ) {
      for (const record of stateResult.value) {
        if (
          record &&
          (typeof record.id === "string" ||
            typeof record.id === "number")
        ) {
          ids.add(String(record.id));
        }
      }
    }

    for (const operation of this.#operations.values()) {
      operation.suppressStateUpdate = true;
      operation.cancelled = true;

      if (!operation.signal.aborted) {
        operation.controller.abort();
      }

      ids.add(operation.id);
    }

    for (const id of ids) {
      this.#releaseStoredImage(id);

      safeStateUpdate(() =>
        this.#state.remove(id)
      );
    }

    return ids.size;
  }

  get(id) {
    this.#assertActive();

    return this.#state.get(
      normalizeId(id)
    );
  }

  getAll() {
    this.#assertActive();

    return this.#state.getAll();
  }

  getImage(id) {
    this.#assertActive();

    return (
      this.#images.get(
        normalizeId(id)
      ) ?? null
    );
  }

  has(id) {
    this.#assertActive();

    const key = normalizeId(id);

    return (
      this.#images.has(key) ||
      this.#state.get(key) !== undefined
    );
  }

  subscribe(listener) {
    this.#assertActive();

    if (!isFunction(listener)) {
      throw new TypeError(
        "Image state listener must be a function."
      );
    }

    return this.#state.subscribe(listener);
  }

  get size() {
    this.#assertActive();

    return this.#images.size;
  }

  get activeOperations() {
    this.#assertActive();

    return this.#operations.size;
  }

  destroy() {
    if (this.#destroyed) {
      return false;
    }

    this.#destroyed = true;

    for (const operation of this.#operations.values()) {
      operation.suppressStateUpdate = true;
      operation.cancelled = true;

      if (!operation.signal.aborted) {
        operation.controller.abort();
      }

      this.#removeExternalAbortListener(operation);
    }

    this.#operations.clear();

    for (const image of this.#images.values()) {
      this.#releaseImage(image);
    }

    this.#images.clear();

    if (this.#ownsLoader) {
      try {
        this.#loader.destroy();
      } catch {
        // Continue cleaning up owned resources.
      }
    }

    if (this.#ownsState) {
      try {
        this.#state.destroy();
      } catch {
        // Cleanup is best-effort and idempotent.
      }
    }

    return true;
  }
}

export function createImageEngine(options = {}) {
  return new ImageEngine(options);
}

export default createImageEngine;

