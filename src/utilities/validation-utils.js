/*
 * Mehrdad Moshtaqi Website
 * Validation Utilities
 * Version: 1.0.0
 *
 * Provides pure validation utilities for the application.
 * All functions are stateless and side-effect free.
 *
 * Features:
 * - Type checks (object, string, number, array, boolean, function).
 * - Value checks (non-empty string, positive number, finite number).
 * - URL validation for both absolute and relative paths.
 * - Email validation.
 * - JSON string validation.
 * - Domain validators (language, season, theme, media type).
 * - Required keys check for objects.
 * - Shape validation against a type map.
 */

const VALID_LANGUAGES = ["fa", "en"];
const VALID_SEASONS = ["winter", "spring", "summer", "autumn"];
const VALID_THEMES = ["day", "night"];
const VALID_MEDIA_TYPES = ["images", "videos", "music", "sounds"];

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function isString(value) {
  return typeof value === "string";
}

export function isNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

export function isArray(value) {
  return Array.isArray(value);
}

export function isBoolean(value) {
  return typeof value === "boolean";
}

export function isFunction(value) {
  return typeof value === "function";
}

export function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

export function isPositiveNumber(value) {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

export function isValidUrl(url) {
  if (typeof url !== "string" || url.length === 0) {
    return false;
  }

  const trimmed = url.trim();

  if (trimmed.startsWith("/")) {
    return true;
  }

  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    try {
      new URL(trimmed);
      return true;
    } catch (error) {
      return false;
    }
  }

  if (trimmed.startsWith("mailto:") || trimmed.startsWith("tel:")) {
    return true;
  }

  return false;
}

export function isValidEmail(email) {
  if (typeof email !== "string" || email.length === 0) {
    return false;
  }
  return EMAIL_PATTERN.test(email.trim());
}

export function isValidJson(string) {
  if (typeof string !== "string" || string.length === 0) {
    return false;
  }
  try {
    JSON.parse(string);
    return true;
  } catch (error) {
    return false;
  }
}

export function isValidLanguage(language) {
  return typeof language === "string" && VALID_LANGUAGES.includes(language);
}

export function isValidSeason(season) {
  return typeof season === "string" && VALID_SEASONS.includes(season);
}

export function isValidTheme(theme) {
  return typeof theme === "string" && VALID_THEMES.includes(theme);
}

export function isValidMediaType(type) {
  return typeof type === "string" && VALID_MEDIA_TYPES.includes(type);
}

export function hasRequiredKeys(object, keys) {
  if (!isObject(object)) {
    return false;
  }
  if (!isArray(keys)) {
    return false;
  }
  for (const key of keys) {
    if (typeof key !== "string") {
      return false;
    }
    if (!(key in object) || object[key] === undefined) {
      return false;
    }
  }
  return true;
}

function matchesType(value, typeName) {
  if (typeName === "string") {
    return typeof value === "string";
  }
  if (typeName === "number") {
    return typeof value === "number" && Number.isFinite(value);
  }
  if (typeName === "boolean") {
    return typeof value === "boolean";
  }
  if (typeName === "object") {
    return isObject(value);
  }
  if (typeName === "array") {
    return Array.isArray(value);
  }
  if (typeName === "function") {
    return typeof value === "function";
  }
  if (typeName === "any") {
    return true;
  }
  return false;
}

export function hasValidShape(object, shape) {
  if (!isObject(object)) {
    return false;
  }
  if (!isObject(shape)) {
    return false;
  }
  for (const key of Object.keys(shape)) {
    const expectedType = shape[key];
    if (!(key in object)) {
      return false;
    }
    if (!matchesType(object[key], expectedType)) {
      return false;
    }
  }
  return true;
}

export function getValidLanguages() {
  return VALID_LANGUAGES.slice();
}

export function getValidSeasons() {
  return VALID_SEASONS.slice();
}

export function getValidThemes() {
  return VALID_THEMES.slice();
}

export function getValidMediaTypes() {
  return VALID_MEDIA_TYPES.slice();
}
