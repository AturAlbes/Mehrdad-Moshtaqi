

/*
 * Mehrdad Moshtaqi Website
 * Astronomical Season Engine
 * Version: 1.0.0
 *
 * Responsibilities:
 * - Northern Hemisphere astronomical seasons
 * - USNO astronomical events
 * - Local cache with expiration
 * - Approximate fallback when data is unavailable
 * - Automatic season transition scheduling
 * - Change subscriptions
 *
 * Not responsible for:
 * - Day/Night detection
 * - Sunrise/Sunset calculations
 * - Light/Dark UI themes
 */

const DEFAULT_CONFIG = Object.freeze({
  apiUrl: "https://aa.usno.navy.mil/api/seasons",
  apiId: "mehrdad",
  cacheKey: "mehrdad-astronomical-seasons",
  cacheTTL: 1000 * 60 * 60 * 24 * 180,
  fetchTimeout: 8000,
  retryDelay: 60000,
  debug: false
});

const SEASON_EVENTS = Object.freeze({
  3: "spring",
  6: "summer",
  9: "autumn",
  12: "winter"
});

const VALID_SEASONS = Object.freeze([
  "spring",
  "summer",
  "autumn",
  "winter"
]);

function getApproximateSeason(now = Date.now()) {
  const month = new Date(now).getUTCMonth() + 1;

  if (month >= 3 && month <= 5) return "spring";
  if (month >= 6 && month <= 8) return "summer";
  if (month >= 9 && month <= 11) return "autumn";

  return "winter";
}

function parseAstronomicalTime(value) {
  const match = String(value ?? "").trim().match(
    /^(\d{1,2}):(\d{2})(?::(\d{2}(?:\.\d+)?))?$/
  );

  if (!match) {
    throw new Error("Invalid astronomical time format.");
  }

  const hour = Number(match[1]);
  const minute = Number(match[2]);
  const second = Number(match[3] || 0);

  if (
    !Number.isInteger(hour) ||
    !Number.isInteger(minute) ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59 ||
    !Number.isFinite(second) ||
    second < 0 ||
    second >= 60
  ) {
    throw new Error("Invalid astronomical time values.");
  }

  return { hour, minute, second };
}

function normalizeEvent(item) {
  if (!item || typeof item !== "object") {
    return null;
  }

  const month = Number(item.month);
  const year = Number(item.year);
  const day = Number(item.day);

  const season = SEASON_EVENTS[month];

  if (
    !season ||
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    day < 1 ||
    day > 31
  ) {
    return null;
  }

  if (
    item.phenom !== "Equinox" &&
    item.phenom !== "Solstice"
  ) {
    return null;
  }

  try {
    const { hour, minute, second } =
      parseAstronomicalTime(item.time);

    const timestamp = Date.UTC(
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
      !Number.isFinite(timestamp) ||
      date.getUTCFullYear() !== year ||
      date.getUTCMonth() !== month - 1 ||
      date.getUTCDate() !== day
    ) {
      return null;
    }

    return {
      season,
      year,
      month,
      day,
      timestamp
    };
  } catch {
    return null;
  }
}

function normalizeEvents(events) {
  if (!Array.isArray(events)) {
    return [];
  }

  const normalized = events
    .map(normalizeEvent)
    .filter(Boolean);

  const unique = new Map();

  for (const event of normalized) {
    unique.set(event.timestamp, event);
  }

  return [...unique.values()].sort(
    (a, b) => a.timestamp - b.timestamp
  );
}

function isValidCachedEvents(events, currentYear) {
  if (!Array.isArray(events)) {
    return false;
  }

  const years = new Set(
    events.map(event => event.year)
  );

  return (
    years.has(currentYear) &&
    years.has(currentYear + 1) &&
    events.length >= 8
  );
}

export class SeasonEngine {
  constructor(options = {}) {
    this.config = {
      ...DEFAULT_CONFIG,
      ...options
    };

    this.fetchImpl = options.fetchImpl ||
      (typeof fetch === "function" ? fetch.bind(globalThis) : null);

    this.storage = options.storage ??
      this.getDefaultStorage();

    this.now = options.now || (() => Date.now());

    this.events = [];
    this.currentSeason = getApproximateSeason(this.now());

    this.listeners = new Set();

    this.timer = null;
    this.refreshPromise = null;

    this.started = false;
    this.destroyed = false;

    this.lastError = null;
  }

  getDefaultStorage() {
    try {
      return typeof localStorage !== "undefined"
        ? localStorage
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
      throw new TypeError(
        "SeasonEngine listener must be a function."
      );
    }

    if (this.destroyed) {
      return () => {};
    }

    this.listeners.add(callback);

    return () => {
      this.listeners.delete(callback);
    };
  }

  emitChange(previousSeason, reason) {
    if (this.destroyed) return;

    const event = {
      season: this.currentSeason,
      previousSeason,
      reason,
      timestamp: new Date(this.now()).toISOString(),
      hasAstronomicalData: this.events.length > 0
    };

    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch (error) {
        this.reportError(error);
      }
    }
  }

  updateSeason(season, reason = "update") {
    if (!VALID_SEASONS.includes(season)) {
      return false;
    }

    if (season === this.currentSeason) {
      return false;
    }

    const previousSeason = this.currentSeason;

    this.currentSeason = season;

    this.log(
      "Season changed:",
      previousSeason,
      "->",
      season
    );

    this.emitChange(previousSeason, reason);

    return true;
  }

  findCurrentSeason(now = this.now()) {
    if (this.events.length === 0) {
      return getApproximateSeason(now);
    }

    let currentEvent = null;

    for (const event of this.events) {
      if (event.timestamp <= now) {
        currentEvent = event;
      } else {
        break;
      }
    }

    return currentEvent
      ? currentEvent.season
      : getApproximateSeason(now);
  }

  getNextSeasonEvent(now = this.now()) {
    return (
      this.events.find(event => event.timestamp > now) ||
      null
    );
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
        !parsed ||
        parsed.version !== 1 ||
        typeof parsed.savedAt !== "number" ||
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

      const currentYear = new Date(
        this.now()
      ).getUTCFullYear();

      if (!isValidCachedEvents(events, currentYear)) {
        return null;
      }

      return events;
    } catch (error) {
      this.reportError(error);
      return null;
    }
  }

  saveCache(events) {
    if (!this.storage) return;

    try {
      this.storage.setItem(
        this.config.cacheKey,
        JSON.stringify({
          version: 1,
          savedAt: this.now(),
          events
        })
      );
    } catch (error) {
      this.reportError(error);
    }
  }

  async loadAstronomicalYear(year) {
    if (!this.fetchImpl) {
      throw new Error("Fetch API is unavailable.");
    }

    const controller = new AbortController();

    const timeoutId = setTimeout(() => {
      controller.abort();
    }, this.config.fetchTimeout);

    try {
      const params = new URLSearchParams({
        year: String(year),
        tz: "0",
        ID: this.config.apiId
      });

      const url = `${this.config.apiUrl}?${params.toString()}`;

      const response = await this.fetchImpl(url, {
        method: "GET",
        cache: "no-cache",
        signal: controller.signal,
        headers: {
          Accept: "application/json"
        }
      });

      if (!response.ok) {
        throw new Error(
          `USNO request failed: HTTP ${response.status}`
        );
      }

      const result = await response.json();

      if (
        !result ||
        result.error ||
        !Array.isArray(result.data)
      ) {
        throw new Error(
          `Invalid USNO response for year ${year}.`
        );
      }

      const events = normalizeEvents(result.data);

      const yearEvents = events.filter(
        event => event.year === year
      );

      if (yearEvents.length < 4) {
        throw new Error(
          `Incomplete astronomical data for ${year}.`
        );
      }

      return yearEvents;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  async refreshAstronomicalEvents() {
    const year = new Date(
      this.now()
    ).getUTCFullYear();

    const results = await Promise.all([
      this.loadAstronomicalYear(year - 1),
      this.loadAstronomicalYear(year),
      this.loadAstronomicalYear(year + 1)
    ]);

    const events = normalizeEvents(results.flat());

    if (!isValidCachedEvents(events, year)) {
      throw new Error(
        "Insufficient astronomical season data."
      );
    }

    if (this.destroyed) return;

    this.events = events;
    this.saveCache(events);

    this.log(
      "Astronomical data updated:",
      year - 1,
      year,
      year + 1
    );
  }

  scheduleNextCheck() {
    clearTimeout(this.timer);
    this.timer = null;

    if (this.destroyed) return;

    const nextEvent = this.getNextSeasonEvent();

    if (!nextEvent) {
      this.timer = setTimeout(
        () => this.refresh(),
        this.config.retryDelay
      );

      return;
    }

    const delay = Math.max(
      1000,
      nextEvent.timestamp - this.now() + 1500
    );

    this.timer = setTimeout(
      () => this.refresh(),
      delay
    );
  }

  async refresh() {
    if (this.destroyed) return;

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
    if (this.destroyed) return;

    try {
      const currentYear = new Date(
        this.now()
      ).getUTCFullYear();

      const hasCurrentYear = this.events.some(
        event => event.year === currentYear
      );

      const hasNextYear = this.events.some(
        event => event.year === currentYear + 1
      );

      if (!hasCurrentYear || !hasNextYear) {
        await this.refreshAstronomicalEvents();
      }

      if (this.destroyed) return;

      this.lastError = null;

      const season = this.findCurrentSeason();

      this.updateSeason(season, "astronomical");

      this.scheduleNextCheck();

    } catch (error) {
      if (this.destroyed) return;

      this.reportError(error);

      if (this.events.length === 0) {
        this.updateSeason(
          getApproximateSeason(this.now()),
          "fallback"
        );
      }

      this.timer = setTimeout(
        () => this.refresh(),
        this.config.retryDelay
      );
    }
  }

  async start() {
    if (this.destroyed) {
      throw new Error(
        "Cannot start a destroyed SeasonEngine."
      );
    }

    if (this.started) return;

    this.started = true;

    const cachedEvents = this.loadCache();

    if (cachedEvents) {
      this.events = cachedEvents;

      this.updateSeason(
        this.findCurrentSeason(),
        "cache"
      );

      this.log("Astronomical cache loaded.");
    }

    await this.refresh();
  }

  destroy() {
    if (this.destroyed) return;

    this.destroyed = true;

    clearTimeout(this.timer);

    this.timer = null;

    this.listeners.clear();

    this.log("Engine destroyed.");
  }
}

export function createSeasonEngine(options = {}) {
  return new SeasonEngine(options);
}

export default createSeasonEngine;
