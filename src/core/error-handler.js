/*
 * Mehrdad Moshtaqi Website
 * Error Handler
 * Version: 1.0.0
 *
 * Provides centralized error reporting, classification, and safe handling.
 *
 * Features:
 * - Structured error reporting with level classification.
 * - Four error levels: critical, system, user, network.
 * - Sensitive data redaction before logging.
 * - Bounded error history (no memory leaks).
 * - Event Bus integration for error propagation.
 * - Listener error isolation.
 * - Safe fallback when console is unavailable.
 * - Centralized error classification helpers.
 * - Error history inspection and clearing.
 */

import { publish } from "./event-bus.js";

const ERROR_REPORTED_EVENT = "core:error:reported";
const HISTORY_LIMIT = 50;

const VALID_LEVELS = ["critical", "system", "user", "network"];

const SENSITIVE_KEYS = [
  "token",
  "password",
  "secret",
  "apikey",
  "api_key",
  "authorization",
  "cookie",
  "session",
];

let errorHistory = [];
const listeners = new Map();
let listenerCounter = { value: 0 };

function isValidLevel(level) {
  return typeof level === "string" && VALID_LEVELS.includes(level);
}

function isValidSource(source) {
  return typeof source === "string" && source.length > 0;
}

function isSensitiveKey(key) {
  if (typeof key !== "string") {
    return false;
  }
  const lowered = key.toLowerCase();
  return SENSITIVE_KEYS.some((sensitive) => lowered.includes(sensitive));
}

function redactValue(value, depth) {
  if (depth > 5) {
    return "[REDACTED_DEPTH]";
  }

  if (value === null || value === undefined) {
    return value;
  }

  if (typeof value !== "object") {
    return value;
  }

  if (value instanceof Error) {
    return {
      name: value.name,
      message: value.message,
      stack: value.stack,
    };
  }

  if (Array.isArray(value)) {
    return value.map((item) => redactValue(item, depth + 1));
  }

  const result = {};
  for (const key of Object.keys(value)) {
    if (isSensitiveKey(key)) {
      result[key] = "[REDACTED]";
    } else {
      result[key] = redactValue(value[key], depth + 1);
    }
  }
  return result;
}

function buildErrorRecord(payload) {
  return {
    level: payload.level,
    source: payload.source,
    message: payload.message,
    code: payload.code || null,
    details: payload.details ? redactValue(payload.details, 0) : null,
    error: payload.error ? redactValue(payload.error, 0) : null,
    timestamp: Date.now(),
  };
}

function logToConsole(record) {
  if (typeof console === "undefined") {
    return;
  }

  const prefix = `[${record.level.toUpperCase()}][${record.source}]`;

  if (record.level === "critical" && console.error) {
    console.error(prefix, record.message, record);
  } else if (record.level === "system" && console.error) {
    console.error(prefix, record.message, record);
  } else if (record.level === "network" && console.warn) {
    console.warn(prefix, record.message, record);
  } else if (record.level === "user" && console.info) {
    console.info(prefix, record.message, record);
  }
}

function notifyListeners(record) {
  const snapshot = Array.from(listeners.values());
  for (const entry of snapshot) {
    if (!entry.active) {
      continue;
    }
    try {
      entry.callback(record);
    } catch (listenerError) {
      if (typeof console !== "undefined" && console.error) {
        console.error(
          `[ErrorHandler] Error in error listener (${entry.id}):`,
          listenerError
        );
      }
    }
  }
}

function appendToHistory(record) {
  errorHistory.push(record);
  if (errorHistory.length > HISTORY_LIMIT) {
    errorHistory = errorHistory.slice(-HISTORY_LIMIT);
  }
}

export function reportError(payload) {
  if (!payload || typeof payload !== "object") {
    if (typeof console !== "undefined" && console.error) {
      console.error("[ErrorHandler] reportError called with invalid payload.");
    }
    return null;
  }

  if (!isValidLevel(payload.level)) {
    if (typeof console !== "undefined" && console.error) {
      console.error(
        `[ErrorHandler] Invalid error level: "${payload.level}".`,
        "Valid levels:",
        VALID_LEVELS
      );
    }
    return null;
  }

  if (!isValidSource(payload.source)) {
    if (typeof console !== "undefined" && console.error) {
      console.error("[ErrorHandler] Invalid error source.");
    }
    return null;
  }

  if (typeof payload.message !== "string" || payload.message.length === 0) {
    if (typeof console !== "undefined" && console.error) {
      console.error("[ErrorHandler] Invalid error message.");
    }
    return null;
  }

  const record = buildErrorRecord(payload);

  logToConsole(record);
  appendToHistory(record);
  notifyListeners(record);

  publish(ERROR_REPORTED_EVENT, record);

  return record;
}

export function subscribe(callback) {
  if (typeof callback !== "function") {
    if (typeof console !== "undefined" && console.warn) {
      console.warn("[ErrorHandler] subscribe called with invalid callback.");
    }
    return null;
  }

  listenerCounter.value += 1;
  const id = `err_listener_${listenerCounter.value}`;
  const entry = {
    id,
    callback,
    active: true,
  };

  listeners.set(id, entry);

  return {
    id: entry.id,
    unsubscribe: () => unsubscribe({ id: entry.id }),
  };
}

export function unsubscribe(subscription) {
  if (!subscription || typeof subscription !== "object") {
    return false;
  }

  const { id } = subscription;

  if (!id) {
    return false;
  }

  const entry = listeners.get(id);

  if (!entry) {
    return false;
  }

  entry.active = false;
  listeners.delete(id);
  return true;
}

export function getRecentErrors() {
  return errorHistory.slice();
}

export function clearHistory() {
  errorHistory = [];
}

export function getListenerCount() {
  return listeners.size;
}

export function getValidLevels() {
  return VALID_LEVELS.slice();
}
