/*
 * Mehrdad Moshtaqi Website
 * Media Source
 * Version: 1.0.0
 *
 * Provides a standardized media source structure used by all specialized
 * media engines. Handles source construction, validation, format selection,
 * and version index extraction.
 *
 * Features:
 * - Standardized source object creation from discovery results.
 * - Structural validation of source objects.
 * - Preferred format selection based on app configuration.
 * - Format lookup by name, support check, and full list access.
 * - Version index extraction from versioned file names.
 * - Safe error reporting for invalid inputs.
 * - Support for all media types (image, video, music, sounds).
 */

import { APP_CONFIG } from "../../config/app-config.js";
import { reportError } from "../../core/error-handler.js";
import {
  isValidSeason,
  isValidTheme,
  isValidMediaType,
  isNonEmptyString,
  isArray,
  isObject,
} from "../../utilities/validation-utils.js";

const ERROR_SOURCE = "media-source";

const VALID_TYPES = ["image", "video", "music", "sounds"];

function isSupportedType(type) {
  return VALID_TYPES.includes(type);
}

function isValidFormatsArray(formats) {
  if (!isArray(formats) || formats.length === 0) {
    return false;
  }
  for (const entry of formats) {
    if (!isObject(entry)) {
      return false;
    }
    if (!isNonEmptyString(entry.format) || !isNonEmptyString(entry.url)) {
      return false;
    }
  }
  return true;
}

export function extractVersionIndex(name) {
  if (typeof name !== "string" || name.length === 0) {
    return null;
  }
  const match = name.match(/(\d+)$/);
  if (!match) {
    return null;
  }
  const parsed = parseInt(match[1], 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return null;
  }
  return parsed;
}

export function validateSource(source) {
  if (!isObject(source)) {
    return false;
  }
  if (!isNonEmptyString(source.slot)) {
    return false;
  }
  if (!isSupportedType(source.type)) {
    return false;
  }
  if (!isValidSeason(source.season)) {
    return false;
  }
  if (!isValidTheme(source.theme)) {
    return false;
  }
  if (!isNonEmptyString(source.name)) {
    return false;
  }
  if (!isValidFormatsArray(source.formats)) {
    return false;
  }
  if (typeof source.versionIndex !== "number" || source.versionIndex <= 0) {
    return false;
  }
  if (typeof source.totalVersions !== "number" || source.totalVersions <= 0) {
    return false;
  }
  return true;
}

export function getPreferredFormat(source) {
  if (!isObject(source) || !isNonEmptyString(source.type)) {
    return null;
  }

  const config = APP_CONFIG.media[source.type];
  const preferred = config ? config.preferred : null;

  if (!isArray(source.formats) || source.formats.length === 0) {
    return null;
  }

  if (preferred) {
    const hasPreferred = source.formats.some((entry) => entry.format === preferred);
    if (hasPreferred) {
      return preferred;
    }
  }

  return source.formats[0].format || null;
}

export function getFormatByType(source, format) {
  if (!isObject(source) || !isArray(source.formats)) {
    return null;
  }
  if (!isNonEmptyString(format)) {
    return null;
  }
  const found = source.formats.find((entry) => entry.format === format);
  return found || null;
}

export function getSupportedFormats(source) {
  if (!isObject(source) || !isArray(source.formats)) {
    return [];
  }
  return source.formats.map((entry) => entry.format);
}

export function hasFormat(source, format) {
  if (!isNonEmptyString(format)) {
    return false;
  }
  return getFormatByType(source, format) !== null;
}

export function createSource(params) {
  if (!isObject(params)) {
    reportError({
      level: "system",
      source: ERROR_SOURCE,
      message: "createSource called with invalid params",
      code: "MEDIA_SOURCE_INVALID_PARAMS",
    });
    return null;
  }

  if (!isSupportedType(params.type)) {
    reportError({
      level: "system",
      source: ERROR_SOURCE,
      message: `Unsupported media type: ${params.type}`,
      code: "MEDIA_SOURCE_INVALID_TYPE",
      details: { type: params.type },
    });
    return null;
  }

  if (!isValidFormatsArray(params.formats)) {
    reportError({
      level: "system",
      source: ERROR_SOURCE,
      message: "Invalid or empty formats array",
      code: "MEDIA_SOURCE_NO_FORMATS",
      details: { slot: params.slot, type: params.type },
    });
    return null;
  }

  const versionIndex =
    typeof params.versionIndex === "number" && params.versionIndex > 0
      ? params.versionIndex
      : extractVersionIndex(params.name);

  if (!versionIndex) {
    reportError({
      level: "system",
      source: ERROR_SOURCE,
      message: "Unable to determine version index",
      code: "MEDIA_SOURCE_INVALID_VERSION",
      details: { name: params.name },
    });
    return null;
  }

  const totalVersions =
    typeof params.totalVersions === "number" && params.totalVersions > 0
      ? params.totalVersions
      : versionIndex;

  const source = {
    slot: params.slot,
    type: params.type,
    season: params.season,
    theme: params.theme,
    name: params.name,
    formats: params.formats.map((entry) => ({
      format: entry.format,
      url: entry.url,
    })),
    versionIndex,
    totalVersions,
    preferredFormat: null,
  };

  source.preferredFormat = getPreferredFormat(source);

  if (!validateSource(source)) {
    reportError({
      level: "system",
      source: ERROR_SOURCE,
      message: "Constructed source failed validation",
      code: "MEDIA_SOURCE_INVALID",
      details: { slot: source.slot, name: source.name },
    });
    return null;
  }

  return source;
}
