/*
 * Mehrdad Moshtaqi Website
 * Season Engine
 * Version: 1.1.0
 *
 * Determines the current astronomical season using USNO data,
 * caches events for reuse, and publishes environment change events.
 *
 * Features:
 * - Automatic year detection (current year + next year).
 * - Dual-layer caching: memory cache + persistent storage.
 * - Fallback to last known valid data when API is unavailable.
 * - Critical error reporting when no data is available.
 * - Astronomical season calculation via Astronomical Clock.
 * - Sets data-season attribute on document root for CSS.
 * - Event Bus integration with site:environment:change event.
 * - State Manager integration for season state.
 * - Exposes events and next change time for Clock Sync.
 * - Manual refresh capability.
 */

import { APP_CONFIG } from "../../config/app-config.js";
import { publish } from "../../core/event-bus.js";
import { setState, getState } from "../../core/state-manager.js";
import { reportError } from "../../core/error-handler.js";
import { getCached } from "../../services/api-client.js";
import { get as storageGet, set as storageSet } from "../../services/storage-service.js";
import {
  normalizeUsnoResponse,
  getSeasonForDate,
  getNextSeasonChangeForDate,
} from "../../utilities/astronomical-clock.js";
import { now } from "../../utilities/date-utils.js";

const OWNER = "environment-engine";
const ERROR_SOURCE = "season-engine";
const CACHE_KEY = "usno-events";
const STORAGE_KEY = "usno-events";
const ENVIRONMENT_CHANGE_EVENT = "site:environment:change";
const SEASON_TTL_SECONDS = Math.floor(APP_CONFIG.cache.seasonTTL / 1000);

let normalizedEvents = [];
let currentSeason = null;
let initialized = false;

function getYearsToFetch() {
  const currentYear = new Date().getFullYear();
  return [currentYear, currentYear + 1];
}

function buildApiUrl(years) {
  return `/api/seasons?years=${years.join(",")}`;
}

function readEventsFromStorage() {
  const stored = storageGet(STORAGE_KEY);
  if (!Array.isArray(stored) || stored.length === 0) {
    return null;
  }
  return stored;
}

function writeEventsToStorage(events) {
  storageSet(STORAGE_KEY, events);
}

async function loadEventsFromApi(years) {
  const url = buildApiUrl(years);
  const data = await getCached(url, CACHE_KEY, SEASON_TTL_SECONDS);

  if (!data) {
    return null;
  }

  const events = normalizeUsnoResponse(data);
  if (events.length === 0) {
    return null;
  }

  return events;
}

function resolveEvents(events) {
  if (Array.isArray(events) && events.length > 0) {
    return events;
  }

  const stored = readEventsFromStorage();
  if (stored) {
    return stored;
  }

  return null;
}

function applySeason(season, events) {
  currentSeason = season;
  normalizedEvents = events;

  if (typeof document !== "undefined" && document.documentElement) {
    document.documentElement.setAttribute("data-season", season);
  }

  setState("environment.season", season, OWNER);
  setState("environment.lastUpdate", Math.floor(now().getTime() / 1000), OWNER);

  publishEnvironmentChange(season);
}

function publishEnvironmentChange(season) {
  const theme = getState("environment.theme");
  const timestamp = Math.floor(now().getTime() / 1000);

  publish(ENVIRONMENT_CHANGE_EVENT, {
    season,
    theme: theme || null,
    timestamp,
    source: OWNER,
  });
}

export async function init() {
  if (initialized) {
    return;
  }

  const years = getYearsToFetch();
  const apiEvents = await loadEventsFromApi(years);
  const events = resolveEvents(apiEvents);

  if (!events) {
    reportError({
      level: "critical",
      source: ERROR_SOURCE,
      message: "Unable to load season data from API or storage",
      code: "SEASON_NO_DATA",
      details: { years },
    });
    initialized = true;
    return;
  }

  if (apiEvents) {
    writeEventsToStorage(apiEvents);
  }

  const currentDate = now();
  const season = getSeasonForDate(currentDate, events);

  if (!season) {
    reportError({
      level: "critical",
      source: ERROR_SOURCE,
      message: "Unable to determine season from available events",
      code: "SEASON_CALCULATION_FAILED",
      details: { eventsCount: events.length },
    });
    initialized = true;
    return;
  }

  applySeason(season, events);
  initialized = true;
}

export function destroy() {
  normalizedEvents = [];
  currentSeason = null;
  initialized = false;
}

export function getSeason() {
  return currentSeason;
}

export function getEvents() {
  return normalizedEvents.slice();
}

export function getNextChange() {
  if (normalizedEvents.length === 0) {
    return null;
  }
  return getNextSeasonChangeForDate(now(), normalizedEvents);
}

export async function refresh() {
  const years = getYearsToFetch();
  const apiEvents = await loadEventsFromApi(years);

  if (!apiEvents) {
    return false;
  }

  writeEventsToStorage(apiEvents);

  const season = getSeasonForDate(now(), apiEvents);
  if (!season) {
    return false;
  }

  applySeason(season, apiEvents);
  return true;
}

export function isInitialized() {
  return initialized;
}
