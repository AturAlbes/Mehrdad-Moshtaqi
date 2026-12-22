/*
 * Mehrdad Moshtaqi Website
 * Storage Service
 * Version: 1.0.1
 *
 * Provides safe browser storage operations.
 *
 * Features:
 * - localStorage and sessionStorage support.
 * - Safe JSON serialization and parsing.
 * - Optional key prefix.
 * - Configurable storage availability.
 * - Expiration support.
 * - Safe fallback when storage is unavailable.
 * - Bulk operations.
 * - Storage event subscriptions.
 * - Lifecycle cleanup.
 */

const STORAGE_TYPES = Object.freeze({
  LOCAL: "local",
  SESSION: "session",
});

const DEFAULT_OPTIONS = Object.freeze({
  type: STORAGE_TYPES.LOCAL,
  prefix: "mehrdad:",
  ttl: 0,
});

const isPlainObject = (value) => {
  if (
    value === null ||
    typeof value !== "object"
  ) {
    return false;
  }

  try {
    const prototype = Object.getPrototypeOf(value);

    return (
      prototype === Object.prototype ||
      prototype === null
    );
  } catch {
    return false;
  }
};

const isValidKey = (key) => (
  typeof key === "string" &&
  key.trim().length > 0
);

const isValidTTL = (ttl) => (
  typeof ttl === "number" &&
  Number.isFinite(ttl) &&
  ttl >= 0
);

const safeParse = (value) => {
  try {
    return {
      success: true,
      value: JSON.parse(value),
    };
  } catch {
    return {
      success: false,
      value: null,
    };
  }
};

const safeStringify = (value) => {
  try {
    const result = JSON.stringify(value);

    if (typeof result !== "string") {
      return {
        success: false,
        value: null,
      };
    }

    return {
      success: true,
      value: result,
    };
  } catch {
    return {
      success: false,
      value: null,
    };
  }
};

export class StorageService {
  #storage = null;
  #type;
  #prefix;
  #defaultTTL;
  #available = false;
  #destroyed = false;
  #listeners = new Set();
  #boundStorageHandler = null;

  constructor(options = {}) {
    if (!isPlainObject(options)) {
      throw new TypeError(
        "Storage options must be a plain object."
      );
    }

    const {
      type = DEFAULT_OPTIONS.type,
      prefix = DEFAULT_OPTIONS.prefix,
      ttl = DEFAULT_OPTIONS.ttl,
    } = options;

    if (
      type !== STORAGE_TYPES.LOCAL &&
      type !== STORAGE_TYPES.SESSION
    ) {
      throw new TypeError(
        "Storage type must be 'local' or 'session'."
      );
    }

    if (
      typeof prefix !== "string" ||
      prefix.length > 200
    ) {
      throw new TypeError(
        "Storage prefix must be a string with a maximum length of 200."
      );
    }

    if (!isValidTTL(ttl)) {
      throw new TypeError(
        "Storage TTL must be a non-negative finite number."
      );
    }

    this.#type = type;
    this.#prefix = prefix;
    this.#defaultTTL = ttl;

    this.#initialize();
  }

  #initialize() {
    if (typeof window === "undefined") {
      return;
    }

    try {
      const storage = (
        this.#type === STORAGE_TYPES.LOCAL
          ? window.localStorage
          : window.sessionStorage
      );

      if (!storage) {
        return;
      }

      const testKey = `${this.#prefix}__availability_test__`;

      storage.setItem(testKey, "1");
      storage.removeItem(testKey);

      this.#storage = storage;
      this.#available = true;

      this.#boundStorageHandler = (
        event
      ) => {
        this.#handleStorageEvent(event);
      };

      window.addEventListener(
        "storage",
        this.#boundStorageHandler
      );
    } catch {
      this.#storage = null;
      this.#available = false;
    }
  }

  #assertActive() {
    if (this.#destroyed) {
      throw new Error(
        "StorageService has been destroyed."
      );
    }
  }

  #getFullKey(key) {
    return `${this.#prefix}${key}`;
  }

  #notify(change) {
    for (const listener of this.#listeners) {
      try {
        listener(change);
      } catch {
        // Listener errors must not break storage operations.
      }
    }
  }

  #handleStorageEvent(event) {
    if (
      this.#destroyed ||
      !event ||
      typeof event.key !== "string"
    ) {
      return;
    }

    if (!event.key.startsWith(this.#prefix)) {
      return;
    }

    const key = event.key.slice(
      this.#prefix.length
    );

    const storageArea =
      typeof window !== "undefined" &&
      event.storageArea === window.sessionStorage
        ? STORAGE_TYPES.SESSION
        : typeof window !== "undefined" &&
          event.storageArea === window.localStorage
          ? STORAGE_TYPES.LOCAL
          : this.#type;

    this.#notify({
      type: "external-change",
      key,
      oldValue: event.oldValue,
      newValue: event.newValue,
      storageArea,
      url: event.url || null,
    });
  }

  #readRaw(key) {
    if (!this.#available || !this.#storage) {
      return null;
    }

    try {
      return this.#storage.getItem(
        this.#getFullKey(key)
      );
    } catch {
      return null;
    }
  }

  #writeRaw(key, value) {
    if (!this.#available || !this.#storage) {
      return false;
    }

    try {
      this.#storage.setItem(
        this.#getFullKey(key),
        value
      );

      return true;
    } catch {
      return false;
    }
  }

  #removeRaw(key) {
    if (!this.#available || !this.#storage) {
      return false;
    }

    try {
      this.#storage.removeItem(
        this.#getFullKey(key)
      );

      return true;
    } catch {
      return false;
    }
  }

  set(key, value, options = {}) {
    this.#assertActive();

    if (!isValidKey(key)) {
      return false;
    }

    if (!isPlainObject(options)) {
      return false;
    }

    const ttl = (
      options.ttl === undefined
        ? this.#defaultTTL
        : options.ttl
    );

    if (!isValidTTL(ttl)) {
      return false;
    }

    const serialized = safeStringify({
      value,
      expiresAt: ttl > 0
        ? Date.now() + ttl
        : null,
    });

    if (!serialized.success) {
      return false;
    }

    const success = this.#writeRaw(
      key,
      serialized.value
    );

    if (success) {
      this.#notify({
        type: "set",
        key,
        value,
        storageArea: this.#type,
      });
    }

    return success;
  }

  get(key, fallback = null) {
    this.#assertActive();

    if (!isValidKey(key)) {
      return fallback;
    }

    const raw = this.#readRaw(key);

    if (raw === null) {
      return fallback;
    }

    const parsed = safeParse(raw);

    if (
      !parsed.success ||
      !isPlainObject(parsed.value) ||
      !Object.prototype.hasOwnProperty.call(
        parsed.value,
        "value"
      )
    ) {
      this.#removeRaw(key);
      return fallback;
    }

    const { value, expiresAt } = parsed.value;

    if (
      expiresAt !== null &&
      (
        typeof expiresAt !== "number" ||
        !Number.isFinite(expiresAt) ||
        Date.now() >= expiresAt
      )
    ) {
      this.#removeRaw(key);

      this.#notify({
        type: "expired",
        key,
        storageArea: this.#type,
      });

      return fallback;
    }

    return value;
  }

  has(key) {
    this.#assertActive();

    if (!isValidKey(key)) {
      return false;
    }

    const marker = Symbol("storage-marker");

    return this.get(key, marker) !== marker;
  }

  remove(key) {
    this.#assertActive();

    if (!isValidKey(key)) {
      return false;
    }

    const existed = this.has(key);
    const success = this.#removeRaw(key);

    if (success && existed) {
      this.#notify({
        type: "remove",
        key,
        storageArea: this.#type,
      });
    }

    return success;
  }

  clear() {
    this.#assertActive();

    if (!this.#available || !this.#storage) {
      return false;
    }

    try {
      const keys = [];

      for (
        let index = 0;
        index < this.#storage.length;
        index += 1
      ) {
        const key = this.#storage.key(index);

        if (
          typeof key === "string" &&
          key.startsWith(this.#prefix)
        ) {
          keys.push(
            key.slice(this.#prefix.length)
          );
        }
      }

      for (const key of keys) {
        this.#storage.removeItem(
          this.#getFullKey(key)
        );
      }

      this.#notify({
        type: "clear",
        keys,
        storageArea: this.#type,
      });

      return true;
    } catch {
      return false;
    }
  }

  keys() {
    this.#assertActive();

    if (!this.#available || !this.#storage) {
      return [];
    }

    const result = [];

    try {
      for (
        let index = 0;
        index < this.#storage.length;
        index += 1
      ) {
        const fullKey = this.#storage.key(index);

        if (
          typeof fullKey === "string" &&
          fullKey.startsWith(this.#prefix)
        ) {
          result.push(
            fullKey.slice(this.#prefix.length)
          );
        }
      }
    } catch {
      return [];
    }

    return result;
  }

  getAll() {
    this.#assertActive();

    const result = Object.create(null);

    for (const key of this.keys()) {
      result[key] = this.get(key);
    }

    return result;
  }

  setMany(entries, options = {}) {
    this.#assertActive();

    if (!isPlainObject(entries)) {
      return false;
    }

    if (!isPlainObject(options)) {
      return false;
    }

    const ttl = options.ttl === undefined
      ? this.#defaultTTL
      : options.ttl;

    if (!isValidTTL(ttl)) {
      return false;
    }

    const keys = Object.keys(entries);

    for (const key of keys) {
      if (!isValidKey(key)) {
        return false;
      }
    }

    const prepared = [];

    for (const key of keys) {
      const serialized = safeStringify({
        value: entries[key],
        expiresAt: ttl > 0
          ? Date.now() + ttl
          : null,
      });

      if (!serialized.success) {
        return false;
      }

      prepared.push({
        key,
        value: serialized.value,
      });
    }

    for (const item of prepared) {
      if (!this.#writeRaw(item.key, item.value)) {
        return false;
      }
    }

    this.#notify({
      type: "set-many",
      keys,
      storageArea: this.#type,
    });

    return true;
  }

  subscribe(listener) {
    this.#assertActive();

    if (typeof listener !== "function") {
      throw new TypeError(
        "Storage listener must be a function."
      );
    }

    this.#listeners.add(listener);

    return () => {
      this.#listeners.delete(listener);
    };
  }

  get available() {
    return this.#available;
  }

  get type() {
    return this.#type;
  }

  get prefix() {
    return this.#prefix;
  }

  get destroyed() {
    return this.#destroyed;
  }

  destroy() {
    if (this.#destroyed) {
      return;
    }

    if (
      typeof window !== "undefined" &&
      this.#boundStorageHandler
    ) {
      try {
        window.removeEventListener(
          "storage",
          this.#boundStorageHandler
        );
      } catch {
        // Ignore cleanup errors.
      }
    }

    this.#listeners.clear();
    this.#storage = null;
    this.#boundStorageHandler = null;
    this.#available = false;
    this.#destroyed = true;
  }
}

export const createStorageService = (options = {}) => (
  new StorageService(options)
);

export { STORAGE_TYPES };

export default createStorageService;
