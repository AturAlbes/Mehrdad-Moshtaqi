
/*
 * Mehrdad Moshtaqi Website
 * Lifecycle Manager
 * Version: 1.1.0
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
 * - Shared concurrent disposal operations.
 */

export class LifecycleManager {
  #tasks = new Map();
  #activeDisposals = new Map();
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
      throw new TypeError("LifecycleManager options must be an object.");
    }

    if (options.onError != null && typeof options.onError !== "function") {
      throw new TypeError("LifecycleManager onError must be a function.");
    }

    this.#onError = options.onError ?? null;
  }

  #assertActive() {
    if (this.#destroyed) {
      throw new Error("LifecycleManager has already been destroyed.");
    }

    if (this.#disposing) {
      throw new Error("LifecycleManager is currently disposing resources.");
    }
  }

  #reportError(error, context) {
    if (!this.#onError) {
      return;
    }

    try {
      const result = this.#onError(error, context);

      if (result && typeof result.then === "function") {
        Promise.resolve(result).catch(() => {});
      }
    } catch {
      // Error reporting must not interrupt cleanup.
    }
  }

  register(name, cleanup) {
    this.#assertActive();

    if (typeof name !== "string" || name.trim() === "") {
      throw new TypeError("Cleanup task name must be a non-empty string.");
    }

    if (typeof cleanup !== "function") {
      throw new TypeError("Cleanup task must be a function.");
    }

    const normalizedName = name.trim();

    if (this.#tasks.has(normalizedName) || this.#activeDisposals.has(normalizedName)) {
      throw new Error(`Cleanup task "${normalizedName}" is already registered or disposing.`);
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
      throw new TypeError("Cleanup task must be a function.");
    }

    let id;

    do {
      this.#nextId += 1;
      id = `cleanup:${this.#nextId}`;
    } while (this.#tasks.has(id) || this.#activeDisposals.has(id));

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

  dispose(id) {
    if (typeof id !== "string") {
      return Promise.resolve(false);
    }

    if (this.#activeDisposals.has(id)) {
      return this.#activeDisposals.get(id).publicPromise;
    }

    if (this.#destroyed || this.#disposing) {
      return Promise.resolve(false);
    }

    const task = this.#tasks.get(id);

    if (!task || task.executed) {
      return Promise.resolve(false);
    }

    this.#tasks.delete(id);
    return this.#startTask(task, "dispose").publicPromise;
  }

  #startTask(task, operation) {
    if (task.executed) {
      return {
        resultPromise: Promise.resolve({
          success: false,
          taskId: task.id,
          error: null
        }),
        publicPromise: Promise.resolve(false)
      };
    }

    task.executed = true;

    const resultPromise = Promise.resolve()
      .then(() => task.cleanup())
      .then(
        () => ({
          success: true,
          taskId: task.id,
          error: null
        }),
        (error) => {
          this.#reportError(error, {
            operation,
            taskId: task.id
          });

          return {
            success: false,
            taskId: task.id,
            error
          };
        }
      );

    const publicPromise = resultPromise.then((result) => result.success);
    const entry = { resultPromise, publicPromise };

    this.#activeDisposals.set(task.id, entry);

    resultPromise.finally(() => {
      if (this.#activeDisposals.get(task.id) === entry) {
        this.#activeDisposals.delete(task.id);
      }
    });

    return entry;
  }

  disposeAll() {
    if (this.#disposePromise) {
      return this.#disposePromise;
    }

    if (this.#tasks.size === 0 && this.#activeDisposals.size === 0) {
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

    const collectResult = (result) => {
      if (result.success) {
        disposed += 1;
      } else if (result.error !== null) {
        errors.push({
          taskId: result.taskId,
          error: result.error
        });
      }
    };

    try {
      while (this.#activeDisposals.size > 0) {
        const activeResults = await Promise.all(
          [...this.#activeDisposals.values()].map((entry) => entry.resultPromise)
        );

        for (const result of activeResults) {
          collectResult(result);
        }
      }

      while (this.#tasks.size > 0) {
        const tasks = [...this.#tasks.values()].reverse();
        this.#tasks.clear();

        for (const task of tasks) {
          const result = await this.#startTask(task, "disposeAll").resultPromise;
          collectResult(result);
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

    if (typeof name !== "string" || name.trim() === "") {
      throw new TypeError("Scope name must be a non-empty string.");
    }

    const normalizedName = name.trim();
    const scope = new LifecycleManager({ onError: this.#onError });

    this.register(`scope:${normalizedName}`, () => scope.destroy());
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
    return [...this.#tasks.keys()];
  }
}

export default LifecycleManager;
