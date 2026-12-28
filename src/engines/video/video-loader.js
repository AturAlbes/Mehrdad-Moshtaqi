/*
 * Mehrdad Moshtaqi Website
 * Video Loader
 * Version: 1.0.0
 *
 * Provides video format detection, loading strategy selection, playback
 * settings resolution, preload descriptor construction, and fallback logic.
 * Does not load videos and does not manipulate the DOM.
 *
 * Features:
 * - Browser format support detection via canPlayType.
 * - Explicit codec specification for accurate detection.
 * - Supported format list resolution from source formats.
 * - Best format selection based on browser support and source priority.
 * - Fallback format resolution.
 * - Loading strategy resolution (eager vs lazy) per slot.
 * - Playback settings (autoplay, loop, muted, preload) per slot.
 * - Poster support from source poster field.
 * - Support cache for repeated format checks.
 * - Safe null returns for invalid inputs and missing support.
 */

import { APP_CONFIG } from "../../config/app-config.js";
import { isObject, isNonEmptyString, isArray } from "../../utilities/validation-utils.js";

const SUPPORT_PROBES = {
  webm: "video/webm; codecs=vp9",
  mp4: "video/mp4; codecs=avc1.42E01E",
  mov: "video/quicktime",
  avi: "video/x-msvideo",
  mkv: "video/x-matroska",
};

const MIME_FALLBACK = {
  webm: "video/webm",
  mp4: "video/mp4",
  mov: "video/quicktime",
};

const supportCache = new Map();

const HERO_KEYWORD = "hero";
const DEFAULT_PRELOAD = "metadata";

function isValidFormat(format) {
  return typeof format === "string" && format.length > 0;
}

function getProbeString(format) {
  if (!isValidFormat(format)) {
    return null;
  }
  const key = format.toLowerCase();
  if (SUPPORT_PROBES[key]) {
    return SUPPORT_PROBES[key];
  }
  if (MIME_FALLBACK[key]) {
    return MIME_FALLBACK[key];
  }
  return `video/${key}`;
}

function isHeroSlot(slotName) {
  if (!isNonEmptyString(slotName)) {
    return false;
  }
  return slotName.toLowerCase().includes(HERO_KEYWORD);
}

export function getMimeType(format) {
  if (!isValidFormat(format)) {
    return null;
  }
  const key = format.toLowerCase();
  if (MIME_FALLBACK[key]) {
    return MIME_FALLBACK[key];
  }
  return `video/${key}`;
}

export function checkFormatSupport(format) {
  if (!isValidFormat(format)) {
    return false;
  }

  const key = format.toLowerCase();
  if (supportCache.has(key)) {
    return supportCache.get(key);
  }

  const probe = getProbeString(format);
  if (!probe) {
    supportCache.set(key, false);
    return false;
  }

  let result = false;
  try {
    const video = document.createElement("video");
    const support = video.canPlayType(probe);
    result = support === "probably" || support === "maybe";
  } catch (error) {
    result = false;
  }

  supportCache.set(key, result);
  return result;
}

export function getSupportedFormats(source) {
  if (!isObject(source) || !isArray(source.formats) || source.formats.length === 0) {
    return [];
  }

  const supported = [];

  for (const entry of source.formats) {
    if (!isObject(entry) || !isNonEmptyString(entry.format)) {
      continue;
    }
    if (checkFormatSupport(entry.format)) {
      supported.push(entry);
    }
  }

  return supported;
}

export function getBestFormat(source) {
  if (!isObject(source)) {
    return null;
  }

  const supported = getSupportedFormats(source);
  if (supported.length === 0) {
    return null;
  }

  const preferred = source.preferredFormat;
  if (preferred) {
    const preferredEntry = supported.find((entry) => entry.format === preferred);
    if (preferredEntry) {
      return preferredEntry;
    }
  }

  return supported[0];
}

export function getFallbackEntry(source) {
  if (!isObject(source)) {
    return null;
  }

  const supported = getSupportedFormats(source);
  if (supported.length === 0) {
    return null;
  }

  return supported[supported.length - 1];
}

export function getLoadingStrategy(slotName) {
  if (isHeroSlot(slotName)) {
    return "eager";
  }
  return "lazy";
}

export function getPlaybackSettings(slotName) {
  const isHero = isHeroSlot(slotName);

  return {
    autoplay: isHero,
    loop: isHero,
    muted: true,
    preload: DEFAULT_PRELOAD,
  };
}

export function getPosterUrl(source) {
  if (!isObject(source)) {
    return null;
  }
  if (isNonEmptyString(source.poster)) {
    return source.poster;
  }
  return null;
}

export function getConfiguredVideoFormats() {
  return APP_CONFIG.media.videos.formats.slice();
}

export function clearSupportCache() {
  supportCache.clear();
}
