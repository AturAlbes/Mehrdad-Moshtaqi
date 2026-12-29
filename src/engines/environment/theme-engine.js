/*
 * Mehrdad Moshtaqi Website
 * Theme Engine
 * Version: 1.1.0
 *
 * Manages day/night theme detection, user preference persistence,
 * and automatic system theme synchronization.
 *
 * Features:
 * - Automatic theme detection from system preference (prefers-color-scheme).
 * - Manual theme override with persistence across visits.
 * - Auto mode that follows system theme changes in real time.
 * - Fallback to "day" when system preference is unavailable.
 * - Sets data-theme attribute on document root for CSS.
 * - State Manager integration for theme and season state.
 * - Event Bus integration with site:environment:change event.
 * - Storage Service integration for user preferences.
 * - Clean listener removal on destroy.
 */

import { APP_CONFIG } from "../../config/app-config.js";
import { publish } from "../../core/event-bus.js";
import { setState, getState } from "../../core/state-manager.js";
import { get as storageGet, set as storageSet } from "../../services/storage-service.js";
import { now } from "../../utilities/date-utils.js";

const OWNER = "environment-engine";
const STORAGE_KEY_THEME = "theme";
const STORAGE_KEY_MODE = "themeMode";
const ENVIRONMENT_CHANGE_EVENT = "site:environment:change";
const MODE_AUTO = "auto";
const MODE_MANUAL = "manual";
const THEME_DAY = "day";
const THEME_NIGHT = "night";
const SYSTEM_DARK_QUERY = "(prefers-color-scheme: dark)";

let currentTheme = null;
let currentMode = MODE_AUTO;
let mediaQueryList = null;
let mediaListener = null;
let initialized = false;

function isValidTheme(theme) {
  return theme === THEME_DAY || theme === THEME_NIGHT;
}

function isValidMode(mode) {
  return mode === MODE_AUTO || mode === MODE_MANUAL;
}

function getSystemTheme() {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return APP_CONFIG.environment.theme.fallback;
  }

  try {
    const prefersDark = window.matchMedia(SYSTEM_DARK_QUERY).matches;
    return prefersDark ? THEME_NIGHT : THEME_DAY;
  } catch (error) {
    return APP_CONFIG.environment.theme.fallback;
  }
}

function readStoredMode() {
  const stored = storageGet(STORAGE_KEY_MODE);
  if (isValidMode(stored)) {
    return stored;
  }
  return MODE_AUTO;
}

function readStoredTheme() {
  const stored = storageGet(STORAGE_KEY_THEME);
  if (isValidTheme(stored)) {
    return stored;
  }
  return null;
}

function persistMode(mode) {
  storageSet(STORAGE_KEY_MODE, mode);
}

function persistTheme(theme) {
  storageSet(STORAGE_KEY_THEME, theme);
}

function applyTheme(theme, mode) {
  currentTheme = theme;
  currentMode = mode;

  if (typeof document !== "undefined" && document.documentElement) {
    document.documentElement.setAttribute("data-theme", theme);
  }

  setState("environment.theme", theme, OWNER);
  setState("environment.lastUpdate", Math.floor(Date.now() / 1000), OWNER);

  publishEnvironmentChange();
}

function publishEnvironmentChange() {
  const season = getState("environment.season");
  const timestamp = Math.floor(now().getTime() / 1000);

  publish(ENVIRONMENT_CHANGE_EVENT, {
    season: season || null,
    theme: currentTheme,
    timestamp,
    source: OWNER,
  });
}

function handleSystemThemeChange(event) {
  if (currentMode !== MODE_AUTO) {
    return;
  }

  const newTheme = event.matches ? THEME_NIGHT : THEME_DAY;

  if (newTheme !== currentTheme) {
    applyTheme(newTheme, MODE_AUTO);
  }
}

function attachSystemListener() {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return;
  }

  try {
    mediaQueryList = window.matchMedia(SYSTEM_DARK_QUERY);
    mediaListener = handleSystemThemeChange;

    if (typeof mediaQueryList.addEventListener === "function") {
      mediaQueryList.addEventListener("change", mediaListener);
    } else if (typeof mediaQueryList.addListener === "function") {
      mediaQueryList.addListener(mediaListener);
    }
  } catch (error) {
    mediaQueryList = null;
    mediaListener = null;
  }
}

function detachSystemListener() {
  if (!mediaQueryList || !mediaListener) {
    return;
  }

  try {
    if (typeof mediaQueryList.removeEventListener === "function") {
      mediaQueryList.removeEventListener("change", mediaListener);
    } else if (typeof mediaQueryList.removeListener === "function") {
      mediaQueryList.removeListener(mediaListener);
    }
  } catch (error) {
    // ignore
  }

  mediaQueryList = null;
  mediaListener = null;
}

export function init() {
  if (initialized) {
    return;
  }

  const storedMode = readStoredMode();
  const storedTheme = readStoredTheme();

  if (storedMode === MODE_MANUAL && isValidTheme(storedTheme)) {
    applyTheme(storedTheme, MODE_MANUAL);
  } else {
    const systemTheme = getSystemTheme();
    applyTheme(systemTheme, MODE_AUTO);
  }

  attachSystemListener();
  initialized = true;
}

export function destroy() {
  if (!initialized) {
    return;
  }

  detachSystemListener();
  currentTheme = null;
  currentMode = MODE_AUTO;
  initialized = false;
}

export function getTheme() {
  return currentTheme;
}

export function getMode() {
  return currentMode;
}

export function getSystemThemeValue() {
  return getSystemTheme();
}

export function setTheme(theme) {
  if (!isValidTheme(theme)) {
    return false;
  }

  applyTheme(theme, MODE_MANUAL);
  persistTheme(theme);
  persistMode(MODE_MANUAL);

  return true;
}

export function setAuto() {
  const systemTheme = getSystemTheme();
  applyTheme(systemTheme, MODE_AUTO);
  persistMode(MODE_AUTO);

  return true;
}

export function toggleTheme() {
  if (currentTheme === THEME_DAY) {
    return setTheme(THEME_NIGHT);
  }
  return setTheme(THEME_DAY);
}

export function isAuto() {
  return currentMode === MODE_AUTO;
}

export function isManual() {
  return currentMode === MODE_MANUAL;
}

export function isInitialized() {
  return initialized;
}
