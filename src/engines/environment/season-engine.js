
/*
 * Mehrdad Moshtaqi Website
 * Astronomical Season Engine
 * Version: 1.0.4
 *
 * Northern Hemisphere.
 * Time reference: UTC.
 *
 * Responsibilities:
 * - Retrieve astronomical season events.
 * - Validate and normalize USNO data.
 * - Cache astronomical events.
 * - Determine the current season.
 * - Provide approximate fallback.
 */

import {
  getEnvironmentConfig
} from "../../config/environment-config.js";

const DEFAULTS = {
  apiUrl: "https://aa.usno.navy.mil/api/seasons",
  apiId: "mehrdad",
  cacheKey: "mehrdad-astronomical-seasons",
  cacheTTL: 1000 * 60 * 60 * 24 * 180,
  timeout: 8000,
  retryDelay: 60000,
  debug: false
};

const SEASON_BY_MONTH = Object.freeze({
  3: "spring",
  6: "summer",
  9: "autumn",
  12: "winter"
});

const PHENOMENON_BY_MONTH = Object.freeze({
  3: "Equinox",
  6: "Solstice",
  9: "Equinox",
  12: "Solstice"
});

const VALID_SEASONS = [
  "spring",
  "summer",
  "autumn",
  "winter"
];

const isPlainObject = value => {
  if (
    value === null ||
    typeof value !== "object"
  ) {
    return false;
  }

  try {
    const prototype = Object.getPrototypeOf(value);

    return (
      prototype === Object.prototype ||
      prototype === null
    );
  } catch {
    return false;
  }
};

const approximateSeason = timestamp => {
  const month = new Date(timestamp).getUTCMonth() + 1;

  if (month >= 3 && month <= 5) return "spring";
  if (month >= 6 && month <= 8) return "summer";
  if (month >= 9 && month <= 11) return "autumn";

  return "winter";
};

const parseTime = value => {
  const match = String(value ?? "").trim().match(
    /^(\d{1,2}):(\d{2})(?::(\d{2}(?:\.\d+)?))?$/
  );

  if (!match) {
    throw new Error("Invalid astronomical time.");
  }

  const hour = Number(match[1]);
  const minute = Number(match[2]);
  const second = Number(match[3] || 0);

  if (
    hour > 23 ||
    minute > 59 ||
    second < 0 ||
    second >= 60
  ) {
    throw new Error("Invalid astronomical time values.");
  }

  return { hour, minute, second };
};

const normalizeEvent = item => {
  if (!isPlainObject(item)) return null;

  const year = Number(item.year);
  const month = Number(item.month);
  const day = Number(item.day);

  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    !SEASON_BY_MONTH[month] ||
    day < 1 ||
    day > 31
  ) {
    return null;
  }

  let timestamp;

  if (Number.isFinite(item.timestamp)) {
    timestamp = item.timestamp;

    const date = new Date(timestamp);

    if (
      !Number.isFinite(date.getTime()) ||
      date.getUTCFullYear() !== year ||
      date.getUTCMonth() !== month - 1 ||
      date.getUTCDate() !== day ||
      item.season !== SEASON_BY_MONTH[month]
    ) {
      return null;
    }
  } else {
    if (
      item.phenom !== PHENOMENON_BY_MONTH[month]
    ) {
      return null;
    }

    try {
      const { hour, minute, second } =
        parseTime(item.time);

      timestamp = Date.UTC(
        year,
        month - 1,
        day,
        hour,
        minute,
        Math.floor(second),
        Math.round((second % 1) * 1000)
      );

      const date = new Date(timestamp);

      if (
        date.getUTCFullYear() !== year ||
        date.getUTCMonth() !== month - 1 ||
        date.getUTCDate() !== day
      ) {
        return null;
      }
    } catch {
      return null;
    }
  }

  return {
    season: SEASON_BY_MONTH[month],
    year,
    month,
    day,
    timestamp
  };
};

const normalizeEvents = items => {
  if (!Array.isArray(items)) return [];

  const unique = new Map();

  for (const item of items) {
    const event = normalizeEvent(item);

    if (event) {
      unique.set(event.timestamp, event);
    }
  }

  return [...unique.values()].sort(
    (a, b) => a.timestamp - b.timestamp
  );
};

const hasFourOrderedEvents = (events, year) => {
  const yearly = events
    .filter(event => event.year === year)
    .sort((a, b) => a.timestamp - b.timestamp);

  if (yearly.length !== 4) return false;

  const expectedMonths = [3, 6, 9, 12];
  const expectedSeasons = [
    "spring",
    "summer",
    "autumn",
    "winter"
  ];

  return yearly.every((event, index) =>
    event.month === expectedMonths[index] &&
    event.season === expectedSeasons[index]
  );
};

export class SeasonEngine {
  constructor(options = {}) {
    if (!isPlainObject(options)) {
      throw new TypeError("SeasonEngine options must be an object.");
    }

    const environment = options.environmentConfig ||
      getEnvironmentConfig();

    this.environmentConfig = environment.season;

    this.config = {
      ...DEFAULTS,
      ...options
    };

    if (
      typeof this.config.apiUrl !== "string" ||
      !/^https:\/\//i.test(this.config.apiUrl)
    ) {
      throw new TypeError("Invalid season API URL.");
    }

    if (
      typeof this.config.cacheKey !== "string" ||
      !this.config.cacheKey.trim()
    ) {
      throw new TypeError("Invalid season cache key.");
    }

    if (
      !Number.isFinite(this.config.cacheTTL) ||
      this.config.cacheTTL < 0 ||
      !Number.isFinite(this.config.timeout) ||
      this.config.timeout < 1 ||
      !Number.isFinite(this.config.retryDelay) ||
      this.config.retryDelay < 1000
    ) {
      throw new TypeError("Invalid SeasonEngine timing configuration.");
    }

    this.fetchImpl = options.fetchImpl ||
      (typeof fetch === "function"
        ? fetch.bind(globalThis)
        : null);

    this.storage = options.storage === undefined
      ? this.getStorage()
      : options.storage;

    this.now = typeof options.now === "function"
      ? options.now
      : () => Date.now();

    const timestamp = this.now();

    if (!Number.isFinite(timestamp)) {
      throw new TypeError("SeasonEngine clock returned an invalid timestamp.");
    }

    this.events = [];
    this.currentSeason = approximateSeason(timestamp);

    this.listeners = new Set();
    this.controllers = new Set();

    this.timer = null;
    this.refreshPromise = null;

    this.started = false;
    this.destroyed = false;
    this.lastError = null;

    this.handleVisibilityChange =
      this.handleVisibilityChange.bind(this);
  }

  getStorage() {
    try {
      return typeof window !== "undefined"
        ? window.localStorage
        : null;
    } catch {
      return null;
    }
  }

  log(...args) {
    if (this.config.debug) {
      console.info("[SeasonEngine]", ...args);
    }
  }

  reportError(error) {
    this.lastError = error;

    if (this.config.debug) {
      console.warn("[SeasonEngine]", error);
    }
  }

  getState() {
    return {
      season: this.currentSeason,
      hasAstronomicalData: this.events.length > 0,
      nextEvent: this.getNextSeasonEvent(),
      lastError: this.lastError
        ? this.lastError.message || String(this.lastError)
        : null
    };
  }

  onChange(callback) {
    if (typeof callback !== "function") {
      throw new TypeError("Listener must be a function.");
    }

    if (this.destroyed) return () => {};

    this.listeners.add(callback);

    return () => this.listeners.delete(callback);
  }

  emit(previousSeason, reason) {
    if (this.destroyed) return;

    const event = {
      ...this.getState(),
      previousSeason,
      reason,
      timestamp: new Date(this.now()).toISOString()
    };

    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch (error) {
        this.reportError(error);
      }
    }
  }

  updateSeason(season, reason) {
    if (!VALID_SEASONS.includes(season)) return false;
    if (season === this.currentSeason) return false;

    const previous = this.currentSeason;

    this.currentSeason = season;

    this.log("Season changed:", previous, "->", season);

    this.emit(previous, reason);

    return true;
  }

  findCurrentSeason(timestamp = this.now()) {
    let previous = null;

    for (const event of this.events) {
      if (event.timestamp > timestamp) break;
      previous = event;
    }

    return previous
      ? previous.season
      : approximateSeason(timestamp);
  }

  getNextSeasonEvent(timestamp = this.now()) {
    return this.events.find(
      event => event.timestamp > timestamp
    ) || null;
  }

  loadCache() {
    if (!this.storage) return null;

    try {
      const raw = this.storage.getItem(
        this.config.cacheKey
      );

      if (!raw) return null;

      const parsed = JSON.parse(raw);

      if (
        !isPlainObject(parsed) ||
        parsed.version !== 1 ||
        !Number.isFinite(parsed.savedAt) ||
        !Array.isArray(parsed.events)
      ) {
        return null;
      }

      const age = this.now() - parsed.savedAt;

      if (
        age < 0 ||
        age > this.config.cacheTTL
      ) {
        return null;
      }

      const events = normalizeEvents(parsed.events);
      const year = new Date(this.now()).getUTCFullYear();

      if (
        !hasFourOrderedEvents(events, year - 1) ||
        !hasFourOrderedEvents(events, year) ||
        !hasFourOrderedEvents(events, year + 1)
      ) {
        return null;
      }

      return events;
    } catch (error) {
      this.reportError(error);
      return null;
    }
  }

  saveCache(events) {
    if (!this.storage) return false;

    try {
      this.storage.setItem(
        this.config.cacheKey,
        JSON.stringify({
          version: 1,
          savedAt: this.now(),
          events
        })
      );

      return true;
    } catch (error) {
      this.reportError(error);
      return false;
    }
  }

  async loadYear(year) {
    if (!this.fetchImpl) {
      throw new Error("Fetch API is unavailable.");
    }

    if (typeof AbortController === "undefined") {
      throw new Error("AbortController is unavailable.");
    }

    const controller = new AbortController();

    this.controllers.add(controller);

    const timeoutId = setTimeout(
      () => controller.abort(),
      this.config.timeout
    );

    try {
      const params = new URLSearchParams({
        year: String(year),
        tz: "0",
        ID: this.config.apiId
      });

      const response = await this.fetchImpl(
        `${this.config.apiUrl}?${params.toString()}`,
        {
          method: "GET",
          cache: "no-cache",
          signal: controller.signal,
          headers: {
            Accept: "application/json"
          }
        }
      );

      if (this.destroyed) {
        throw new Error("Season engine stopped.");
      }

      if (!response || !response.ok) {
        throw new Error(
          `USNO HTTP ${response?.status ?? "error"}`
        );
      }

      const result = await response.json();

      if (
        !result ||
        result.error ||
        !Array.isArray(result.data)
      ) {
        throw new Error(
          `Invalid USNO data for ${year}.`
        );
      }

      const events = normalizeEvents(result.data)
        .filter(event => event.year === year);

      if (!hasFourOrderedEvents(events, year)) {
        throw new Error(
          `Incomplete season data for ${year}.`
        );
      }

      return events;
    } catch (error) {
      if (controller.signal.aborted) {
        throw new Error(
          this.destroyed
            ? "Season engine stopped."
            : `USNO request timed out for ${year}.`
        );
      }

      throw error;
    } finally {
      clearTimeout(timeoutId);
      this.controllers.delete(controller);
    }
  }

  async refreshAstronomicalEvents() {
    const year = new Date(this.now()).getUTCFullYear();

    const results = await Promise.all([
      this.loadYear(year - 1),
      this.loadYear(year),
      this.loadYear(year + 1)
    ]);

    if (this.destroyed) return;

    const events = normalizeEvents(results.flat());

    if (
      !hasFourOrderedEvents(events, year - 1) ||
      !hasFourOrderedEvents(events, year) ||
      !hasFourOrderedEvents(events, year + 1)
    ) {
      throw new Error("Astronomical event validation failed.");
    }

    this.events = events;
    this.saveCache(events);

    this.log("Astronomical data updated.");
  }

  scheduleNextCheck() {
    clearTimeout(this.timer);
    this.timer = null;

    if (this.destroyed || !this.started) return;

    const next = this.getNextSeasonEvent();

    const delay = next
      ? Math.max(1000, next.timestamp - this.now() + 1500)
      : this.config.retryDelay;

    this.timer = setTimeout(
      () => this.refresh(),
      Math.min(delay, 2147483647)
    );
  }

  async refresh() {
    if (this.destroyed) return;

    if (!this.environmentConfig.enabled) {
      this.scheduleNextCheck();
      return;
    }

    if (this.refreshPromise) {
      return this.refreshPromise;
    }

    this.refreshPromise = this.performRefresh();

    try {
      await this.refreshPromise;
    } finally {
      this.refreshPromise = null;
    }
  }

  async performRefresh() {
    try {
      const year = new Date(this.now()).getUTCFullYear();

      const hasCurrent = this.events.some(
        event => event.year === year
      );

      const hasNext = this.events.some(
        event => event.year === year + 1
      );

      const hasPrevious = this.events.some(
        event => event.year === year - 1
      );

      if (!hasPrevious || !hasCurrent || !hasNext) {
        await this.refreshAstronomicalEvents();
      }

      if (this.destroyed) return;

      this.lastError = null;

      const previous = this.currentSeason;

      const changed = this.updateSeason(
        this.findCurrentSeason(),
        "astronomical"
      );

      if (!changed) {
        this.emit(previous, "astronomical-data");
      }

      this.scheduleNextCheck();
    } catch (error) {
      if (this.destroyed) return;

      this.reportError(error);

      if (this.events.length > 0) {
        this.updateSeason(
          this.findCurrentSeason(),
          "cached"
        );
      } else {
        const previous = this.currentSeason;

        const changed = this.updateSeason(
          approximateSeason(this.now()),
          "fallback"
        );

        if (!changed) {
          this.emit(previous, "fallback");
        }
      }

      clearTimeout(this.timer);

      if (this.started) {
        this.timer = setTimeout(
          () => this.refresh(),
          this.config.retryDelay
        );
      }
    }
  }

  handleVisibilityChange() {
    if (
      !this.destroyed &&
      this.started &&
      this.environmentConfig.refreshOnVisibilityChange &&
      typeof document !== "undefined" &&
      document.visibilityState === "visible"
    ) {
      this.refresh();
    }
  }

  start() {
    if (this.destroyed) {
      throw new Error("Cannot start a destroyed SeasonEngine.");
    }

    if (this.started) return this.getState();

    this.started = true;

    if (
      typeof document !== "undefined" &&
      this.environmentConfig.refreshOnVisibilityChange
    ) {
      document.addEventListener(
        "visibilitychange",
        this.handleVisibilityChange
      );
    }

    const cached = this.loadCache();

    if (cached) {
      this.events = cached;

      this.updateSeason(
        this.findCurrentSeason(),
        "cache"
      );
    }

    if (!this.environmentConfig.enabled) {
      return this.getState();
    }

    return this.refresh();
  }

  destroy() {
    if (this.destroyed) return;

    this.destroyed = true;
    this.started = false;

    clearTimeout(this.timer);

    this.timer = null;

    if (typeof document !== "undefined") {
      document.removeEventListener(
        "visibilitychange",
        this.handleVisibilityChange
      );
    }

    for (const controller of this.controllers) {
      controller.abort();
    }

    this.controllers.clear();
    this.listeners.clear();
  }
}

export function createSeasonEngine(options = {}) {
  return new SeasonEngine(options);
}

export default createSeasonEngine;
