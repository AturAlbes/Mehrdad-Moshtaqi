/*
 * Mehrdad Moshtaqi Website
 * State Manager
 * Version: 1.0.0
 *
 * Provides centralized, ownership-aware state management for the application.
 *
 * Features:
 * - Centralized application state storage.
 * - Domain-based state structure (environment, language, navigation, media, user).
 * - Ownership enforcement for writable state domains.
 * - Path-based state access (dot notation).
 * - Change subscription with path filtering.
 * - Read-only snapshots of state.
 * - Integration with Event Bus for change notifications.
 * - Safe state cloning to prevent external mutation.
 * - Reset support for restoring initial state.
 * - Validation of state paths and owners.
 */

import { publish } from "./event-bus.js";

const STATE_CHANGE_EVENT = "core:state:change";

const STATE_OWNERS = {
  "environment.season": "environment-engine",
  "environment.theme": "environment-engine",
  "environment.lastUpdate": "environment-engine",
  "language.current": "language-service",
  "language.direction": "language-service",
  "navigation.currentPage": "navigation",
  "navigation.previousPage": "navigation",
  "media.activeSlot": "media-engine",
  "media.lastUpdate": "media-engine",
  "user.preferences": "user-preferences",
};

const INITIAL_STATE = {
  environment: {
    season: null,
    theme: null,
    lastUpdate: 0,
  },
  language: {
    current: "fa",
    direction: "rtl",
  },
  navigation: {
    currentPage: "home",
    previousPage: null,
  },
  media: {
    activeSlot: null,
    lastUpdate: 0,
  },
  user: {
    preferences: {},
  },
};

let state = deepClone(INITIAL_STATE);
const watchers = new Map();
let watcherCounter = { value: 0 };

function deepClone(value) {
  if (value === null || typeof value !== "object") {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map(deepClone);
  }
  const result = {};
  for (const key of Object.keys(value)) {
    result[key] = deepClone(value[key]);
  }
  return result;
}

function isValidPath(path) {
  return typeof path === "string" && path.length > 0;
}

function pathToParts(path) {
  return path.split(".").filter((part) => part.length > 0);
}

function getValueAtPath(source, parts) {
  let current = source;
  for (const part of parts) {
    if (current === null || typeof current !== "object" || !(part in current)) {
      return undefined;
    }
    current = current[part];
  }
  return current;
}

function setValueAtPath(target, parts, value) {
  let current = target;
  for (let i = 0; i < parts.length - 1; i += 1) {
    const part = parts[i];
    if (current[part] === null || typeof current[part] !== "object") {
      current[part] = {};
    }
    current = current[part];
  }
  current[parts[parts.length - 1]] = value;
}

function getOwnerForPath(path) {
  return STATE_OWNERS[path] || null;
}

function isOwnerAuthorized(path, owner) {
  const requiredOwner = getOwnerForPath(path);
  if (!requiredOwner) {
    return false;
  }
  return requiredOwner === owner;
}

function notifyWatchers(path, newValue, previousValue) {
  const snapshot = Array.from(watchers.values());
  for (const watcher of snapshot) {
    if (!watcher.active) {
      continue;
    }
    const matches =
      watcher.path === path ||
      path.startsWith(`${watcher.path}.`) ||
      watcher.path.startsWith(`${path}.`);
    if (!matches) {
      continue;
    }
    try {
      watcher.callback({
        path,
        value: deepClone(newValue),
        previousValue: deepClone(previousValue),
      });
    } catch (error) {
      if (typeof console !== "undefined" && console.error) {
        console.error(
          `[StateManager] Error in watcher for "${watcher.path}" (${watcher.id}):`,
          error
        );
      }
    }
  }
}

export function getState(path) {
  if (!isValidPath(path)) {
    return undefined;
  }
  const parts = pathToParts(path);
  return deepClone(getValueAtPath(state, parts));
}

export function getSnapshot() {
  return deepClone(state);
}

export function setState(path, value, owner) {
  if (!isValidPath(path)) {
    if (typeof console !== "undefined" && console.warn) {
      console.warn("[StateManager] setState called with invalid path:", path);
    }
    return false;
  }

  if (!isOwnerAuthorized(path, owner)) {
    if (typeof console !== "undefined" && console.warn) {
      console.warn(
        `[StateManager] Unauthorized write attempt to "${path}" by owner "${owner}".`
      );
    }
    return false;
  }

  const parts = pathToParts(path);
  const previousValue = deepClone(getValueAtPath(state, parts));
  setValueAtPath(state, parts, deepClone(value));

  notifyWatchers(path, value, previousValue);

  publish(STATE_CHANGE_EVENT, {
    path,
    value: deepClone(value),
    previousValue,
    owner,
    timestamp: Date.now(),
  });

  return true;
}

export function subscribe(path, callback) {
  if (!isValidPath(path)) {
    if (typeof console !== "undefined" && console.warn) {
      console.warn("[StateManager] subscribe called with invalid path:", path);
    }
    return null;
  }

  if (typeof callback !== "function") {
    if (typeof console !== "undefined" && console.warn) {
      console.warn("[StateManager] subscribe called with invalid callback.");
    }
    return null;
  }

  watcherCounter.value += 1;
  const id = `watch_${watcherCounter.value}`;
  const entry = {
    id,
    path,
    callback,
    active: true,
  };

  watchers.set(id, entry);

  return {
    id: entry.id,
    path: entry.path,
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

  const entry = watchers.get(id);

  if (!entry) {
    return false;
  }

  entry.active = false;
  watchers.delete(id);
  return true;
}

export function reset() {
  const previousState = deepClone(state);
  state = deepClone(INITIAL_STATE);

  for (const key of Object.keys(INITIAL_STATE)) {
    publish(STATE_CHANGE_EVENT, {
      path: key,
      value: deepClone(state[key]),
      previousValue: deepClone(previousState[key]),
      owner: "state-manager",
      timestamp: Date.now(),
    });
  }
}

export function getDomainOwners() {
  return { ...STATE_OWNERS };
}

export function getWatcherCount() {
  return watchers.size;
}
