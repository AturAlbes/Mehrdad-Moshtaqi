
/*
 * Mehrdad Moshtaqi Website
 * Error Handler
 * Version: 1.1.0
 *
 * Centralized application error management.
 *
 * Features:
 * - Error normalization.
 * - Centralized error reporting.
 * - Bounded error history.
 * - Safe context capture.
 * - Optional EventBus integration.
 * - Optional error reporting callback.
 * - Sync and async function capturing.
 * - Error reporting isolation.
 * - Lifecycle management.
 */

const copyContext = (context) => {
  if (
    context === null ||
    typeof context !== "object" ||
    Array.isArray(context)
  ) {
    return Object.create(null);
  }

  const result = Object.create(null);

  try {
    const descriptors = Object.getOwnPropertyDescriptors(context);

    for (const [key, descriptor] of Object.entries(descriptors)) {
      if (Object.prototype.hasOwnProperty.call(descriptor, "value")) {
        Object.defineProperty(result, key, {
          value: descriptor.value,
          enumerable: true,
          configurable: false,
          writable: false
        });
      }
    }
  } catch {
    // A hostile Proxy or inaccessible descriptor set yields an empty context.
    return Object.create(null);
  }

  return Object.freeze(result);
};

export class ErrorHandler {
  #errors = [];
  #nextId = 0;
  #maxErrors;
  #eventBus;
  #onError;
  #destroyed = false;

  constructor(options = {}) {
    if (
      options === null ||
      typeof options !== "object" ||
      Array.isArray(options)
    ) {
      throw new TypeError("ErrorHandler options must be an object.");
    }

    const maxErrors = options.maxErrors ?? 100;

    if (!Number.isSafeInteger(maxErrors) || maxErrors < 1) {
      throw new TypeError("maxErrors must be a positive safe integer.");
    }

    if (options.eventBus != null && typeof options.eventBus.emit !== "function") {
      throw new TypeError("eventBus must provide an emit method.");
    }

    if (options.onError != null && typeof options.onError !== "function") {
      throw new TypeError("onError must be a function.");
    }

    this.#maxErrors = maxErrors;
    this.#eventBus = options.eventBus ?? null;
    this.#onError = options.onError ?? null;
  }

  normalize(value) {
    if (value instanceof Error) {
      return value;
    }

    if (value === undefined) {
      return new Error("Unknown error (undefined value).");
    }

    if (value === null) {
      return new Error("Unknown error (null value).");
    }

    if (typeof value === "string") {
      return new Error(value);
    }

    let message;

    try {
      message = JSON.stringify(value);
    } catch {
      message = undefined;
    }

    if (message === undefined) {
      try {
        message = String(value);
      } catch {
        message = "[unserializable value]";
      }
    }

    return new Error(message);
  }

  #createRecord(error, context) {
    if (this.#destroyed) {
      return null;
    }

    this.#nextId += 1;

    const record = Object.freeze({
      id: this.#nextId,
      error,
      name: typeof error.name === "string" ? error.name : "Error",
      message: typeof error.message === "string" ? error.message : String(error.message ?? ""),
      stack: typeof error.stack === "string" ? error.stack : null,
      context: copyContext(context),
      timestamp: Date.now()
    });

    this.#errors.push(record);

    if (this.#errors.length > this.#maxErrors) {
      this.#errors.splice(0, this.#errors.length - this.#maxErrors);
    }

    this.#notify(record);
    return record;
  }

  handle(value, context = {}) {
    if (this.#destroyed) {
      return null;
    }

    return this.#createRecord(this.normalize(value), context);
  }

  report(value, context = {}) {
    return this.handle(value, context);
  }

  capture(callback, context = {}) {
    this.#assertActive();

    if (typeof callback !== "function") {
      throw new TypeError("Captured callback must be a function.");
    }

    const handler = this;

    return function (...args) {
      let result;

      try {
        result = callback.apply(this, args);

        if (result !== null && result !== undefined) {
          const then = result.then;

          if (typeof then === "function") {
            return Promise.resolve(result).catch((error) => {
              handler.handle(error, context);
              throw error;
            });
          }
        }

        return result;
      } catch (error) {
        handler.handle(error, context);
        throw error;
      }
    };
  }

  async execute(callback, context = {}) {
    this.#assertActive();

    if (typeof callback !== "function") {
      throw new TypeError("Execute callback must be a function.");
    }

    try {
      const value = await callback();

      return {
        success: true,
        value,
        error: null,
        record: null
      };
    } catch (value) {
      const error = this.normalize(value);
      const record = this.#createRecord(error, context);

      return {
        success: false,
        value: undefined,
        error,
        record
      };
    }
  }

  getErrors(options = {}) {
    if (
      options === null ||
      typeof options !== "object" ||
      Array.isArray(options)
    ) {
      throw new TypeError("getErrors options must be an object.");
    }

    const limit = options.limit ?? this.#errors.length;

    if (!Number.isSafeInteger(limit) || limit < 0) {
      throw new TypeError("Error history limit must be a non-negative safe integer.");
    }

    return limit === 0 ? [] : this.#errors.slice(-limit).reverse();
  }

  get lastError() {
    return this.#errors.length === 0
      ? null
      : this.#errors[this.#errors.length - 1];
  }

  get size() {
    return this.#errors.length;
  }

  get destroyed() {
    return this.#destroyed;
  }

  clear() {
    const count = this.#errors.length;
    this.#errors = [];
    return count;
  }

  #notify(record) {
    if (this.#onError) {
      try {
        const result = this.#onError(record);

        if (result && typeof result.then === "function") {
          Promise.resolve(result).catch(() => {});
        }
      } catch {
        // Reporting callback failures are isolated.
      }
    }

    if (this.#eventBus) {
      try {
        this.#eventBus.emit("error:handled", record);
      } catch {
        // EventBus failures are isolated.
      }
    }
  }

  #assertActive() {
    if (this.#destroyed) {
      throw new Error("ErrorHandler has already been destroyed.");
    }
  }

  destroy() {
    if (this.#destroyed) {
      return;
    }

    this.clear();
    this.#eventBus = null;
    this.#onError = null;
    this.#destroyed = true;
  }
}

export default ErrorHandler;
