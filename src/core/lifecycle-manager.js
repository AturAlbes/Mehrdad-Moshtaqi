/*
 * Mehrdad Moshtaqi Website
 * Lifecycle Manager
 * Version: 1.0.1
 *
 * Manages application and component resource lifecycles.
 *
 * Features:
 * - Centralized cleanup registration.
 * - Named cleanup tasks.
 * - Reverse-order cleanup execution.
 * - Async cleanup support.
 * - Idempotent cleanup execution.
 * - Independent lifecycle scopes.
 * - Parent-child lifecycle management.
 * - Cleanup error isolation.
 * - Lifecycle state tracking.
 * - Concurrent disposal protection.
 * - Shared disposal promises.
 */

export class LifecycleManager {
  #tasks = new Map();
  #nextId = 0;
  #destroyed = false;
  #destroyPromise = null;
  #disposePromise = null;
  #disposing = false;
  #onError;

  constructor(options = {}) {
    if (
      options === null ||
      typeof options !== "object" ||
      Array.isArray(options)
    ) {
      throw new TypeError(
        "LifecycleManager options must be an object."
      );
    }

    this.#onError =
      typeof options.onError === "function"
        ? options.onError
        : null;
  }

  register(name, cleanup) {
    this.#assertActive();

    if (
      typeof name !== "string" ||
      name.trim().length === 0
    ) {
      throw new TypeError(
        "Cleanup task name must be a non-empty string."
      );
    }

    if (typeof cleanup !== "function") {
      throw new TypeError(
        "Cleanup task must be a function."
      );
    }

    const normalizedName = name.trim();

    if (this.#tasks.has(normalizedName)) {
      throw new Error(
        `Cleanup task "${normalizedName}" is already registered.`
      );
    }

    this.#tasks.set(normalizedName, {
      id: normalizedName,
      cleanup,
      executed: false
    });

    return normalizedName;
  }

  add(cleanup) {
    this.#assertActive();

    if (typeof cleanup !== "function") {
      throw new TypeError(
        "Cleanup task must be a function."
      );
    }

    let id;

    do {
      this.#nextId += 1;
      id = `cleanup:${this.#nextId}`;
    } while (this.#tasks.has(id));

    this.#tasks.set(id, {
      id,
      cleanup,
      executed: false
    });

    return id;
  }

  remove(id) {
    this.#assertActive();

    if (typeof id !== "string") {
      return false;
    }

    return this.#tasks.delete(id);
  }

  async dispose(id) {
    this.#assertActive();

    if (typeof id !== "string") {
      return false;
    }

    const task = this.#tasks.get(id);

    if (!task || task.executed) {
      return false;
    }

    task.executed = true;
    this.#tasks.delete(id);

    try {
      await task.cleanup();

      return true;
    } catch (error) {
      this.#reportError(error, {
        operation: "dispose",
        taskId: id
      });

      return false;
    }
  }

  disposeAll() {
    if (this.#disposePromise) {
      return this.#disposePromise;
    }

    if (this.#tasks.size === 0) {
      return Promise.resolve({
        disposed: 0,
        failed: 0,
        errors: []
      });
    }

    this.#disposing = true;

    const operation = this.#runDisposal();

    this.#disposePromise = operation;

    operation.then(
      () => {
        if (this.#disposePromise === operation) {
          this.#disposePromise = null;
        }
      },
      () => {
        if (this.#disposePromise === operation) {
          this.#disposePromise = null;
        }
      }
    );

    return operation;
  }

  async #runDisposal() {
    let disposed = 0;
    const errors = [];

    try {
      while (this.#tasks.size > 0) {
        const tasks = Array.from(
          this.#tasks.values()
        ).reverse();

        this.#tasks.clear();

        for (const task of tasks) {
          if (task.executed) {
            continue;
          }

          task.executed = true;

          try {
            await task.cleanup();
            disposed += 1;
          } catch (error) {
            errors.push({
              taskId: task.id,
              error
            });

            this.#reportError(error, {
              operation: "disposeAll",
              taskId: task.id
            });
          }
        }
      }
    } finally {
      this.#disposing = false;
    }

    return {
      disposed,
      failed: errors.length,
      errors
    };
  }

  createScope(name) {
    this.#assertActive();

    if (
      typeof name !== "string" ||
      name.trim().length === 0
    ) {
      throw new TypeError(
        "Scope name must be a non-empty string."
      );
    }

    const normalizedName = name.trim();

    const scope = new LifecycleManager({
      onError: this.#onError
    });

    this.register(
      `scope:${normalizedName}`,
      () => scope.destroy()
    );

    return scope;
  }

  destroy() {
    if (this.#destroyPromise) {
      return this.#destroyPromise;
    }

    this.#destroyed = true;

    this.#destroyPromise = this.disposeAll();

    return this.#destroyPromise;
  }

  get destroyed() {
    return this.#destroyed;
  }

  get size() {
    return this.#tasks.size;
  }

  get taskIds() {
    return Array.from(this.#tasks.keys());
  }

  #reportError(error, context) {
    if (!this.#onError) {
      return;
    }

    try {
      this.#onError(error, context);
    } catch {
      // Error reporting must not interrupt cleanup.
    }
  }

  #assertActive() {
    if (this.#destroyed) {
      throw new Error(
        "LifecycleManager has already been destroyed."
      );
    }

    if (this.#disposing) {
      throw new Error(
        "LifecycleManager is currently disposing resources."
      );
    }
  }
}

export default LifecycleManager;
