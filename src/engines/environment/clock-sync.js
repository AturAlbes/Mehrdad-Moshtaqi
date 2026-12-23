
/*
 * Mehrdad Moshtaqi Website
 * Astronomical Clock Sync Engine
 * Version: 1.0.2
 *
 * Responsibilities:
 * - Astronomical day/night detection.
 * - Sunrise and sunset tracking.
 * - Polar day/night handling.
 * - Optional browser geolocation.
 * - Lifecycle synchronization.
 *
 * Does not control UI theme.
 */

import {
  getSunriseSunset,
  getDayNight
} from "../../utilities/astronomical-clock.js";

import {
  getEnvironmentConfig
} from "../../config/environment-config.js";

const DEFAULTS = {
  updateInterval: 60000,
  debug: false
};

const isValidCoordinates = (latitude, longitude) => (
  typeof latitude === "number" &&
  Number.isFinite(latitude) &&
  latitude >= -90 &&
  latitude <= 90 &&
  typeof longitude === "number" &&
  Number.isFinite(longitude) &&
  longitude >= -180 &&
  longitude <= 180
);

const isValidInterval = value =>
  Number.isFinite(value) &&
  value >= 1000 &&
  value <= 2147483647;

export class ClockSync {
  constructor(options = {}) {
    if (
      options === null ||
      typeof options !== "object" ||
      Array.isArray(options)
    ) {
      throw new TypeError("ClockSync options must be an object.");
    }

    const environment = options.environmentConfig ||
      getEnvironmentConfig();

    this.environmentConfig = environment.dayNight;

    this.config = {
      ...DEFAULTS,
      ...options
    };

    if (!isValidInterval(this.config.updateInterval)) {
      throw new TypeError("Invalid clock update interval.");
    }

    this.now = typeof options.now === "function"
      ? options.now
      : () => Date.now();

    this.latitude = null;
    this.longitude = null;

    this.dayNight = "unknown";
    this.sunrise = null;
    this.sunset = null;
    this.solarStatus = "unknown";

    this.listeners = new Set();

    this.timer = null;
    this.started = false;
    this.destroyed = false;

    this.handleVisibilityChange =
      this.handleVisibilityChange.bind(this);

    this.handleWindowFocus =
      this.handleWindowFocus.bind(this);
  }

  log(...args) {
    if (this.config.debug) {
      console.info("[ClockSync]", ...args);
    }
  }

  getState() {
    const timestamp = this.now();

    return {
      timestamp: Number.isFinite(timestamp)
        ? new Date(timestamp).toISOString()
        : null,
      latitude: this.latitude,
      longitude: this.longitude,
      dayNight: this.dayNight,
      sunrise: this.sunrise,
      sunset: this.sunset,
      solarStatus: this.solarStatus,
      hasLocation: this.hasLocation()
    };
  }

  hasLocation() {
    return isValidCoordinates(
      this.latitude,
      this.longitude
    );
  }

  onChange(callback) {
    if (typeof callback !== "function") {
      throw new TypeError("Listener must be a function.");
    }

    if (this.destroyed) return () => {};

    this.listeners.add(callback);

    return () => this.listeners.delete(callback);
  }

  emit() {
    if (this.destroyed) return;

    const state = this.getState();

    for (const listener of this.listeners) {
      try {
        listener(state);
      } catch (error) {
        this.log("Listener error:", error);
      }
    }
  }

  setLocation(latitude, longitude) {
    if (this.destroyed) {
      throw new Error("ClockSync has been destroyed.");
    }

    if (!isValidCoordinates(latitude, longitude)) {
      throw new TypeError("Invalid latitude or longitude.");
    }

    this.latitude = latitude;
    this.longitude = longitude;

    return this.refresh();
  }

  clearLocation() {
    if (this.destroyed) return this.getState();

    this.latitude = null;
    this.longitude = null;

    this.sunrise = null;
    this.sunset = null;

    this.dayNight = "unknown";
    this.solarStatus = "unknown";

    this.emit();

    return this.getState();
  }

  requestLocation(options = {}) {
    if (this.destroyed) {
      return Promise.reject(
        new Error("ClockSync has been destroyed.")
      );
    }

    if (!this.environmentConfig.enabled) {
      return Promise.reject(
        new Error("Astronomical day/night detection is disabled.")
      );
    }

    if (
      typeof navigator === "undefined" ||
      !navigator.geolocation
    ) {
      return Promise.reject(
        new Error("Geolocation is unavailable.")
      );
    }

    if (
      options === null ||
      typeof options !== "object" ||
      Array.isArray(options)
    ) {
      return Promise.reject(
        new TypeError("Geolocation options must be an object.")
      );
    }

    return new Promise((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(
        position => {
          if (this.destroyed) {
            reject(
              new Error("ClockSync has been destroyed.")
            );
            return;
          }

          try {
            resolve(
              this.setLocation(
                position.coords.latitude,
                position.coords.longitude
              )
            );
          } catch (error) {
            reject(error);
          }
        },
        error => reject(error),
        {
          enableHighAccuracy: false,
          timeout: 10000,
          maximumAge: 300000,
          ...options
        }
      );
    });
  }

  refresh() {
    if (this.destroyed) return this.getState();

    if (
      !this.environmentConfig.enabled ||
      !this.hasLocation()
    ) {
      this.dayNight = "unknown";
      this.sunrise = null;
      this.sunset = null;
      this.solarStatus = "unknown";

      this.emit();

      return this.getState();
    }

    const timestamp = this.now();

    if (!Number.isFinite(timestamp)) {
      this.dayNight = "unknown";
      this.solarStatus = "unknown";
      this.emit();

      return this.getState();
    }

    const now = new Date(timestamp);

    const events = getSunriseSunset(
      now,
      this.latitude,
      this.longitude
    );

    if (!events) {
      this.dayNight = "unknown";
      this.sunrise = null;
      this.sunset = null;
      this.solarStatus = "unknown";

      this.emit();

      return this.getState();
    }

    this.sunrise = events.sunrise === null
      ? null
      : new Date(events.sunrise).toISOString();

    this.sunset = events.sunset === null
      ? null
      : new Date(events.sunset).toISOString();

    this.solarStatus = events.status;

    this.dayNight = getDayNight(
      now,
      this.latitude,
      this.longitude
    );

    this.emit();

    return this.getState();
  }

  handleVisibilityChange() {
    if (
      !this.destroyed &&
      typeof document !== "undefined" &&
      document.visibilityState === "visible"
    ) {
      this.refresh();
    }
  }

  handleWindowFocus() {
    if (!this.destroyed) {
      this.refresh();
    }
  }

  attachLifecycleListeners() {
    if (typeof document !== "undefined") {
      document.addEventListener(
        "visibilitychange",
        this.handleVisibilityChange
      );
    }

    if (typeof window !== "undefined") {
      window.addEventListener(
        "focus",
        this.handleWindowFocus
      );
    }
  }

  detachLifecycleListeners() {
    if (typeof document !== "undefined") {
      document.removeEventListener(
        "visibilitychange",
        this.handleVisibilityChange
      );
    }

    if (typeof window !== "undefined") {
      window.removeEventListener(
        "focus",
        this.handleWindowFocus
      );
    }
  }

  schedule() {
    clearTimeout(this.timer);
    this.timer = null;

    if (!this.started || this.destroyed) return;

    this.timer = setTimeout(() => {
      this.refresh();
      this.schedule();
    }, this.config.updateInterval);
  }

  start() {
    if (this.destroyed) {
      throw new Error("Cannot start a destroyed ClockSync.");
    }

    if (this.started) return this.getState();

    this.started = true;

    this.attachLifecycleListeners();

    this.refresh();
    this.schedule();

    return this.getState();
  }

  destroy() {
    if (this.destroyed) return;

    this.destroyed = true;
    this.started = false;

    clearTimeout(this.timer);

    this.timer = null;

    this.detachLifecycleListeners();
    this.listeners.clear();
  }
}

export function createClockSync(options = {}) {
  return new ClockSync(options);
}

export default createClockSync;
