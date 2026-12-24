/*
 * Mehrdad Moshtaqi Website
 * Cache Service
 * Version: 1.0.0
 *
 * Provides in-memory cache management with TTL support, statistics tracking,
 * and a get-or-fetch pattern for data fetching.
 *
 * Features:
 * - In-memory cache storage (fast, page-scoped).
 * - Optional TTL per entry (no expiration if omitted).
 * - Get-or-fetch pattern to avoid duplicate requests.
 * - Automatic expired entry cleanup on read.
 * - Manual expired entry cleanup.
 * - Cache statistics (size, hits, misses, hit rate).
 * - Key existence check, key listing, and size inspection.
 * - Safe handling of invalid keys and fetch failures.
 * - Error reporting to Error Handler for non-fatal failures.
 */

import { reportError } from "../core/error-handler.js";

const ERROR_SOURCE = "cache-service";

const cache = new Map();
const stats = {
  hits: 0,
  misses: 0,
};

function isValidKey(key) {
  return typeof key === "string" && key.length > 0;
}

function isValidTtl(ttl) {
  return ttl === undefined || ttl === null || (typeof ttl === "number" && Number.isFinite(ttl) && ttl > 0);
}

function reportCacheError(message, code, details) {
  reportError({
    level: "system",
    source: ERROR_SOURCE,
    message,
    code,
    details,
  });
}

function buildEntry(value, ttlSeconds) {
  const entry = {
    value,
    storedAt: Date.now(),
  };
  if (typeof ttlSeconds === "number" && ttlSeconds > 0) {
    entry.expiresAt = Date.now() + ttlSeconds * 1000;
  }
  return entry;
}

function isExpired(entry) {
  if (!entry || typeof entry !== "object") {
    return false;
  }
  if (typeof entry.expiresAt !== "number") {
    return false;
  }
  return Date.now() > entry.expiresAt;
}

export function get(key) {
  if (!isValidKey(key)) {
    return null;
  }

  if (!cache.has(key)) {
    stats.misses += 1;
    return null;
  }

  const entry = cache.get(key);

  if (isExpired(entry)) {
    cache.delete(key);
    stats.misses += 1;
    return null;
  }

  stats.hits += 1;
  return entry.value;
}

export function set(key, value, ttlSeconds) {
  if (!isValidKey(key)) {
    return false;
  }

  if (!isValidTtl(ttlSeconds)) {
    reportCacheError(
      `Invalid TTL for key "${key}"`,
      "CACHE_TTL_INVALID",
      { key, ttlSeconds }
    );
    return false;
  }

  const entry = buildEntry(value, ttlSeconds);
  cache.set(key, entry);
  return true;
}

export function remove(key) {
  if (!isValidKey(key)) {
    return false;
  }
  return cache.delete(key);
}

export function clear() {
  cache.clear();
}

export function has(key) {
  if (!isValidKey(key)) {
    return false;
  }
  if (!cache.has(key)) {
    return false;
  }
  const entry = cache.get(key);
  if (isExpired(entry)) {
    cache.delete(key);
    return false;
  }
  return true;
}

export function keys() {
  return Array.from(cache.keys());
}

export function size() {
  return cache.size;
}

export async function getOrFetch(key, fetchFn, ttlSeconds) {
  if (!isValidKey(key)) {
    reportCacheError(
      `Invalid key "${key}" in getOrFetch`,
      "CACHE_INVALID_KEY",
      { key }
    );
    return null;
  }

  if (typeof fetchFn !== "function") {
    reportCacheError(
      `Invalid fetch function for key "${key}"`,
      "CACHE_INVALID_FETCH",
      { key }
    );
    return null;
  }

  const cached = get(key);
  if (cached !== null) {
    return cached;
  }

  try {
    const freshValue = await fetchFn();
    set(key, freshValue, ttlSeconds);
    return freshValue;
  } catch (error) {
    reportError({
      level: "network",
      source: ERROR_SOURCE,
      message: `Failed to fetch data for cache key "${key}"`,
      code: "CACHE_FETCH_FAILED",
      details: { key },
      error,
    });
    return null;
  }
}

export function cleanupExpired() {
  let removed = 0;
  for (const [key, entry] of cache.entries()) {
    if (isExpired(entry)) {
      cache.delete(key);
      removed += 1;
    }
  }
  return removed;
}

export function getStats() {
  const total = stats.hits + stats.misses;
  const hitRate = total === 0 ? 0 : Math.round((stats.hits / total) * 100);
  return {
    size: cache.size,
    hits: stats.hits,
    misses: stats.misses,
    hitRate: `${hitRate}%`,
  };
}

export function resetStats() {
  stats.hits = 0;
  stats.misses = 0;
}
