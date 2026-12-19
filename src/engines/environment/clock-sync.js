
/*
 * Mehrdad Moshtaqi Website
 * Astronomical Clock Sync Engine
 * Version: 1.0.1
 *
 * Responsibilities:
 * - UTC clock synchronization
 * - Sunrise and sunset calculation
 * - Astronomical day/night detection
 * - Polar day/night detection
 * - Optional browser geolocation
 *
 * Does not control UI theme.
 */

const DEFAULTS = {
  updateInterval: 60000,
  zenith: 90.833,
  debug: false
};

function isValidCoordinates(latitude, longitude) {
  return (
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    latitude >= -90 &&
    latitude <= 90 &&
    longitude >= -180 &&
    longitude <= 180
  );
}

function toRadians(degrees) {
  return degrees * Math.PI / 180;
}

function toDegrees(radians) {
  return radians * 180 / Math.PI;
}

function dayOfYear(date) {
  const start = Date.UTC(
    date.getUTCFullYear(),
    0,
    1
  );

  return Math.floor(
    (Date.UTC(
      date.getUTCFullYear(),
      date.getUTCMonth(),
      date.getUTCDate()
    ) - start) / 86400000
  ) + 1;
}

/*
 * NOAA fractional-year solar approximation.
 * Returns equation of time (minutes) and declination (radians).
 */
function solarPosition(date) {
  const yearDay = dayOfYear(date);

  const hour =
    date.getUTCHours() +
    date.getUTCMinutes() / 60 +
    date.getUTCSeconds() / 3600;

  const daysInYear =
    (Date.UTC(date.getUTCFullYear() + 1, 0, 1) -
     Date.UTC(date.getUTCFullYear(), 0, 1)) / 86400000;

  const gamma =
    2 * Math.PI / daysInYear *
    (yearDay - 1 + (hour - 12) / 24);

  const equationOfTime = 229.18 * (
    0.000075 +
    0.001868 * Math.cos(gamma) -
    0.032077 * Math.sin(gamma) -
    0.014615 * Math.cos(2 * gamma) -
    0.040849 * Math.sin(2 * gamma)
  );

  const declination =
    0.006918 -
    0.399912 * Math.cos(gamma) +
    0.070257 * Math.sin(gamma) -
    0.006758 * Math.cos(2 * gamma) +
    0.000907 * Math.sin(2 * gamma) -
    0.002697 * Math.cos(3 * gamma) +
    0.00148 * Math.sin(3 * gamma);

  return { equationOfTime, declination };
}

function calculateSunTimes(date, latitude, longitude, zenith) {
  const { equationOfTime, declination } =
    solarPosition(date);

  const latRad = toRadians(latitude);
  const zenithRad = toRadians(zenith);

  const numerator =
    Math.cos(zenithRad) -
    Math.sin(latRad) * Math.sin(declination);

  const denominator =
    Math.cos(latRad) * Math.cos(declination);

  // At/very near the poles the denominator approaches zero.
  // The numerator's sign distinguishes continuous daylight from darkness.
  if (Math.abs(denominator) < 1e-10) {
    return {
      status: numerator > 0 ? "polar-night" : "polar-day",
      sunrise: null,
      sunset: null
    };
  }

  const cosHourAngle = numerator / denominator;

  if (cosHourAngle > 1) {
    return {
      status: "polar-night",
      sunrise: null,
      sunset: null
    };
  }

  if (cosHourAngle < -1) {
    return {
      status: "polar-day",
      sunrise: null,
      sunset: null
    };
  }

  const hourAngle = toDegrees(
    Math.acos(cosHourAngle)
  );

  const solarNoonMinutes =
    720 - 4 * longitude - equationOfTime;

  const sunriseMinutes =
    solarNoonMinutes - 4 * hourAngle;

  const sunsetMinutes =
    solarNoonMinutes + 4 * hourAngle;

  const midnight = Date.UTC(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate()
  );

  return {
    status: "normal",
    sunrise: new Date(
      midnight + sunriseMinutes * 60000
    ).toISOString(),
    sunset: new Date(
      midnight + sunsetMinutes * 60000
    ).toISOString()
  };
}

export class ClockSync {
  constructor(options = {}) {
    this.config = {
      ...DEFAULTS,
      ...options
    };

    this.now = options.now || (() => Date.now());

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
    return {
      timestamp: new Date(this.now()).toISOString(),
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
    return (
      isValidCoordinates(
        this.latitude,
        this.longitude
      )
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
    if (
      !isValidCoordinates(latitude, longitude)
    ) {
      throw new TypeError(
        "Invalid latitude or longitude."
      );
    }

    this.latitude = latitude;
    this.longitude = longitude;

    this.refresh();

    return this.getState();
  }

  clearLocation() {
    this.latitude = null;
    this.longitude = null;

    this.sunrise = null;
    this.sunset = null;

    this.dayNight = "unknown";
    this.solarStatus = "unknown";

    this.emit();
  }

  requestLocation(options = {}) {
    if (this.destroyed) {
      return Promise.reject(
        new Error("ClockSync has been destroyed.")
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

    return new Promise((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(
        position => {
          try {
            this.setLocation(
              position.coords.latitude,
              position.coords.longitude
            );

            resolve(this.getState());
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

    if (!this.hasLocation()) {
      this.dayNight = "unknown";
      this.sunrise = null;
      this.sunset = null;
      this.solarStatus = "unknown";

      this.emit();

      return this.getState();
    }

    const now = new Date(this.now());

    const sun = calculateSunTimes(
      now,
      this.latitude,
      this.longitude,
      this.config.zenith
    );

    this.sunrise = sun.sunrise;
    this.sunset = sun.sunset;
    this.solarStatus = sun.status;

    if (sun.status === "polar-day") {
      this.dayNight = "day";
    } else if (sun.status === "polar-night") {
      this.dayNight = "night";
    } else {
      const sunrise = Date.parse(sun.sunrise);
      const sunset = Date.parse(sun.sunset);
      const timestamp = now.getTime();

      this.dayNight =
        timestamp >= sunrise && timestamp < sunset
          ? "day"
          : "night";
    }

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
    if (!this.destroyed) this.refresh();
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
