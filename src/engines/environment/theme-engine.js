
/*
 * Mehrdad Moshtaqi Website
 * UI Theme Engine
 * Version: 1.0.1
 *
 * Responsibilities:
 * - Light and Dark UI themes
 * - Automatic operating-system preference
 * - Manual user preference
 * - Persistent preference
 * - System theme change detection
 *
 * Not responsible for astronomical day/night.
 */

const DEFAULTS = {
  storageKey: "mehrdad-ui-theme",
  defaultPreference: "auto",
  debug: false
};

const VALID_PREFERENCES = [
  "auto",
  "light",
  "dark"
];

export class ThemeEngine {
  constructor(options = {}) {
    this.config = {
      ...DEFAULTS,
      ...options
    };

    this.storage = options.storage === undefined
      ? this.getStorage()
      : options.storage;

    this.preference = this.config.defaultPreference;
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
      return typeof localStorage !== "undefined"
        ? localStorage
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

    return window.matchMedia(
      "(prefers-color-scheme: dark)"
    ).matches
      ? "dark"
      : "light";
  }

  loadPreference() {
    if (!this.storage) {
      return this.config.defaultPreference;
    }

    try {
      const saved = this.storage.getItem(
        this.config.storageKey
      );

      return VALID_PREFERENCES.includes(saved)
        ? saved
        : this.config.defaultPreference;
    } catch {
      return this.config.defaultPreference;
    }
  }

  savePreference(preference) {
    if (!this.storage) return;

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
    } catch (error) {
      this.log("Preference storage unavailable.", error);
    }
  }

  resolveTheme() {
    if (this.preference === "light") return "light";
    if (this.preference === "dark") return "dark";

    return this.detectSystemTheme();
  }

  getState() {
    return {
      preference: this.preference,
      theme: this.theme,
      isManual: this.preference !== "auto"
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
      let browserEvent = null;

      if (typeof CustomEvent === "function") {
        browserEvent = new CustomEvent("sitethemechange", {
          detail: event
        });
      } else if (
        typeof document !== "undefined" &&
        typeof document.createEvent === "function"
      ) {
        browserEvent = document.createEvent("CustomEvent");
        browserEvent.initCustomEvent(
          "sitethemechange",
          false,
          false,
          event
        );
      }

      if (browserEvent) {
        window.dispatchEvent(browserEvent);
      }
    }
  }

  applyTheme(theme, reason = "update", notifyWhenUnchanged = false) {
    if (
      this.destroyed ||
      !["light", "dark"].includes(theme)
    ) {
      return false;
    }

    const changed = this.theme !== theme;

    this.theme = theme;

    if (typeof document !== "undefined") {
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
    }

    if (changed || notifyWhenUnchanged) {
      this.emit(reason);
    }

    return changed;
  }

  setPreference(preference) {
    if (!VALID_PREFERENCES.includes(preference)) {
      throw new TypeError(
        "Theme preference must be auto, light or dark."
      );
    }

    if (this.destroyed) return this.getState();

    const preferenceChanged = this.preference !== preference;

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
      this.detectSystemTheme(),
      "system"
    );
  }

  initializeSystemListener() {
    if (
      typeof window === "undefined" ||
      typeof window.matchMedia !== "function"
    ) {
      return;
    }

    this.mediaQuery = window.matchMedia(
      "(prefers-color-scheme: dark)"
    );

    if (this.mediaQuery.addEventListener) {
      this.mediaQuery.addEventListener(
        "change",
        this.handleSystemChange
      );
    } else if (this.mediaQuery.addListener) {
      this.mediaQuery.addListener(
        this.handleSystemChange
      );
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
      if (this.mediaQuery.removeEventListener) {
        this.mediaQuery.removeEventListener(
          "change",
          this.handleSystemChange
        );
      } else if (this.mediaQuery.removeListener) {
        this.mediaQuery.removeListener(
          this.handleSystemChange
        );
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
