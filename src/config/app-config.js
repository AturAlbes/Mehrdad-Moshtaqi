
/*
 * Mehrdad Moshtaqi Website
 * Application Configuration
 * Version: 1.0.0
 *
 * Central application configuration.
 *
 * Responsibilities:
 * - Validate and normalize site configuration.
 * - Resolve application settings.
 * - Integrate environment configuration.
 * - Provide centralized paths and endpoints.
 * - Keep configuration immutable.
 */

import {
  getEnvironmentConfig
} from "./environment-config.js";

const DEFAULT_APP_CONFIG = {
  schemaVersion: 1,

  site: {
    id: "mehrdad-moshtaqi",
    name: "Mehrdad Moshtaqi",
    owner: "Mehrdad Moshtaqi",
    version: "1.0.0",
    description: "",
    defaultPage: "home"
  },

  localization: {
    defaultLocale: "fa",
    supportedLocales: [
      "fa",
      "en"
    ],
    fallbackLocale: "fa",

    direction: {
      fa: "rtl",
      en: "ltr"
    },

    contentRoot: "/content",
    sharedContentRoot: "/content/shared"
  },

  structure: {
    categories: [
      {
        id: "memorial",
        enabled: true
      },
      {
        id: "arts",
        enabled: true
      },
      {
        id: "aturpat",
        enabled: true
      },
      {
        id: "extensions",
        enabled: true
      }
    ],

    pages: {
      home: {
        enabled: true,
        path: "/"
      },

      internal: {
        enabled: true,
        basePath: "/"
      }
    }
  },

  environment: {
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
  },

  media: {
    enabled: true,
    manifest: "/content/shared/media-manifest.json",
    defaultStrategy: "automatic",

    image: {
      enabled: true,
      lazyLoading: true,
      asyncDecoding: true,
      formats: [
        "image/avif",
        "image/webp",
        "image/jpeg"
      ]
    },

    video: {
      enabled: true,
      autoplay: false,
      mutedByDefault: true,
      playsInline: true,
      preload: "none",
      formats: [
        "video/webm",
        "video/mp4"
      ]
    },

    audio: {
      enabled: true,
      autoplay: false,
      preload: "none",
      formats: [
        "audio/ogg",
        "audio/mpeg"
      ]
    }
  },

  audio: {
    enabled: true,
    defaultEnabled: false,
    requireUserGesture: true,
    rememberUserPreference: true
  },

  routing: {
    enabled: true,
    defaultRoute: "home",
    notFoundRoute: "not-found",
    useHistoryAPI: true,
    scrollToTopOnNavigation: true
  },

  storage: {
    enabled: true,
    prefix: "mehrdad-moshtaqi",

    keys: {
      locale: "locale",
      themePreference: "theme-preference",
      audioEnabled: "audio-enabled",
      dayNightOverride: "day-night-override"
    }
  },

  api: {
    baseUrl: "/api",

    endpoints: {
      settings: "/settings",
      seasons: "/seasons",
      media: "/media"
    },

    timeout: 10000,

    retry: {
      enabled: true,
      maxAttempts: 2,
      delay: 1000
    }
  },

  performance: {
    lazyLoadImages: true,
    lazyLoadVideos: true,
    preloadAudio: false,
    preloadNonCriticalAssets: false,
    useCache: true
  },

  accessibility: {
    respectReducedMotion: true,
    respectReducedData: true,
    keyboardNavigation: true
  },

  development: {
    debug: false,
    showErrorDetails: false,
    logLevel: "error"
  }
};

const DANGEROUS_KEYS = new Set([
  "__proto__",
  "prototype",
  "constructor"
]);

const VALID_LOG_LEVELS = new Set([
  "silent",
  "error",
  "warn",
  "info",
  "debug"
]);

const VALID_PRELOAD_VALUES = new Set([
  "none",
  "metadata",
  "auto"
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
 * Rejects accessors, symbols, circular references,
 * unsupported object types and unsafe property names.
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
    const keys = Reflect.ownKeys(value);

    if (isArray) {
      for (const key of keys) {
        if (key === "length") {
          continue;
        }

        if (
          typeof key !== "string" ||
          !/^(0|[1-9]\d*)$/.test(key)
        ) {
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

    for (const key of keys) {
      if (
        typeof key !== "string" ||
        DANGEROUS_KEYS.has(key)
      ) {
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

const cloneConfig = (value) => {
  if (!validateConfigValue(value)) {
    throw new TypeError(
      "Invalid application configuration data."
    );
  }

  if (Array.isArray(value)) {
    return value.map(cloneConfig);
  }

  if (!isPlainObject(value)) {
    return value;
  }

  const result = Object.create(null);

  for (const key of Object.keys(value)) {
    const descriptor =
      Object.getOwnPropertyDescriptor(value, key);

    Object.defineProperty(result, key, {
      value: cloneConfig(descriptor.value),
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

const mergeConfig = (defaults, overrides) => {
  const result = cloneConfig(defaults);

  if (overrides === undefined) {
    return result;
  }

  if (!isPlainObject(overrides)) {
    throw new TypeError(
      "Application configuration must be a plain object."
    );
  }

  if (!validateConfigValue(overrides)) {
    throw new TypeError(
      "Application configuration contains invalid values."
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
      result[key] = mergeConfig(
        defaultValue,
        overrideValue
      );

      continue;
    }

    result[key] = cloneConfig(overrideValue);
  }

  return result;
};

const normalizeLocale = (locale) => {
  if (typeof locale !== "string") {
    return null;
  }

  const normalized = locale.trim().toLowerCase();

  if (!/^[a-z]{2}(?:-[a-z]{2})?$/.test(normalized)) {
    return null;
  }

  return normalized;
};

const normalizeLocalization = (config) => {
  const localization = config.localization;

  localization.supportedLocales = [
    ...new Set(
      localization.supportedLocales
        .map(normalizeLocale)
        .filter(Boolean)
    )
  ];

  if (localization.supportedLocales.length === 0) {
    localization.supportedLocales = [
      "fa",
      "en"
    ];
  }

  const defaultLocale =
    normalizeLocale(localization.defaultLocale);

  localization.defaultLocale =
    localization.supportedLocales.includes(defaultLocale)
      ? defaultLocale
      : localization.supportedLocales[0];

  const fallbackLocale =
    normalizeLocale(localization.fallbackLocale);

  localization.fallbackLocale =
    localization.supportedLocales.includes(fallbackLocale)
      ? fallbackLocale
      : localization.defaultLocale;

  if (!isPlainObject(localization.direction)) {
    localization.direction = Object.create(null);
  }

  for (const locale of localization.supportedLocales) {
    if (
      localization.direction[locale] !== "rtl" &&
      localization.direction[locale] !== "ltr"
    ) {
      localization.direction[locale] =
        locale === "fa" ? "rtl" : "ltr";
    }
  }

  return localization;
};

const normalizeCategories = (config) => {
  const categories = config.structure.categories;

  if (!Array.isArray(categories)) {
    throw new TypeError(
      "Structure categories must be an array."
    );
  }

  const ids = new Set();

  config.structure.categories = categories
    .filter((category) => {
      if (
        !isPlainObject(category) ||
        typeof category.id !== "string" ||
        !/^[a-z0-9-]+$/.test(category.id)
      ) {
        return false;
      }

      if (ids.has(category.id)) {
        return false;
      }

      ids.add(category.id);

      return true;
    })
    .map((category) => ({
      id: category.id,
      enabled: category.enabled !== false
    }));

  if (config.structure.categories.length === 0) {
    throw new TypeError(
      "At least one valid category is required."
    );
  }
};

const normalizeMediaConfig = (config) => {
  const media = config.media;

  if (
    !VALID_PRELOAD_VALUES.has(media.video.preload)
  ) {
    media.video.preload = "none";
  }

  if (
    !VALID_PRELOAD_VALUES.has(media.audio.preload)
  ) {
    media.audio.preload = "none";
  }

  if (!Array.isArray(media.image.formats)) {
    media.image.formats = [
      "image/avif",
      "image/webp",
      "image/jpeg"
    ];
  }

  if (!Array.isArray(media.video.formats)) {
    media.video.formats = [
      "video/webm",
      "video/mp4"
    ];
  }

  if (!Array.isArray(media.audio.formats)) {
    media.audio.formats = [
      "audio/ogg",
      "audio/mpeg"
    ];
  }
};

const normalizeApiConfig = (config) => {
  const api = config.api;

  if (
    typeof api.timeout !== "number" ||
    !Number.isFinite(api.timeout) ||
    api.timeout < 0
  ) {
    api.timeout = 10000;
  }

  if (
    typeof api.retry.maxAttempts !== "number" ||
    !Number.isInteger(api.retry.maxAttempts) ||
    api.retry.maxAttempts < 0
  ) {
    api.retry.maxAttempts = 2;
  }

  if (
    typeof api.retry.delay !== "number" ||
    !Number.isFinite(api.retry.delay) ||
    api.retry.delay < 0
  ) {
    api.retry.delay = 1000;
  }
};

const normalizeDevelopmentConfig = (config) => {
  if (
    !VALID_LOG_LEVELS.has(config.development.logLevel)
  ) {
    config.development.logLevel = "error";
  }
};

/**
 * Creates the final application configuration.
 *
 * @param {Object} siteConfig
 * @returns {Readonly<Object>}
 */
export const createAppConfig = (siteConfig = {}) => {
  const config = mergeConfig(
    DEFAULT_APP_CONFIG,
    siteConfig
  );

  normalizeLocalization(config);
  normalizeCategories(config);
  normalizeMediaConfig(config);
  normalizeApiConfig(config);
  normalizeDevelopmentConfig(config);

  config.environment = getEnvironmentConfig(config);

  return deepFreeze(config);
};

/**
 * Returns the default application configuration.
 *
 * @returns {Readonly<Object>}
 */
export const getDefaultAppConfig = () => {
  return createAppConfig(
    cloneConfig(DEFAULT_APP_CONFIG)
  );
};

/**
 * Returns the default locale.
 *
 * @param {Object} config
 * @returns {string}
 */
export const getDefaultLocale = (
  config = getDefaultAppConfig()
) => {
  return config.localization.defaultLocale;
};

/**
 * Resolves a supported locale.
 *
 * @param {string} locale
 * @param {Object} config
 * @returns {string}
 */
export const resolveLocale = (
  locale,
  config = getDefaultAppConfig()
) => {
  const normalized = normalizeLocale(locale);

  if (
    normalized &&
    config.localization.supportedLocales.includes(normalized)
  ) {
    return normalized;
  }

  const baseLocale = normalized?.split("-")[0];

  if (
    baseLocale &&
    config.localization.supportedLocales.includes(baseLocale)
  ) {
    return baseLocale;
  }

  return config.localization.fallbackLocale;
};

/**
 * Returns text direction for a locale.
 *
 * @param {string} locale
 * @param {Object} config
 * @returns {"rtl"|"ltr"}
 */
export const getTextDirection = (
  locale,
  config = getDefaultAppConfig()
) => {
  const resolvedLocale = resolveLocale(locale, config);

  return config.localization.direction[resolvedLocale];
};

/**
 * Builds a complete API endpoint URL.
 *
 * @param {string} endpoint
 * @param {Object} config
 * @returns {string}
 */
export const getApiEndpoint = (
  endpoint,
  config = getDefaultAppConfig()
) => {
  if (typeof endpoint !== "string") {
    throw new TypeError(
      "API endpoint must be a string."
    );
  }

  const normalizedEndpoint = endpoint.replace(/^\/+/, "");

  if (
    normalizedEndpoint.includes("..") ||
    normalizedEndpoint.includes("?") ||
    normalizedEndpoint.includes("#")
  ) {
    throw new TypeError(
      "Invalid API endpoint."
    );
  }

  const baseUrl = config.api.baseUrl.replace(/\/+$/, "");

  return `${baseUrl}/${normalizedEndpoint}`;
};

/**
 * Returns the default application configuration.
 *
 * @returns {Readonly<Object>}
 */
export const getAppConfig = createAppConfig;

export default createAppConfig;
