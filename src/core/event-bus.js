
/*
 * Mehrdad Moshtaqi Website
 * Event Bus
 * Version: 1.1.0
 *
 * Provides centralized event communication between application modules.
 *
 * Features:
 * - Subscribe and unsubscribe to events.
 * - Multiple listeners per event.
 * - Safe listener removal during event dispatch.
 * - Synchronous listener error isolation.
 * - Automatic listener deactivation when events are cleared.
 * - Individual event cleanup.
 * - Global event cleanup.
 * - Subscriber count tracking.
 * - Registered event name tracking.
 */



const listeners = new Map();
const subscriptionCounter = { value: 0 };

function isValidEventName(eventName) {
  return typeof eventName === "string" && eventName.length > 0;
}

function isValidCallback(callback) {
  return typeof callback === "function";
}

function createSubscriptionId() {
  subscriptionCounter.value += 1;
  return `sub_${subscriptionCounter.value}`;
}

function getListenersForEvent(eventName) {
  if (!listeners.has(eventName)) {
    listeners.set(eventName, new Map());
  }
  return listeners.get(eventName);
}

function createSubscription(eventName, callback) {
  const id = createSubscriptionId();
  const entry = {
    id,
    eventName,
    callback,
    active: true,
  };
  return entry;
}

function safeInvoke(entry, payload) {
  try {
    entry.callback(payload);
  } catch (error) {
    if (typeof console !== "undefined" && console.error) {
      console.error(
        `[EventBus] Error in subscriber for "${entry.eventName}" (${entry.id}):`,
        error
      );
    }
  }
}

export function publish(eventName, payload) {
  if (!isValidEventName(eventName)) {
    if (typeof console !== "undefined" && console.warn) {
      console.warn("[EventBus] publish called with invalid event name:", eventName);
    }
    return;
  }

  if (!listeners.has(eventName)) {
    return;
  }

  const eventListeners = listeners.get(eventName);
  const snapshot = Array.from(eventListeners.values());

  for (const entry of snapshot) {
    if (entry.active) {
      safeInvoke(entry, payload);
    }
  }
}

export function subscribe(eventName, callback) {
  if (!isValidEventName(eventName)) {
    if (typeof console !== "undefined" && console.warn) {
      console.warn("[EventBus] subscribe called with invalid event name:", eventName);
    }
    return null;
  }

  if (!isValidCallback(callback)) {
    if (typeof console !== "undefined" && console.warn) {
      console.warn("[EventBus] subscribe called with invalid callback for:", eventName);
    }
    return null;
  }

  const eventListeners = getListenersForEvent(eventName);
  const entry = createSubscription(eventName, callback);
  eventListeners.set(entry.id, entry);

  return {
    id: entry.id,
    eventName: entry.eventName,
    unsubscribe: () => unsubscribe({ id: entry.id, eventName: entry.eventName }),
  };
}

export function unsubscribe(subscription) {
  if (!subscription || typeof subscription !== "object") {
    return false;
  }

  const { id, eventName } = subscription;

  if (!id || !eventName) {
    return false;
  }

  if (!listeners.has(eventName)) {
    return false;
  }

  const eventListeners = listeners.get(eventName);
  const entry = eventListeners.get(id);

  if (!entry) {
    return false;
  }

  entry.active = false;
  eventListeners.delete(id);

  if (eventListeners.size === 0) {
    listeners.delete(eventName);
  }

  return true;
}

export function clearEvent(eventName) {
  if (!isValidEventName(eventName)) {
    return false;
  }

  if (!listeners.has(eventName)) {
    return false;
  }

  const eventListeners = listeners.get(eventName);
  for (const entry of eventListeners.values()) {
    entry.active = false;
  }

  listeners.delete(eventName);
  return true;
}

export function clearAll() {
  for (const eventListeners of listeners.values()) {
    for (const entry of eventListeners.values()) {
      entry.active = false;
    }
  }
  listeners.clear();
}

export function getSubscriberCount(eventName) {
  if (!isValidEventName(eventName)) {
    return 0;
  }

  if (!listeners.has(eventName)) {
    return 0;
  }

  return listeners.get(eventName).size;
}

export function getRegisteredEventNames() {
  return Array.from(listeners.keys());
}
