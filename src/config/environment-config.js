
/*
 * Mehrdad Moshtaqi Website
 * Environment Configuration
 * Version: 1.0.2
 *
 * Provides environment configuration and runtime detection.
 *
 * Responsibilities:
 * - Configure astronomical season detection.
 * - Configure astronomical day/night detection.
 * - Configure UI theme preferences independently.
 * - Detect browser capabilities and runtime conditions.
 * - Respect reduced-motion and reduced-data preferences.
 * - Provide safe defaults when browser APIs are unavailable.
 */

const DEFAULT_ENVIRONMENT_CONFIG = {
  season: {
    enabled: true,
    mode: "astronomical",
    supportedSeasons: [
      "spring",
      "summer",
      "autumn",
      "winter"
    ],
    defaultSeason: "spring",
    refreshOnVisibilityChange: true
  },

  dayNight: {
    enabled: true,
    mode: "astronomical",
    locationSource: "geolocation",
    requestPermissionAutomatically: false,
    allowManualOverride: true,
    defaultValue: "unknown"
  },

  theme: {
    enabled: true,
    defaultPreference: "auto",
    supportedPreferences: [
      "auto",
      "light",
      "dark"
    ],
    followSystemPreference: true
  }
};

const VALID_SEASONS = new Set([
  "spring",
  "summer",
  "autumn",
  "winter"
]);

const VALID_THEME_PREFERENCES = new Set([
  "auto",
  "light",
  "dark"
]);

const VALID_DAY_NIGHT_VALUES = new Set([
  "day",
  "night",
  "unknown"
]);

const VALID_ENVIRONMENT_MODES = new Set([
  "astronomical",
  "manual"
]);

const DANGEROUS_KEYS = new Set([
  "__proto__",
  "prototype",
  "constructor"
]);

const isPlainObject = (value) => {
  if (
    value === null ||
    typeof value !== "object"
  ) {
    return false;
  }

  const prototype = Object.getPrototypeOf(value);

  return (
    prototype === Object.prototype ||
    prototype === null
  );
};

/**
 * Validates JSON-compatible configuration data.
 *
 * Rejects:
 * - undefined
 * - functions
 * - symbols
 * - BigInt
 * - NaN and Infinity
 * - circular references
 * - accessors
 * - non-plain objects
 * - dangerous property names
 *
 * @param {*} value
 * @param {WeakSet} ancestors
 * @returns {boolean}
 */
const validateConfigValue = (
  value,
  ancestors = new WeakSet()
) => {
  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "boolean"
  ) {
    return true;
  }

  if (typeof value === "number") {
    return Number.isFinite(value);
  }

  if (
    typeof value !== "object" ||
    value === null
  ) {
    return false;
  }

  if (ancestors.has(value)) {
    return false;
  }

  const isArray = Array.isArray(value);

  if (!isArray && !isPlainObject(value)) {
    return false;
  }

  ancestors.add(value);

  try {
    const ownKeys = Reflect.ownKeys(value);

    if (isArray) {
      if (
        ownKeys.some(
          (key) => typeof key === "symbol"
        )
      ) {
        return false;
      }

      for (const key of ownKeys) {
        if (key === "length") {
          continue;
        }

        if (!/^(0|[1-9]\d*)$/.test(key)) {
          return false;
        }

        const descriptor =
          Object.getOwnPropertyDescriptor(value, key);

        if (
          !descriptor ||
          !Object.prototype.hasOwnProperty.call(
            descriptor,
            "value"
          )
        ) {
          return false;
        }

        if (
          !validateConfigValue(
            descriptor.value,
            ancestors
          )
        ) {
          return false;
        }
      }

      return true;
    }

    for (const key of ownKeys) {
      if (typeof key !== "string") {
        return false;
      }

      if (DANGEROUS_KEYS.has(key)) {
        return false;
      }

      const descriptor =
        Object.getOwnPropertyDescriptor(value, key);

      if (
        !descriptor ||
        !Object.prototype.hasOwnProperty.call(
          descriptor,
          "value"
        )
      ) {
        return false;
      }

      if (
        !validateConfigValue(
          descriptor.value,
          ancestors
        )
      ) {
        return false;
      }
    }

    return true;
  } finally {
    ancestors.delete(value);
  }
};

/**
 * Deep-clones validated JSON-compatible data.
 *
 * Null-prototype objects prevent prototype pollution.
 *
 * @param {*} value
 * @returns {*}
 */
const cloneObject = (value) => {
  if (!validateConfigValue(value)) {
    throw new TypeError(
      "Invalid environment configuration data."
    );
  }

  if (Array.isArray(value)) {
    return value.map(cloneObject);
  }

  if (!isPlainObject(value)) {
    return value;
  }

  const result = Object.create(null);

  for (const key of Object.keys(value)) {
    const descriptor =
      Object.getOwnPropertyDescriptor(value, key);

    Object.defineProperty(result, key, {
      value: cloneObject(descriptor.value),
      enumerable: true,
      configurable: false,
      writable: true
    });
  }

  return result;
};

const deepFreeze = (value, seen = new WeakSet()) => {
  if (
    value === null ||
    typeof value !== "object" ||
    seen.has(value)
  ) {
    return value;
  }

  seen.add(value);

  for (const key of Reflect.ownKeys(value)) {
    deepFreeze(value[key], seen);
  }

  return Object.freeze(value);
};

/**
 * Safely merges configuration objects.
 *
 * Invalid overrides are rejected rather than silently
 * executing getters or accepting unsafe object values.
 *
 * @param {Object} defaults
 * @param {Object} overrides
 * @returns {Object}
 */
const mergeObjects = (defaults, overrides) => {
  const result = cloneObject(defaults);

  if (overrides === undefined) {
    return result;
  }

  if (!isPlainObject(overrides)) {
    throw new TypeError(
      "Environment configuration overrides must be a plain object."
    );
  }

  if (!validateConfigValue(overrides)) {
    throw new TypeError(
      "Environment configuration contains invalid values."
    );
  }

  for (const key of Object.keys(overrides)) {
    const descriptor =
      Object.getOwnPropertyDescriptor(overrides, key);

    const overrideValue = descriptor.value;

    const defaultValue = result[key];

    if (
      isPlainObject(defaultValue) &&
      isPlainObject(overrideValue)
    ) {
      result[key] = mergeObjects(
        defaultValue,
        overrideValue
      );

      continue;
    }

    result[key] = cloneObject(overrideValue);
  }

  return result;
};

const normalizeSeasonConfig = (input) => {
  const season = isPlainObject(input)
    ? cloneObject(input)
    : cloneObject(DEFAULT_ENVIRONMENT_CONFIG.season);

  if (typeof season.enabled !== "boolean") {
    season.enabled = true;
  }

  if (
    !VALID_ENVIRONMENT_MODES.has(season.mode)
  ) {
    season.mode = "astronomical";
  }

  if (!Array.isArray(season.supportedSeasons)) {
    season.supportedSeasons = [
      ...DEFAULT_ENVIRONMENT_CONFIG.season.supportedSeasons
    ];
  } else {
    season.supportedSeasons = [
      ...new Set(
        season.supportedSeasons.filter(
          (item) => VALID_SEASONS.has(item)
        )
      )
    ];
  }

  if (season.supportedSeasons.length === 0) {
    season.supportedSeasons = [
      ...DEFAULT_ENVIRONMENT_CONFIG.season.supportedSeasons
    ];
  }

  if (!VALID_SEASONS.has(season.defaultSeason)) {
    season.defaultSeason = "spring";
  }

  if (
    !season.supportedSeasons.includes(
      season.defaultSeason
    )
  ) {
    season.defaultSeason = season.supportedSeasons[0];
  }

  if (
    typeof season.refreshOnVisibilityChange !== "boolean"
  ) {
    season.refreshOnVisibilityChange = true;
  }

  return season;
};

const normalizeDayNightConfig = (input) => {
  const dayNight = isPlainObject(input)
    ? cloneObject(input)
    : cloneObject(DEFAULT_ENVIRONMENT_CONFIG.dayNight);

  if (typeof dayNight.enabled !== "boolean") {
    dayNight.enabled = true;
  }

  if (
    !VALID_ENVIRONMENT_MODES.has(dayNight.mode)
  ) {
    dayNight.mode = "astronomical";
  }

  if (dayNight.locationSource !== "geolocation") {
    dayNight.locationSource = "geolocation";
  }

  if (
    typeof dayNight.requestPermissionAutomatically !== "boolean"
  ) {
    dayNight.requestPermissionAutomatically = false;
  }

  if (
    typeof dayNight.allowManualOverride !== "boolean"
  ) {
    dayNight.allowManualOverride = true;
  }

  if (
    !VALID_DAY_NIGHT_VALUES.has(dayNight.defaultValue)
  ) {
    dayNight.defaultValue = "unknown";
  }

  return dayNight;
};

const normalizeThemeConfig = (input) => {
  const theme = isPlainObject(input)
    ? cloneObject(input)
    : cloneObject(DEFAULT_ENVIRONMENT_CONFIG.theme);

  if (typeof theme.enabled !== "boolean") {
    theme.enabled = true;
  }

  if (!Array.isArray(theme.supportedPreferences)) {
    theme.supportedPreferences = [
      ...DEFAULT_ENVIRONMENT_CONFIG.theme.supportedPreferences
    ];
  } else {
    theme.supportedPreferences = [
      ...new Set(
        theme.supportedPreferences.filter(
          (item) => VALID_THEME_PREFERENCES.has(item)
        )
      )
    ];
  }

  if (theme.supportedPreferences.length === 0) {
    theme.supportedPreferences = [
      ...DEFAULT_ENVIRONMENT_CONFIG.theme.supportedPreferences
    ];
  }

  if (
    !VALID_THEME_PREFERENCES.has(
      theme.defaultPreference
    )
  ) {
    theme.defaultPreference = "auto";
  }

  if (
    !theme.supportedPreferences.includes(
      theme.defaultPreference
    )
  ) {
    theme.defaultPreference =
      theme.supportedPreferences.includes("auto")
        ? "auto"
        : theme.supportedPreferences[0];
  }

  if (typeof theme.followSystemPreference !== "boolean") {
    theme.followSystemPreference = true;
  }

  return theme;
};

/**
 * Creates a normalized environment configuration.
 *
 * @param {Object} siteConfig
 * @returns {Readonly<Object>}
 */
export const getEnvironmentConfig = (siteConfig = {}) => {
  if (!isPlainObject(siteConfig)) {
    throw new TypeError(
      "Site configuration must be a plain object."
    );
  }

  if (!validateConfigValue(siteConfig)) {
    throw new TypeError(
      "Site configuration contains invalid values."
    );
  }

  const environmentOverrides = siteConfig.environment;

  const merged = mergeObjects(
    DEFAULT_ENVIRONMENT_CONFIG,
    environmentOverrides
  );

  const config = {
    season: normalizeSeasonConfig(merged.season),
    dayNight: normalizeDayNightConfig(merged.dayNight),
    theme: normalizeThemeConfig(merged.theme)
  };

  return deepFreeze(config);
};

/**
 * Detects browser runtime capabilities.
 *
 * Does not request geolocation permission
 * or access the user's location.
 *
 * @returns {Readonly<Object>}
 */
export const getRuntimeEnvironment = () => {
  const hasWindow =
    typeof window !== "undefined";

  const hasDocument =
    typeof document !== "undefined";

  const navigatorObject =
    typeof navigator !== "undefined"
      ? navigator
      : null;

  const mediaQuery = (query) => {
    if (
      !hasWindow ||
      typeof window.matchMedia !== "function"
    ) {
      return null;
    }

    try {
      return window.matchMedia(query).matches;
    } catch {
      return null;
    }
  };

  let connection = null;

  if (navigatorObject) {
    connection =
      navigatorObject.connection ||
      navigatorObject.mozConnection ||
      navigatorObject.webkitConnection ||
      null;
  }

  const darkPreference = mediaQuery(
    "(prefers-color-scheme: dark)"
  );

  const lightPreference = mediaQuery(
    "(prefers-color-scheme: light)"
  );

  const runtime = {
    platform: hasWindow ? "browser" : "server",

    online: navigatorObject
      ? navigatorObject.onLine !== false
      : null,

    language: navigatorObject?.language || null,

    languages: Array.isArray(navigatorObject?.languages)
      ? [...navigatorObject.languages]
      : [],

    visibilityState: hasDocument
      ? document.visibilityState
      : "unknown",

    reducedMotion: mediaQuery(
      "(prefers-reduced-motion: reduce)"
    ),

    reducedData: connection
      ? connection.saveData === true
      : null,

    colorScheme:
      darkPreference === true
        ? "dark"
        : lightPreference === true
          ? "light"
          : "unknown",

    geolocationAvailable: Boolean(
      navigatorObject?.geolocation
    ),

    serviceWorkerAvailable: Boolean(
      navigatorObject?.serviceWorker
    ),

    localStorageAvailable: false
  };

  if (hasWindow) {
    try {
      const storage = window.localStorage;
      const testKey = "__mm_storage_test__";

      storage.setItem(testKey, "1");
      storage.removeItem(testKey);

      runtime.localStorageAvailable = true;
    } catch {
      runtime.localStorageAvailable = false;
    }
  }

  return deepFreeze(runtime);
};

/**
 * Resolves the effective UI theme.
 *
 * Never uses UI theme as astronomical day/night data.
 *
 * @param {string} preference
 * @param {Object} runtime
 * @param {Object} config
 * @returns {"light"|"dark"}
 */
export const resolveThemePreference = (
  preference,
  runtime = getRuntimeEnvironment(),
  config = getEnvironmentConfig()
) => {
  const themeConfig = config.theme;

  if (!themeConfig.enabled) {
    return "light";
  }

  const supportedPreferences =
    themeConfig.supportedPreferences;

  const normalizedPreference =
    VALID_THEME_PREFERENCES.has(preference) &&
    supportedPreferences.includes(preference)
      ? preference
      : themeConfig.defaultPreference;

  if (normalizedPreference === "light") {
    return "light";
  }

  if (normalizedPreference === "dark") {
    return "dark";
  }

  if (
    themeConfig.followSystemPreference &&
    (
      runtime.colorScheme === "light" ||
      runtime.colorScheme === "dark"
    )
  ) {
    return runtime.colorScheme;
  }

  return "light";
};

/**
 * Checks whether a season value is supported.
 *
 * @param {string} season
 * @param {Object} config
 * @returns {boolean}
 */
export const isSupportedSeason = (
  season,
  config = getEnvironmentConfig()
) => {
  return (
    typeof season === "string" &&
    config.season.supportedSeasons.includes(season)
  );
};

/**
 * Checks whether a theme preference is supported.
 *
 * @param {string} preference
 * @param {Object} config
 * @returns {boolean}
 */
export const isSupportedThemePreference = (
  preference,
  config = getEnvironmentConfig()
) => {
  return (
    typeof preference === "string" &&
    config.theme.supportedPreferences.includes(preference)
  );
};

/**
 * Returns the default environment configuration.
 *
 * @returns {Readonly<Object>}
 */
export const getDefaultEnvironmentConfig = () => {
  return deepFreeze(
    cloneObject(DEFAULT_ENVIRONMENT_CONFIG)
  );
};

export default getEnvironmentConfig;
