/*
 * Mehrdad Moshtaqi Website
 * Error Handler
 * Version: 1.0.1
 *
 * Centralized application error management.
 *
 * Features:
 * - Error normalization.
 * - Centralized error reporting.
 * - Error history management.
 * - Configurable history limit.
 * - Context-aware error records.
 * - Optional EventBus integration.
 * - Optional error reporting callback.
 * - Sync and async function capturing.
 * - Error reporting isolation.
 * - Lifecycle management.
 */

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
      throw new TypeError(
        "ErrorHandler options must be an object."
      );
    }

    const maxErrors = options.maxErrors ?? 100;

    if (
      !Number.isInteger(maxErrors) ||
      maxErrors < 1
    ) {
      throw new TypeError(
        "maxErrors must be a positive integer."
      );
    }

    if (
      options.eventBus !== undefined &&
      options.eventBus !== null &&
      typeof options.eventBus.emit !== "function"
    ) {
      throw new TypeError(
        "eventBus must provide an emit method."
      );
    }

    if (
      options.onError !== undefined &&
      options.onError !== null &&
      typeof options.onError !== "function"
    ) {
      throw new TypeError(
        "onError must be a function."
      );
    }

    this.#maxErrors = maxErrors;

    this.#eventBus = options.eventBus ?? null;

    this.#onError = options.onError ?? null;
  }

  /**
   * Normalizes unknown error values into an Error instance.
   *
   * - Error instances are returned as-is.
   * - Strings become Error(message).
   * - undefined and null produce descriptive messages.
   * - Other values are serialized; circular values fall back
   *   to String().
   *
   * @param {*} value
   * @returns {Error}
   */
  normalize(value) {
    if (value instanceof Error) {
      return value;
    }

    if (value === undefined) {
      return new Error(
        "Unknown error (undefined value)."
      );
    }

    if (value === null) {
      return new Error(
        "Unknown error (null value)."
      );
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

  /**
   * Handles and records an error.
   *
   * After destroy(), this method returns null instead of
   * throwing, because it is the error-management entry point.
   *
   * @param {*} value
   * @param {object} context
   * @returns {object|null}
   */
  handle(value, context = {}) {
    if (this.#destroyed) {
      return null;
    }

    const error = this.normalize(value);

    const normalizedContext =
      context !== null &&
      typeof context === "object" &&
      !Array.isArray(context)
        ? { ...context }
        : {};

    this.#nextId += 1;

    const record = {
      id: this.#nextId,
      error,
      name: error.name || "Error",
      message: error.message,
      stack: error.stack ?? null,
      context: normalizedContext,
      timestamp: Date.now()
    };

    this.#errors.push(record);

    if (this.#errors.length > this.#maxErrors) {
      this.#errors.splice(
        0,
        this.#errors.length - this.#maxErrors
      );
    }

    this.#notify(record);

    return record;
  }

  /**
   * Alias for handle().
   *
   * @param {*} value
   * @param {object} context
   * @returns {object|null}
   */
  report(value, context = {}) {
    return this.handle(value, context);
  }

  /**
   * Captures errors from a synchronous or asynchronous function.
   *
   * The original function's arguments and this context
   * are preserved. Errors are recorded and then re-thrown so
   * the caller keeps its normal error behavior.
   *
   * For a non-throwing alternative, use execute().
   *
   * @param {Function} callback
   * @param {object} context
   * @returns {Function}
   */
  capture(callback, context = {}) {
    this.#assertActive();

    if (typeof callback !== "function") {
      throw new TypeError(
        "Captured callback must be a function."
      );
    }

    const handler = this;

    return function (...args) {
      let result;

      try {
        result = callback.apply(this, args);
      } catch (error) {
        handler.handle(error, context);

        throw error;
      }

      if (
        result !== null &&
        result !== undefined &&
        typeof result.then === "function"
      ) {
        return Promise.resolve(result).catch(
          (error) => {
            handler.handle(error, context);

            throw error;
          }
        );
      }

      return result;
    };
  }

  /**
   * Executes a synchronous or asynchronous operation and
   * returns a structured result.
   *
   * Errors are recorded but not re-thrown. The returned
   * object always has the shape:
   *   { success, value, error, record }
   *
   * For a throwing alternative, use capture().
   *
   * @param {Function} callback
   * @param {object} context
   * @returns {Promise<object>}
   */
  async execute(callback, context = {}) {
    this.#assertActive();

    if (typeof callback !== "function") {
      throw new TypeError(
        "Execute callback must be a function."
      );
    }

    try {
      const value = await callback();

      return {
        success: true,
        value,
        error: null,
        record: null
      };
    } catch (error) {
      const record = this.handle(error, context);

      return {
        success: false,
        value: undefined,
        error: this.normalize(error),
        record
      };
    }
  }

  /**
   * Returns recorded errors, most recent first.
   *
   * @param {object} options
   * @param {number} [options.limit]
   * @returns {object[]}
   */
  getErrors(options = {}) {
    if (
      options === null ||
      typeof options !== "object" ||
      Array.isArray(options)
    ) {
      throw new TypeError(
        "getErrors options must be an object."
      );
    }

    const limit = options.limit ?? this.#errors.length;

    if (
      !Number.isInteger(limit) ||
      limit < 0
    ) {
      throw new TypeError(
        "Error history limit must be a non-negative integer."
      );
    }

    if (limit === 0) {
      return [];
    }

    return this.#errors
      .slice(-limit)
      .reverse();
  }

  /**
   * Returns the most recently recorded error.
   *
   * @returns {object|null}
   */
  get lastError() {
    if (this.#errors.length === 0) {
      return null;
    }

    return this.#errors[
      this.#errors.length - 1
    ];
  }

  /**
   * Returns the number of recorded errors.
   *
   * @returns {number}
   */
  get size() {
    return this.#errors.length;
  }

  /**
   * Clears recorded error history.
   *
   * @returns {number} number of cleared records
   */
  clear() {
    const count = this.#errors.length;

    this.#errors = [];

    return count;
  }

  /**
   * Reports an error to configured integrations.
   *
   * Reporting failures are isolated and do not
   * interrupt the error handling process.
   *
   * @param {object} record
   */
  #notify(record) {
    if (this.#onError) {
      try {
        this.#onError(record);
      } catch {
        // Reporting callback failures are isolated.
      }
    }

    if (this.#eventBus) {
      try {
        this.#eventBus.emit(
          "error:handled",
          record
        );
      } catch {
        // EventBus failures are isolated.
      }
    }
  }

  /**
   * Ensures that the handler is still active.
   */
  #assertActive() {
    if (this.#destroyed) {
      throw new Error(
        "ErrorHandler has already been destroyed."
      );
    }
  }

  /**
   * Destroys the error handler and releases references.
   */
  destroy() {
    if (this.#destroyed) {
      return;
    }

    this.clear();

    this.#eventBus = null;
    this.#onError = null;

    this.#destroyed = true;
  }

  /**
   * Returns whether the handler is destroyed.
   *
   * @returns {boolean}
   */
  get destroyed() {
    return this.#destroyed;
  }
}

export default ErrorHandler;
