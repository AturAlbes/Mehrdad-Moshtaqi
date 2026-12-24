/*
 * Mehrdad Moshtaqi Website
 * Storage Service
 * Version: 1.0.0
 *
 * Provides controlled access to browser localStorage with key prefixing,
 * JSON serialization, TTL support, and safe error handling.
 *
 * Features:
 * - Key prefixing to isolate site storage from other applications.
 * - Automatic JSON serialization and deserialization.
 * - Optional TTL (time-to-live) per entry.
 * - Expired entries are treated as missing and cleaned up on read.
 * - Safe handling of unavailable localStorage (e.g., private mode).
 * - Safe handling of quota errors.
 * - Safe handling of invalid JSON.
 * - Site-only clear operation (does not touch other keys).
 * - Key existence check, key listing, and size inspection.
 * - Error reporting to Error Handler for non-fatal failures.
 */

import { reportError } from "../core/error-handler.js";

const KEY_PREFIX = "mm_";
const ERROR_SOURCE = "storage-service";

function isStorageAvailable() {
  try {
    if (typeof window === "undefined" || !window.localStorage) {
      return false;
    }
    const testKey = `${KEY_PREFIX}__test__`;
    window.localStorage.setItem(testKey, "1");
    window.localStorage.removeItem(testKey);
    return true;
  } catch (error) {
    return false;
  }
}

function prefixed(key) {
  return `${KEY_PREFIX}${key}`;
}

function isValidKey(key) {
  return typeof key === "string" && key.length > 0;
}

function reportStorageError(level, message, code, details) {
  reportError({
    level,
    source: ERROR_SOURCE,
    message,
    code,
    details,
  });
}

function buildEnvelope(value, ttlSeconds) {
  const envelope = {
    value,
    storedAt: Date.now(),
  };
  if (typeof ttlSeconds === "number" && ttlSeconds > 0) {
    envelope.expiresAt = Date.now() + ttlSeconds * 1000;
  }
  return envelope;
}

function isExpired(envelope) {
  if (!envelope || typeof envelope !== "object") {
    return false;
  }
  if (typeof envelope.expiresAt !== "number") {
    return false;
  }
  return Date.now() > envelope.expiresAt;
}

function parseEnvelope(rawString) {
  if (typeof rawString !== "string") {
    return null;
  }
  try {
    const parsed = JSON.parse(rawString);
    if (parsed && typeof parsed === "object" && "value" in parsed) {
      return parsed;
    }
    return null;
  } catch (error) {
    return null;
  }
}

export function get(key) {
  if (!isValidKey(key)) {
    return null;
  }

  if (!isStorageAvailable()) {
    return null;
  }

  try {
    const raw = window.localStorage.getItem(prefixed(key));
    if (raw === null) {
      return null;
    }

    const envelope = parseEnvelope(raw);
    if (!envelope) {
      reportStorageError(
        "system",
        `Invalid stored data for key "${key}"`,
        "STORAGE_INVALID_JSON",
        { key }
      );
      return null;
    }

    if (isExpired(envelope)) {
      window.localStorage.removeItem(prefixed(key));
      return null;
    }

    return envelope.value;
  } catch (error) {
    reportStorageError(
      "system",
      `Failed to read storage key "${key}"`,
      "STORAGE_READ_FAILED",
      { key },
      error
    );
    return null;
  }
}

export function set(key, value, ttlSeconds) {
  if (!isValidKey(key)) {
    return false;
  }

  if (!isStorageAvailable()) {
    reportStorageError(
      "system",
      "localStorage is not available",
      "STORAGE_UNAVAILABLE"
    );
    return false;
  }

  try {
    const envelope = buildEnvelope(value, ttlSeconds);
    const serialized = JSON.stringify(envelope);
    window.localStorage.setItem(prefixed(key), serialized);
    return true;
  } catch (error) {
    if (error && error.name === "QuotaExceededError") {
      reportStorageError(
        "system",
        `Storage quota exceeded while writing key "${key}"`,
        "STORAGE_QUOTA_EXCEEDED",
        { key }
      );
    } else {
      reportStorageError(
        "system",
        `Failed to write storage key "${key}"`,
        "STORAGE_WRITE_FAILED",
        { key }
      );
    }
    return false;
  }
}

export function remove(key) {
  if (!isValidKey(key)) {
    return false;
  }

  if (!isStorageAvailable()) {
    return false;
  }

  try {
    window.localStorage.removeItem(prefixed(key));
    return true;
  } catch (error) {
    reportStorageError(
      "system",
      `Failed to remove storage key "${key}"`,
      "STORAGE_REMOVE_FAILED",
      { key }
    );
    return false;
  }
}

export function clear() {
  if (!isStorageAvailable()) {
    return false;
  }

  try {
    const keysToRemove = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const rawKey = window.localStorage.key(i);
      if (rawKey && rawKey.startsWith(KEY_PREFIX)) {
        keysToRemove.push(rawKey);
      }
    }
    for (const rawKey of keysToRemove) {
      window.localStorage.removeItem(rawKey);
    }
    return true;
  } catch (error) {
    reportStorageError(
      "system",
      "Failed to clear storage",
      "STORAGE_CLEAR_FAILED"
    );
    return false;
  }
}

export function has(key) {
  if (!isValidKey(key)) {
    return false;
  }

  if (!isStorageAvailable()) {
    return false;
  }

  try {
    return window.localStorage.getItem(prefixed(key)) !== null;
  } catch (error) {
    return false;
  }
}

export function keys() {
  if (!isStorageAvailable()) {
    return [];
  }

  try {
    const result = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const rawKey = window.localStorage.key(i);
      if (rawKey && rawKey.startsWith(KEY_PREFIX)) {
        result.push(rawKey.slice(KEY_PREFIX.length));
      }
    }
    return result;
  } catch (error) {
    return [];
  }
}

export function size() {
  return keys().length;
}

export function isAvailable() {
  return isStorageAvailable();
}
