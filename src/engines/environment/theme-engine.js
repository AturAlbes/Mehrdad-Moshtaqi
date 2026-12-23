
/*
 * Mehrdad Moshtaqi Website
 * UI Theme Engine
 * Version: 1.0.2
 *
 * Responsibilities:
 * - Light and dark UI themes.
 * - Automatic operating-system preference.
 * - Manual user preference.
 * - Persistent preference.
 * - System theme change detection.
 *
 * Not responsible for astronomical day/night.
 */

import {
  getEnvironmentConfig,
  resolveThemePreference,
  getRuntimeEnvironment
} from "../../config/environment-config.js";

const DEFAULTS = {
  storageKey: "mehrdad-ui-theme",
  debug: false
};

const VALID_PREFERENCES = [
  "auto",
  "light",
  "dark"
];

export class ThemeEngine {
  constructor(options = {}) {
    if (
      options === null ||
      typeof options !== "object" ||
      Array.isArray(options)
    ) {
      throw new TypeError("ThemeEngine options must be an object.");
    }

    const environment = options.environmentConfig ||
      getEnvironmentConfig();

    this.environmentConfig = environment.theme;

    this.config = {
      ...DEFAULTS,
      ...options
    };

    if (
      typeof this.config.storageKey !== "string" ||
      !this.config.storageKey.trim()
    ) {
      throw new TypeError("Invalid theme storage key.");
    }

    this.storage = options.storage === undefined
      ? this.getStorage()
      : options.storage;

    this.preference =
      this.environmentConfig.defaultPreference;

    this.theme = "light";

    this.listeners = new Set();

    this.mediaQuery = null;
    this.started = false;
    this.destroyed = false;

    this.handleSystemChange =
      this.handleSystemChange.bind(this);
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
      console.info("[ThemeEngine]", ...args);
    }
  }

  detectSystemTheme() {
    if (
      typeof window === "undefined" ||
      typeof window.matchMedia !== "function"
    ) {
      return "light";
    }

    try {
      return window.matchMedia(
        "(prefers-color-scheme: dark)"
      ).matches
        ? "dark"
        : "light";
    } catch {
      return "light";
    }
  }

  loadPreference() {
    if (!this.storage) {
      return this.environmentConfig.defaultPreference;
    }

    try {
      const saved = this.storage.getItem(
        this.config.storageKey
      );

      return VALID_PREFERENCES.includes(saved) &&
        this.environmentConfig.supportedPreferences.includes(saved)
        ? saved
        : this.environmentConfig.defaultPreference;
    } catch {
      return this.environmentConfig.defaultPreference;
    }
  }

  savePreference(preference) {
    if (!this.storage) return false;

    try {
      if (preference === "auto") {
        this.storage.removeItem(
          this.config.storageKey
        );
      } else {
        this.storage.setItem(
          this.config.storageKey,
          preference
        );
      }

      return true;
    } catch (error) {
      this.log("Preference storage unavailable.", error);
      return false;
    }
  }

  resolveTheme() {
    if (!this.environmentConfig.enabled) {
      return "light";
    }

    return resolveThemePreference(
      this.preference,
      getRuntimeEnvironment(),
      {
        theme: this.environmentConfig
      }
    );
  }

  getState() {
    return {
      preference: this.preference,
      theme: this.theme,
      isManual: this.preference !== "auto",
      enabled: this.environmentConfig.enabled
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

  emit(reason) {
    if (this.destroyed) return;

    const event = {
      ...this.getState(),
      reason,
      timestamp: new Date().toISOString()
    };

    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch (error) {
        this.log("Listener error:", error);
      }
    }

    if (
      typeof window !== "undefined" &&
      typeof window.dispatchEvent === "function"
    ) {
      try {
        const EventConstructor =
          window.CustomEvent ||
          (typeof CustomEvent !== "undefined"
            ? CustomEvent
            : null);

        if (EventConstructor) {
          window.dispatchEvent(
            new EventConstructor("sitethemechange", {
              detail: event
            })
          );
        }
      } catch (error) {
        this.log("Theme event dispatch failed.", error);
      }
    }
  }

  applyTheme(
    theme,
    reason = "update",
    notifyWhenUnchanged = false
  ) {
    if (
      this.destroyed ||
      !["light", "dark"].includes(theme)
    ) {
      return false;
    }

    const changed = this.theme !== theme;

    this.theme = theme;

    if (typeof document !== "undefined") {
      try {
        const root = document.documentElement;

        root.dataset.colorTheme = theme;

        root.classList.toggle(
          "theme-light",
          theme === "light"
        );

        root.classList.toggle(
          "theme-dark",
          theme === "dark"
        );
      } catch (error) {
        this.log("Unable to apply document theme.", error);
      }
    }

    if (changed || notifyWhenUnchanged) {
      this.emit(reason);
    }

    return changed;
  }

  setPreference(preference) {
    if (
      !VALID_PREFERENCES.includes(preference) ||
      !this.environmentConfig.supportedPreferences.includes(preference)
    ) {
      throw new TypeError(
        "Unsupported theme preference."
      );
    }

    if (this.destroyed) return this.getState();

    const preferenceChanged =
      this.preference !== preference;

    this.preference = preference;

    this.savePreference(preference);

    this.applyTheme(
      this.resolveTheme(),
      "preference",
      preferenceChanged
    );

    return this.getState();
  }

  setTheme(theme) {
    if (!["light", "dark"].includes(theme)) {
      throw new TypeError(
        "Theme must be light or dark."
      );
    }

    return this.setPreference(theme);
  }

  resetToSystem() {
    return this.setPreference("auto");
  }

  handleSystemChange() {
    if (
      this.destroyed ||
      this.preference !== "auto"
    ) {
      return;
    }

    this.applyTheme(
      this.resolveTheme(),
      "system"
    );
  }

  initializeSystemListener() {
    if (
      !this.environmentConfig.enabled ||
      !this.environmentConfig.followSystemPreference ||
      typeof window === "undefined" ||
      typeof window.matchMedia !== "function"
    ) {
      return;
    }

    try {
      this.mediaQuery = window.matchMedia(
        "(prefers-color-scheme: dark)"
      );

      if (
        typeof this.mediaQuery.addEventListener === "function"
      ) {
        this.mediaQuery.addEventListener(
          "change",
          this.handleSystemChange
        );
      } else if (
        typeof this.mediaQuery.addListener === "function"
      ) {
        this.mediaQuery.addListener(
          this.handleSystemChange
        );
      }
    } catch (error) {
      this.mediaQuery = null;
      this.log("System theme listener unavailable.", error);
    }
  }

  start() {
    if (this.destroyed) {
      throw new Error("Cannot start a destroyed ThemeEngine.");
    }

    if (this.started) return this.getState();

    this.started = true;

    this.preference = this.loadPreference();

    this.initializeSystemListener();

    this.applyTheme(
      this.resolveTheme(),
      "initialization",
      true
    );

    this.log("Theme engine initialized.", this.getState());

    return this.getState();
  }

  destroy() {
    if (this.destroyed) return;

    this.destroyed = true;
    this.started = false;

    if (this.mediaQuery) {
      try {
        if (
          typeof this.mediaQuery.removeEventListener === "function"
        ) {
          this.mediaQuery.removeEventListener(
            "change",
            this.handleSystemChange
          );
        } else if (
          typeof this.mediaQuery.removeListener === "function"
        ) {
          this.mediaQuery.removeListener(
            this.handleSystemChange
          );
        }
      } catch (error) {
        this.log("System listener cleanup failed.", error);
      }
    }

    this.mediaQuery = null;
    this.listeners.clear();
  }
}

export function createThemeEngine(options = {}) {
  return new ThemeEngine(options);
}

export default createThemeEngine;
