/*
 * Mehrdad Moshtaqi Website
 * Application Configuration
 * Version: 1.0.0
 *
 * Provides technical and behavioral configuration for the application.
 * Contains no displayable content - only technical settings.
 *
 * Features:
 * - Site identity metadata for internal logging and debugging.
 * - Supported languages with fallback behavior.
 * - Language direction mapping (RTL/LTR).
 * - Astronomical season detection configuration.
 * - System-based theme detection with manual override support.
 * - Supported media formats per media type.
 * - Performance optimization toggles.
 * - Cache TTL values for various data categories.
 * - API client timeout and retry settings.
 */

export const APP_CONFIG = {
  site: {
    name: "Mehrdad Moshtaqi",
    organization: "For Mehrdad Moshtaqi",
  },

  language: {
    supported: ["fa", "en"],
    fallback: "en",
    direction: {
      fa: "rtl",
      en: "ltr",
    },
  },

  environment: {
    season: {
      detection: "astronomical",
      hemisphere: "northern",
      fallback: "last-known",
      refreshInterval: 3600000,
    },
    theme: {
      detection: "system",
      manualOverride: true,
      fallback: "day",
    },
  },

  media: {
    image: {
      formats: ["avif", "webp", "jpeg", "png"],
      preferred: "avif",
    },
    audio: {
      formats: ["opus", "mp3", "ogg"],
      preferred: "opus",
    },
    video: {
      formats: ["webm", "mp4"],
      preferred: "webm",
    },
  },

  performance: {
    lazyLoading: true,
    preloadHero: true,
    decodingAsync: true,
    aspectRatioReserve: true,
  },

  cache: {
    manifestTTL: 3600000,
    seasonTTL: 86400000,
    contentTTL: 3600000,
    apiTTL: 300000,
  },

  api: {
    timeout: 5000,
    retryAttempts: 2,
    retryDelay: 1000,
  },
};

export function getSupportedLanguages() {
  return APP_CONFIG.language.supported.slice();
}

export function getFallbackLanguage() {
  return APP_CONFIG.language.fallback;
}

export function getDirectionForLanguage(language) {
  return APP_CONFIG.language.direction[language] || null;
}

export function isLanguageSupported(language) {
  return APP_CONFIG.language.supported.includes(language);
}

export function getSupportedImageFormats() {
  return APP_CONFIG.media.image.formats.slice();
}

export function getSupportedAudioFormats() {
  return APP_CONFIG.media.audio.formats.slice();
}

export function getSupportedVideoFormats() {
  return APP_CONFIG.media.video.formats.slice();
}

export function getPreferredFormat(mediaType) {
  const config = APP_CONFIG.media[mediaType];
  return config ? config.preferred : null;
}
