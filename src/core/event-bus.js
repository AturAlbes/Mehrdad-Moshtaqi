/*
 * Mehrdad Moshtaqi Website
 * Event Bus
 * Version: 1.1.0
 *
 * Provides centralized event communication between application modules.
 *
 * Features:
 * - Subscribe and unsubscribe to events.
 * - One-time event listeners.
 * - Multiple listeners per event.
 * - Safe listener removal during event dispatch.
 * - Synchronous and asynchronous listener error isolation.
 * - Optional error reporting callback.
 * - Lifecycle cleanup.
 */

const DEFAULT_CONFIG = {
  strict: false,
  onError: null,
};

/**
 * @typedef {Object} Subscription
 * @property {string} event - Event name.
 * @property {Function} handler - Registered callback.
 * @property {boolean} once - Whether the subscription is one-shot.
 * @property {boolean} active - Whether the subscription is still active.
 * @property {Function} unsubscribe - Removes this subscription.
 */

/**
 * @typedef {Object} EventBusConfig
 * @property {boolean} [strict=false] - Throw on invalid event names.
 * @property {Function|null} [onError=null] - Error reporting callback.
 */

/**
 * Centralized event bus for application-wide event communication.
 *
 * The bus isolates listener errors, supports one-shot subscriptions,
 * and allows safe removal of listeners while an event is being dispatched.
 */
class EventBus {
  /**
   * @param {EventBusConfig} [config] - Optional configuration.
   */
  constructor(config = {}) {
    this._config = { ...DEFAULT_CONFIG, ...config };
    this._listeners = new Map();
    this._subscriptions = new Set();
    this._dispatchStack = [];
  }

  /**
   * Register a listener for an event.
   *
   * @param {string} event - Event name.
   * @param {Function} handler - Listener callback.
   * @param {Object} [options] - Subscription options.
   * @param {boolean} [options.once=false] - Remove after first dispatch.
   * @returns {Subscription} Subscription handle.
   */
  subscribe(event, handler, options = {}) {
    this._assertValidEvent(event);
    this._assertValidHandler(handler);

    const once = Boolean(options.once);
    const subscription = {
      event,
      handler,
      once,
      active: true,
      unsubscribe: () => this.unsubscribe(subscription),
    };

    if (!this._listeners.has(event)) {
      this._listeners.set(event, new Set());
    }
    this._listeners.get(event).add(subscription);
    this._subscriptions.add(subscription);

    return subscription;
  }

  /**
   * Register a one-shot listener for an event.
   *
   * @param {string} event - Event name.
   * @param {Function} handler - Listener callback.
   * @returns {Subscription} Subscription handle.
   */
  subscribeOnce(event, handler) {
    return this.subscribe(event, handler, { once: true });
  }

  /**
   * Remove a listener from an event.
   *
   * @param {string} event - Event name.
   * @param {Function} handler - The callback originally registered.
   * @returns {boolean} True if a listener was removed.
   */
  unsubscribe(event, handler) {
    const set = this._listeners.get(event);
    if (!set) return false;

    for (const subscription of set) {
      if (subscription.handler === handler) {
        this._removeSubscription(subscription);
        return true;
      }
    }
    return false;
  }

  /**
   * Remove a subscription using its handle.
   *
   * @param {Subscription} subscription - Subscription to remove.
   * @returns {boolean} True if removed.
   */
  removeSubscription(subscription) {
    if (!subscription || !this._subscriptions.has(subscription)) return false;
    this._removeSubscription(subscription);
    return true;
  }

  /**
   * Emit an event to all registered listeners.
   *
   * @param {string} event - Event name.
   * @param {*} [payload] - Payload passed to listeners.
   * @returns {number} Number of listeners that were invoked.
   */
  publish(event, payload) {
    this._assertValidEvent(event);

    const set = this._listeners.get(event);
    if (!set || set.size === 0) return 0;

    const snapshot = Array.from(set);
    this._dispatchStack.push(event);

    let invoked = 0;
    for (const subscription of snapshot) {
      if (!subscription.active) continue;

      if (subscription.once) {
        this._removeSubscription(subscription);
      }

      invoked++;
      this._invoke(subscription, payload);
    }

    this._dispatchStack.pop();
    return invoked;
  }

  /**
   * Asynchronously emit an event to all registered listeners.
   *
   * @param {string} event - Event name.
   * @param {*} [payload] - Payload passed to listeners.
   * @returns {Promise<number>} Number of listeners invoked.
   */
  async publishAsync(event, payload) {
    this._assertValidEvent(event);

    const set = this._listeners.get(event);
    if (!set || set.size === 0) return 0;

    const snapshot = Array.from(set);
    this._dispatchStack.push(event);

    let invoked = 0;
    for (const subscription of snapshot) {
      if (!subscription.active) continue;

      if (subscription.once) {
        this._removeSubscription(subscription);
      }

      invoked++;
      await this._invokeAsync(subscription, payload);
    }

    this._dispatchStack.pop();
    return invoked;
  }

  /**
   * Check whether an event has any active listeners.
   *
   * @param {string} event - Event name.
   * @returns {boolean} True if at least one listener is registered.
   */
  hasListeners(event) {
    const set = this._listeners.get(event);
    return Boolean(set && set.size > 0);
  }

  /**
   * Return the number of active listeners for an event.
   *
   * @param {string} event - Event name.
   * @returns {number} Listener count.
   */
  listenerCount(event) {
    const set = this._listeners.get(event);
    return set ? set.size : 0;
  }

  /**
   * Return the list of event names with at least one listener.
   *
   * @returns {string[]} Event names.
   */
  eventNames() {
    return Array.from(this._listeners.keys());
  }

  /**
   * Remove all listeners for a specific event.
   *
   * @param {string} event - Event name.
   * @returns {number} Number of removed listeners.
   */
  removeAllListeners(event) {
    const set = this._listeners.get(event);
    if (!set) return 0;

    const removed = set.size;
    for (const subscription of Array.from(set)) {
      this._removeSubscription(subscription);
    }
    return removed;
  }

  /**
   * Remove all listeners for all events.
   *
   * @returns {number} Number of removed listeners.
   */
  clear() {
    const removed = this._subscriptions.size;
    for (const subscription of Array.from(this._subscriptions)) {
      this._removeSubscription(subscription);
    }
    return removed;
  }

  /**
   * Release resources held by the bus.
   */
  destroy() {
    this.clear();
    this._dispatchStack.length = 0;
  }

  /**
   * @private
   * @param {Subscription} subscription
   */
  _removeSubscription(subscription) {
    subscription.active = false;
    this._subscriptions.delete(subscription);

    const set = this._listeners.get(subscription.event);
    if (set) {
      set.delete(subscription);
      if (set.size === 0) {
        this._listeners.delete(subscription.event);
      }
    }
  }

  /**
   * @private
   * @param {Subscription} subscription
   * @param {*} payload
   */
  _invoke(subscription, payload) {
    try {
      const result = subscription.handler(payload);
      if (result && typeof result.catch === 'function') {
        result.catch((error) => this._reportError(error, subscription));
      }
    } catch (error) {
      this._reportError(error, subscription);
    }
  }

  /**
   * @private
   * @param {Subscription} subscription
   * @param {*} payload
   */
  async _invokeAsync(subscription, payload) {
    try {
      await subscription.handler(payload);
    } catch (error) {
      this._reportError(error, subscription);
    }
  }

  /**
   * @private
   * @param {Error} error
   * @param {Subscription} subscription
   */
  _reportError(error, subscription) {
    if (typeof this._config.onError === 'function') {
      try {
        this._config.onError(error, {
          event: subscription.event,
          handler: subscription.handler,
        });
      } catch (_) {
        /* ignore error reporter failure */
      }
    }
  }

  /**
   * @private
   * @param {string} event
   */
  _assertValidEvent(event) {
    if (typeof event !== 'string' || event.length === 0) {
      throw new TypeError('Event name must be a non-empty string.');
    }
    if (this._config.strict && !/^[a-z0-9:_-]+$/i.test(event)) {
      throw new Error(`Invalid event name: "${event}"`);
    }
  }

  /**
   * @private
   * @param {*} handler
   */
  _assertValidHandler(handler) {
    if (typeof handler !== 'function') {
      throw new TypeError('Event handler must be a function.');
    }
  }
}

export { EventBus };
export default EventBus;
