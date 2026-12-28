/*
 * Mehrdad Moshtaqi Website
 * Media Rotation
 * Version: 1.1.0
 *
 * Manages per-slot, per-season, per-theme rotation of media versions
 * based on refresh count and time gaps between visits.
 *
 * Features:
 * - Per (slot, season, theme) rotation state persisted in storage.
 * - Rotation triggered by refresh count threshold.
 * - Rotation triggered by time gap since last visit.
 * - Loop behavior when reaching the last version.
 * - Separate rotation state for day and night themes.
 * - Season change resets rotation state.
 * - Reset and inspection helpers.
 * - Dynamic slot discovery via Media Registry (no hardcoded slot list).
 * - Safe handling of missing or invalid stored state.
 */

import {
  get as storageGet,
  set as storageSet,
  remove as storageRemove,
} from "../../services/storage-service.js";
import { now } from "../../utilities/date-utils.js";
import { listSlots } from "./media-registry.js";

const STORAGE_KEY_PREFIX = "media-rotation";
const DEFAULT_REFRESH_THRESHOLD = 5;
const DEFAULT_TIME_GAP_SECONDS = 3600;

function buildStorageKey(slotName, season, theme) {
  return `${STORAGE_KEY_PREFIX}:${slotName}:${season}:${theme}`;
}

function isValidPositiveInt(value) {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}

function isValidRotationState(state) {
  if (!state || typeof state !== "object") {
    return false;
  }
  if (!isValidPositiveInt(state.currentIndex)) {
    return false;
  }
  if (typeof state.refreshCount !== "number" || state.refreshCount < 0) {
    return false;
  }
  if (typeof state.lastVisit !== "number" || state.lastVisit <= 0) {
    return false;
  }
  return true;
}

function buildInitialState() {
  return {
    currentIndex: 1,
    refreshCount: 0,
    lastVisit: Math.floor(now().getTime() / 1000),
  };
}

function readState(slotName, season, theme) {
  const key = buildStorageKey(slotName, season, theme);
  const stored = storageGet(key);
  if (isValidRotationState(stored)) {
    return stored;
  }
  return null;
}

function writeState(slotName, season, theme, state) {
  const key = buildStorageKey(slotName, season, theme);
  storageSet(key, state);
}

export function isTimeGapExceeded(lastVisit, thresholdSeconds) {
  if (typeof lastVisit !== "number" || lastVisit <= 0) {
    return false;
  }
  if (typeof thresholdSeconds !== "number" || thresholdSeconds <= 0) {
    return false;
  }
  const currentSeconds = Math.floor(now().getTime() / 1000);
  return currentSeconds - lastVisit >= thresholdSeconds;
}

function advanceIndex(currentIndex, totalVersions) {
  if (currentIndex >= totalVersions) {
    return 1;
  }
  return currentIndex + 1;
}

export function getNextVersion(
  slotName,
  season,
  theme,
  totalVersions,
  refreshThreshold,
  timeGapSeconds
) {
  if (!isValidPositiveInt(totalVersions)) {
    return null;
  }

  const threshold = isValidPositiveInt(refreshThreshold)
    ? refreshThreshold
    : DEFAULT_REFRESH_THRESHOLD;
  const gap = isValidPositiveInt(timeGapSeconds)
    ? timeGapSeconds
    : DEFAULT_TIME_GAP_SECONDS;

  let state = readState(slotName, season, theme);
  const currentSeconds = Math.floor(now().getTime() / 1000);

  if (!state) {
    state = buildInitialState();
    writeState(slotName, season, theme, state);
    return state.currentIndex;
  }

  let shouldAdvance = false;

  if (isTimeGapExceeded(state.lastVisit, gap)) {
    shouldAdvance = true;
    state.refreshCount = 0;
  } else {
    state.refreshCount += 1;
    if (state.refreshCount >= threshold) {
      shouldAdvance = true;
      state.refreshCount = 0;
    }
  }

  if (shouldAdvance) {
    state.currentIndex = advanceIndex(state.currentIndex, totalVersions);
  }

  if (state.currentIndex > totalVersions) {
    state.currentIndex = 1;
  }

  state.lastVisit = currentSeconds;
  writeState(slotName, season, theme, state);
  return state.currentIndex;
}

export function getCurrentVersion(slotName, season, theme, totalVersions) {
  if (!isValidPositiveInt(totalVersions)) {
    return null;
  }

  const state = readState(slotName, season, theme);
  if (!state) {
    return 1;
  }

  if (state.currentIndex > totalVersions) {
    return 1;
  }

  return state.currentIndex;
}

export function getRotationState(slotName, season, theme) {
  return readState(slotName, season, theme);
}

export function resetRotation(slotName, season, theme) {
  const key = buildStorageKey(slotName, season, theme);
  storageRemove(key);
}

export function resetAllRotations() {
  const slots = listSlots();

  if (!Array.isArray(slots) || slots.length === 0) {
    return false;
  }

  const seasons = ["winter", "spring", "summer", "autumn"];
  const themes = ["day", "night"];

  for (const slot of slots) {
    for (const season of seasons) {
      for (const theme of themes) {
        resetRotation(slot, season, theme);
      }
    }
  }

  return true;
}
