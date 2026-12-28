/*
 * Mehrdad Moshtaqi Website
 * Video State
 * Version: 1.0.0
 *
 * Manages the playback state of the video engine. Single source of truth
 * for all playback properties. Provides subscription for state changes
 * and integrates with Event Bus.
 *
 * Features:
 * - Centralized video playback state storage.
 * - Full state shape matching architecture specification.
 * - Subscription system with unsubscribe support.
 * - Event Bus integration with video:state:change event.
 * - Partial updates via update().
 * - Full reset support.
 * - Safe listener error isolation.
 * - No persistent storage (in-memory only).
 */

import { publish } from "../../core/event-bus.js";
import { now } from "../../utilities/date-utils.js";

const STATE_CHANGE_EVENT = "video:state:change";

function buildInitialState() {
  return {
    isPlaying: false,
    isMuted: true,
    currentTime: 0,
    duration: 0,
    activeSource: null,
    isLoading: false,
    error: null,
    quality: null,
    volume: 1,
    playbackRate: 1,
    loop: false,
    timestamp: 0,
  };
}

let state = buildInitialState();
const listeners = new Map();
let listenerCounter = { value: 0 };

function notifyListeners(newState) {
  const snapshot = Array.from(listeners.values());
  for (const listener of snapshot) {
    if (!listener.active) {
      continue;
    }
    try {
      listener.callback(newState);
    } catch (error) {
      if (typeof console !== "undefined" && console.error) {
        console.error(
          `[VideoState] Error in listener (${listener.id}):`,
          error
        );
      }
    }
  }
}

function publishChange(newState) {
  publish(STATE_CHANGE_EVENT, newState);
}

export function init(source) {
  state = buildInitialState();

  if (source && typeof source === "object") {
    state.activeSource = source;
  }

  state.timestamp = Math.floor(now().getTime() / 1000);

  notifyListeners({ ...state });
  publishChange({ ...state });
}

export function update(changes) {
  if (!changes || typeof changes !== "object") {
    return getState();
  }

  const allowedKeys = Object.keys(buildInitialState());
  let changed = false;

  for (const key of Object.keys(changes)) {
    if (!allowedKeys.includes(key)) {
      continue;
    }
    if (state[key] !== changes[key]) {
      state[key] = changes[key];
      changed = true;
    }
  }

  if (changed) {
    state.timestamp = Math.floor(now().getTime() / 1000);
    notifyListeners({ ...state });
    publishChange({ ...state });
  }

  return getState();
}

export function getState() {
  return { ...state };
}

export function subscribe(callback) {
  if (typeof callback !== "function") {
    return null;
  }

  listenerCounter.value += 1;
  const id = `video_state_listener_${listenerCounter.value}`;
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

export function reset() {
  state = buildInitialState();
  state.timestamp = Math.floor(now().getTime() / 1000);
  notifyListeners({ ...state });
  publishChange({ ...state });
}

export function destroy() {
  for (const entry of listeners.values()) {
    entry.active = false;
  }
  listeners.clear();
  state = buildInitialState();
}

export function getListenerCount() {
  return listeners.size;
}
