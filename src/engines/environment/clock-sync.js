/*
 * Mehrdad Moshtaqi Website
 * Clock Sync
 * Version: 1.0.0
 *
 * Schedules and applies astronomical season changes at the exact event time.
 * Handles browser timer limitations with periodic re-checks and
 * visibility/focus recovery mechanisms.
 *
 * Features:
 * - Automatic scheduling of the next season change event.
 * - Long timeout protection (periodic re-checks for distant events).
 * - Visibility change and focus listeners for tab return recovery.
 * - Manual check via checkNow for forced refresh.
 * - State Manager integration for last season change time.
 * - Event Bus integration with site:environment:change.
 * - Error Handler integration for scheduling failures.
 * - Clean teardown of timers and listeners on destroy.
 */

import { APP_CONFIG } from "../../config/app-config.js";
import { publish } from "../../core/event-bus.js";
import { setState, getState } from "../../core/state-manager.js";
import { reportError } from "../../core/error-handler.js";
import * as seasonEngine from "./season-engine.js";
import { now } from "../../utilities/date-utils.js";

const OWNER = "clock-sync";
const ERROR_SOURCE = "clock-sync";
const ENVIRONMENT_CHANGE_EVENT = "site:environment:change";

const MAX_TIMEOUT_MS = 2147483647;
const SAFE_INTERVAL_MS = 24 * 60 * 60 * 1000;

let timeoutId = null;
let scheduledFor = null;
let initialized = false;
let visibilityHandler = null;
let focusHandler = null;

function clearSchedule() {
  if (timeoutId !== null) {
    clearTimeout(timeoutId);
    timeoutId = null;
  }
  scheduledFor = null;
}

function computeDelay(targetTimestampSeconds) {
  const nowMs = now().getTime();
  const targetMs = targetTimestampSeconds * 1000;
  return targetMs - nowMs;
}

function publishSeasonChange(season) {
  const theme = getState("environment.theme");
  const timestamp = Math.floor(now().getTime() / 1000);

  publish(ENVIRONMENT_CHANGE_EVENT, {
    season,
    theme: theme || null,
    timestamp,
    source: "environment-engine",
  });
}

function applyCurrentSeason() {
  const events = seasonEngine.getEvents();
  if (!events || events.length === 0) {
    return false;
  }

  const currentDate = now();
  let season = null;

  for (let i = events.length - 1; i >= 0; i -= 1) {
    if (events[i].timestamp <= Math.floor(currentDate.getTime() / 1000)) {
      season = events[i].season;
      break;
    }
  }

  if (!season) {
    return false;
  }

  const previousSeason = getState("environment.season");

  if (season === previousSeason) {
    return false;
  }

  setState("environment.season", season, "environment-engine");
  setState("environment.lastUpdate", Math.floor(currentDate.getTime() / 1000), "environment-engine");
  publishSeasonChange(season);

  return true;
}

function scheduleNext() {
  clearSchedule();

  const nextChange = seasonEngine.getNextChange();
  if (!nextChange) {
    return false;
  }

  const delay = computeDelay(nextChange.timestamp);

  if (delay <= 0) {
    handleChange();
    return true;
  }

  const safeDelay = Math.min(delay, SAFE_INTERVAL_MS);

  scheduledFor = nextChange.timestamp;

  timeoutId = setTimeout(() => {
    timeoutId = null;

    if (Date.now() >= nextChange.timestamp * 1000) {
      handleChange();
    } else {
      scheduleNext();
    }
  }, safeDelay);

  return true;
}

function handleChange() {
  const applied = applyCurrentSeason();

  if (!applied) {
    const events = seasonEngine.getEvents();
    if (events && events.length > 0) {
      const currentTimestamp = Math.floor(now().getTime() / 1000);
      let currentSeason = null;
      for (let i = events.length - 1; i >= 0; i -= 1) {
        if (events[i].timestamp <= currentTimestamp) {
          currentSeason = events[i].season;
          break;
        }
      }
      if (currentSeason) {
        setState("environment.season", currentSeason, "environment-engine");
      }
    }
  }

  scheduleNext();
}

export function init() {
  if (initialized) {
    return;
  }

  if (!seasonEngine.isInitialized()) {
    reportError({
      level: "system",
      source: ERROR_SOURCE,
      message: "Clock Sync initialized before Season Engine. Scheduling skipped.",
      code: "CLOCK_SEASON_NOT_READY",
    });
    initialized = true;
    return;
  }

  scheduleNext();

  visibilityHandler = () => {
    if (typeof document !== "undefined" && document.visibilityState === "visible") {
      checkNow();
    }
  };

  focusHandler = () => {
    checkNow();
  };

  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", visibilityHandler);
  }

  if (typeof window !== "undefined") {
    window.addEventListener("focus", focusHandler);
  }

  initialized = true;
}

export function destroy() {
  if (!initialized) {
    return;
  }

  clearSchedule();

  if (visibilityHandler && typeof document !== "undefined") {
    document.removeEventListener("visibilitychange", visibilityHandler);
  }

  if (focusHandler && typeof window !== "undefined") {
    window.removeEventListener("focus", focusHandler);
  }

  visibilityHandler = null;
  focusHandler = null;
  initialized = false;
}

export function checkNow() {
  const nextChange = seasonEngine.getNextChange();

  if (!nextChange) {
    clearSchedule();
    return false;
  }

  const currentMs = now().getTime();
  const targetMs = nextChange.timestamp * 1000;

  if (currentMs >= targetMs) {
    handleChange();
    return true;
  }

  if (scheduledFor !== nextChange.timestamp) {
    scheduleNext();
    return true;
  }

  return false;
}

export function getScheduledTime() {
  return scheduledFor;
}

export function isScheduled() {
  return timeoutId !== null;
}

export function isInitialized() {
  return initialized;
}
