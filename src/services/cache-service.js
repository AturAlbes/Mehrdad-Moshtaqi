/*
 * Mehrdad Moshtaqi Website
 * Cache Service
 * Version: 1.0.1
 *
 * Provides centralized in-memory caching.
 *
 * Features:
 * - Key-based cache storage.
 * - Time-to-live expiration.
 * - Maximum entry limit.
 * - Least Recently Used eviction.
 * - Tag-based invalidation.
 * - Async get-or-set operations.
 * - Concurrent request deduplication.
 * - Cache statistics.
 * - Lazy expiration cleanup.
 * - Lifecycle management.
 */

const DEFAULT_TTL = 5 * 60 * 1000;
const DEFAULT_MAX_ENTRIES = 200;

const isFiniteNumber = (value) => {
  return (
    typeof value === "number" &&
    Number.isFinite(value)
  );
};

const normalizeKey = (key) => {
  if (
    typeof key !== "string" ||
    !key.trim()
  ) {
    return null;
  }

  return key.trim();
};

const normalizeTags = (tags) => {
  if (tags === undefined || tags === null) {
    return [];
  }

  const values = Array.isArray(tags)
    ? tags
    : [tags];

  const normalized = [];

  for (const tag of values) {
    if (
      typeof tag === "string" &&
      tag.trim()
    ) {
      const value = tag.trim();

      if (!normalized.includes(value)) {
        normalized.push(value);
      }
    }
  }

  return normalized;
};

const createEntry = (
  value,
  expiresAt,
  tags,
  createdAt
) => {
  return {
    value,
    expiresAt,
    tags: new Set(tags),
    createdAt,
    accessedAt: createdAt,
    accessCount: 0,
  };
};

export class CacheService {
  #entries;
  #pending;
  #defaultTTL;
  #maxEntries;
  #clock;
  #destroyed;
  #statistics;

  constructor(options = {}) {
    if (
      options === null ||
      typeof options !== "object" ||
      Array.isArray(options)
    ) {
      throw new TypeError(
        "Cache options must be an object."
      );
    }

    const {
      defaultTTL = DEFAULT_TTL,
      maxEntries = DEFAULT_MAX_ENTRIES,
      clock = Date.now,
    } = options;

    if (
      !isFiniteNumber(defaultTTL) ||
      defaultTTL < 0
    ) {
      throw new TypeError(
        "defaultTTL must be a non-negative number."
      );
    }

    if (
      !Number.isInteger(maxEntries) ||
      maxEntries < 1
    ) {
      throw new TypeError(
        "maxEntries must be a positive integer."
      );
    }

    if (typeof clock !== "function") {
      throw new TypeError(
        "clock must be a function."
      );
    }

    this.#entries = new Map();
    this.#pending = new Map();

    this.#defaultTTL = defaultTTL;
    this.#maxEntries = maxEntries;
    this.#clock = clock;

    this.#destroyed = false;

    this.#statistics = {
      hits: 0,
      misses: 0,
      writes: 0,
      updates: 0,
      deletions: 0,
      expirations: 0,
      evictions: 0,
    };
  }

  get size() {
    this.#assertActive();
    this.#pruneExpired();

    return this.#entries.size;
  }

  get maxEntries() {
    return this.#maxEntries;
  }

  get defaultTTL() {
    return this.#defaultTTL;
  }

  get destroyed() {
    return this.#destroyed;
  }

  get statistics() {
    this.#assertActive();

    return Object.freeze({
      ...this.#statistics,
      size: this.#entries.size,
      pending: this.#pending.size,
      maxEntries: this.#maxEntries,
    });
  }

  #assertActive() {
    if (this.#destroyed) {
      throw new Error(
        "Cache service has been destroyed."
      );
    }
  }

  #now() {
    const value = this.#clock();

    if (!isFiniteNumber(value)) {
      throw new Error(
        "Cache clock returned an invalid timestamp."
      );
    }

    return value;
  }

  #isExpired(entry, now = this.#now()) {
    return (
      entry.expiresAt !== null &&
      now >= entry.expiresAt
    );
  }

  #removeEntry(key, reason = "delete") {
    const entry = this.#entries.get(key);

    if (!entry) {
      return false;
    }

    this.#entries.delete(key);

    if (reason === "expiration") {
      this.#statistics.expirations += 1;
    } else if (reason === "eviction") {
      this.#statistics.evictions += 1;
    } else {
      this.#statistics.deletions += 1;
    }

    return true;
  }

  #pruneExpired() {
    const now = this.#now();

    for (const [key, entry] of this.#entries) {
      if (this.#isExpired(entry, now)) {
        this.#removeEntry(
          key,
          "expiration"
        );
      }
    }
  }

  #touch(key, entry) {
    entry.accessedAt = this.#now();
    entry.accessCount += 1;

    // Moving an entry to the end of the Map
    // makes it the most recently used entry.
    this.#entries.delete(key);
    this.#entries.set(key, entry);
  }

  #evictIfNeeded() {
    while (
      this.#entries.size >= this.#maxEntries
    ) {
      const oldestKey =
        this.#entries.keys().next().value;

      if (oldestKey === undefined) {
        break;
      }

      this.#removeEntry(
        oldestKey,
        "eviction"
      );
    }
  }

  has(key) {
    this.#assertActive();

    const normalizedKey = normalizeKey(key);

    if (!normalizedKey) {
      return false;
    }

    const entry = this.#entries.get(
      normalizedKey
    );

    if (!entry) {
      return false;
    }

    if (this.#isExpired(entry)) {
      this.#removeEntry(
        normalizedKey,
        "expiration"
      );

      return false;
    }

    return true;
  }

  get(key, fallback = undefined) {
    this.#assertActive();

    const normalizedKey = normalizeKey(key);

    if (!normalizedKey) {
      this.#statistics.misses += 1;
      return fallback;
    }

    const entry = this.#entries.get(
      normalizedKey
    );

    if (!entry) {
      this.#statistics.misses += 1;
      return fallback;
    }

    if (this.#isExpired(entry)) {
      this.#removeEntry(
        normalizedKey,
        "expiration"
      );

      this.#statistics.misses += 1;

      return fallback;
    }

    this.#touch(
      normalizedKey,
      entry
    );

    this.#statistics.hits += 1;

    return entry.value;
  }

  set(key, value, options = {}) {
    this.#assertActive();

    const normalizedKey = normalizeKey(key);

    if (!normalizedKey) {
      throw new TypeError(
        "Cache key must be a non-empty string."
      );
    }

    if (
      options === null ||
      typeof options !== "object" ||
      Array.isArray(options)
    ) {
      throw new TypeError(
        "Cache entry options must be an object."
      );
    }

    const {
      ttl = this.#defaultTTL,
      tags = [],
    } = options;

    if (
      !isFiniteNumber(ttl) ||
      ttl < 0
    ) {
      throw new TypeError(
        "Cache TTL must be a non-negative number."
      );
    }

    const now = this.#now();

    const expiresAt = ttl === 0
      ? null
      : now + ttl;

    if (
      expiresAt !== null &&
      !isFiniteNumber(expiresAt)
    ) {
      throw new RangeError(
        "Cache expiration timestamp is invalid."
      );
    }

    const normalizedTags = normalizeTags(tags);

    this.#pruneExpired();

    const isUpdate = this.#entries.has(
      normalizedKey
    );

    if (isUpdate) {
      this.#entries.delete(normalizedKey);
      this.#statistics.updates += 1;
    } else {
      this.#evictIfNeeded();
      this.#statistics.writes += 1;
    }

    const entry = createEntry(
      value,
      expiresAt,
      normalizedTags,
      now
    );

    this.#entries.set(
      normalizedKey,
      entry
    );

    return value;
  }

  delete(key) {
    this.#assertActive();

    const normalizedKey = normalizeKey(key);

    if (!normalizedKey) {
      return false;
    }

    return this.#removeEntry(
      normalizedKey,
      "delete"
    );
  }

  clear() {
    this.#assertActive();

    const deletedCount = this.#entries.size;

    this.#entries.clear();

    this.#statistics.deletions += deletedCount;

    return deletedCount;
  }

  keys() {
    this.#assertActive();
    this.#pruneExpired();

    return Array.from(this.#entries.keys());
  }

  values() {
    this.#assertActive();
    this.#pruneExpired();

    return Array.from(
      this.#entries.values(),
      (entry) => entry.value
    );
  }

  entries() {
    this.#assertActive();
    this.#pruneExpired();

    return Array.from(
      this.#entries.entries(),
      ([key, entry]) => [
        key,
        entry.value,
      ]
    );
  }

  getEntryInfo(key) {
    this.#assertActive();

    const normalizedKey = normalizeKey(key);

    if (!normalizedKey) {
      return null;
    }

    const entry = this.#entries.get(
      normalizedKey
    );

    if (!entry) {
      return null;
    }

    if (this.#isExpired(entry)) {
      this.#removeEntry(
        normalizedKey,
        "expiration"
      );

      return null;
    }

    const now = this.#now();

    return Object.freeze({
      key: normalizedKey,
      createdAt: entry.createdAt,
      accessedAt: entry.accessedAt,
      accessCount: entry.accessCount,
      expiresAt: entry.expiresAt,
      remainingTTL:
        entry.expiresAt === null
          ? null
          : Math.max(
              0,
              entry.expiresAt - now
            ),
      tags: Object.freeze(
        Array.from(entry.tags)
      ),
    });
  }

  invalidateTag(tag) {
    this.#assertActive();

    if (
      typeof tag !== "string" ||
      !tag.trim()
    ) {
      return 0;
    }

    const normalizedTag = tag.trim();

    let deletedCount = 0;

    for (const [key, entry] of this.#entries) {
      if (entry.tags.has(normalizedTag)) {
        if (
          this.#removeEntry(
            key,
            "delete"
          )
        ) {
          deletedCount += 1;
        }
      }
    }

    return deletedCount;
  }

  invalidateTags(tags, options = {}) {
    this.#assertActive();

    if (
      options === null ||
      typeof options !== "object" ||
      Array.isArray(options)
    ) {
      throw new TypeError(
        "invalidateTags options must be an object."
      );
    }

    const normalizedTags = normalizeTags(tags);

    if (normalizedTags.length === 0) {
      return 0;
    }

    const {
      match = "any",
    } = options;

    if (
      match !== "any" &&
      match !== "all"
    ) {
      throw new TypeError(
        'Tag match must be "any" or "all".'
      );
    }

    let deletedCount = 0;

    for (const [key, entry] of this.#entries) {
      const matches = match === "all"
        ? normalizedTags.every(
            (tag) => entry.tags.has(tag)
          )
        : normalizedTags.some(
            (tag) => entry.tags.has(tag)
          );

      if (matches) {
        if (
          this.#removeEntry(
            key,
            "delete"
          )
        ) {
          deletedCount += 1;
        }
      }
    }

    return deletedCount;
  }

  async getOrSet(
    key,
    factory,
    options = {}
  ) {
    this.#assertActive();

    const normalizedKey = normalizeKey(key);

    if (!normalizedKey) {
      throw new TypeError(
        "Cache key must be a non-empty string."
      );
    }

    if (typeof factory !== "function") {
      throw new TypeError(
        "Cache factory must be a function."
      );
    }

    if (this.has(normalizedKey)) {
      return this.get(normalizedKey);
    }

    if (this.#pending.has(normalizedKey)) {
      return this.#pending.get(normalizedKey);
    }

    const pendingPromise = Promise.resolve()
      .then(() => factory())
      .then((value) => {
        if (!this.#destroyed) {
          this.set(
            normalizedKey,
            value,
            options
          );
        }

        return value;
      })
      .finally(() => {
        if (
          this.#pending.get(normalizedKey) ===
          pendingPromise
        ) {
          this.#pending.delete(normalizedKey);
        }
      });

    this.#pending.set(
      normalizedKey,
      pendingPromise
    );

    return pendingPromise;
  }

  prune() {
    this.#assertActive();

    const before = this.#entries.size;

    this.#pruneExpired();

    return before - this.#entries.size;
  }

  resetStatistics() {
    this.#assertActive();

    for (const key of Object.keys(this.#statistics)) {
      this.#statistics[key] = 0;
    }

    return this.statistics;
  }

  destroy() {
    if (this.#destroyed) {
      return;
    }

    this.#entries.clear();
    this.#pending.clear();

    this.#destroyed = true;
  }
}

export const createCacheService = (options = {}) => {
  return new CacheService(options);
};

export default createCacheService;
