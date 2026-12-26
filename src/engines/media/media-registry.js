/*
 * Mehrdad Moshtaqi Website
 * Media Registry
 * Version: 1.0.0
 *
 * Loads, validates, and serves the media manifest. Discovers available
 * media versions per slot, season, and theme on demand, with caching.
 *
 * Features:
 * - Manifest loading via API Client with caching.
 * - Structural validation of manifest and slot definitions.
 * - Lazy version discovery per slot, season, and theme.
 * - Automatic format detection across configured extensions.
 * - Version cache with configurable TTL.
 * - Cache invalidation per slot or globally.
 * - Numeric version formatting with zero-padding for single digits.
 * - Safe handling of missing files, invalid data, and network failures.
 */

import { APP_CONFIG } from "../../config/app-config.js";
import { CONTENT } from "../../config/paths.js";
import { getJson } from "../../services/api-client.js";
import { get as cacheGet, set as cacheSet, remove as cacheRemove } from "../../services/cache-service.js";
import { reportError } from "../../core/error-handler.js";
import { hasRequiredKeys, isObject, isArray } from "../../utilities/validation-utils.js";

const ERROR_SOURCE = "media-registry";
const MANIFEST_URL = CONTENT.mediaManifest;
const MANIFEST_CACHE_KEY = "media-manifest";
const VERSION_CACHE_PREFIX = "media-versions";
const VERSION_CACHE_TTL_SECONDS = Math.floor(APP_CONFIG.cache.manifestTTL / 1000);
const MAX_VERSIONS = 999;
const REQUIRED_SLOT_KEYS = ["type", "path", "rotation"];
const REQUIRED_ROTATION_KEYS = ["enabled", "refreshThreshold", "timeGapSeconds", "pattern"];

let manifest = null;
let initialized = false;

function isValidManifest(data) {
  if (!isObject(data)) {
    return false;
  }
  if (!hasRequiredKeys(data, ["version", "slots"])) {
    return false;
  }
  if (!isObject(data.slots)) {
    return false;
  }
  for (const slotName of Object.keys(data.slots)) {
    const slot = data.slots[slotName];
    if (!isObject(slot)) {
      return false;
    }
    if (!hasRequiredKeys(slot, REQUIRED_SLOT_KEYS)) {
      return false;
    }
    if (!isObject(slot.rotation)) {
      return false;
    }
    if (!hasRequiredKeys(slot.rotation, REQUIRED_ROTATION_KEYS)) {
      return false;
    }
  }
  return true;
}

function getFormatsForType(type) {
  const config = APP_CONFIG.media[type];
  if (!config || !isArray(config.formats)) {
    return [];
  }
  return config.formats.slice();
}

function formatNumber(number) {
  if (number < 10) {
    return `0${number}`;
  }
  return String(number);
}

function buildName(pattern, theme, number) {
  return pattern
    .replace(/\{theme\}/g, theme)
    .replace(/\{n\}/g, formatNumber(number));
}

function buildUrl(basePath, season, theme, name, ext) {
  return `${basePath}/${season}/${theme}/${name}.${ext}`;
}

function buildVersionCacheKey(slotName, season, theme) {
  return `${VERSION_CACHE_PREFIX}:${slotName}:${season}:${theme}`;
}

async function fileExists(url) {
  try {
    const response = await fetch(url, { method: "HEAD" });
    return response.ok;
  } catch (error) {
    return false;
  }
}

async function probeFormatsForVersion(basePath, season, theme, name, formats) {
  const found = [];
  for (const ext of formats) {
    const url = buildUrl(basePath, season, theme, name, ext);
    const exists = await fileExists(url);
    if (exists) {
      found.push(ext);
    }
  }
  return found;
}

export async function init() {
  if (initialized) {
    return;
  }

  const cached = cacheGet(MANIFEST_CACHE_KEY);
  if (cached && isValidManifest(cached)) {
    manifest = cached;
    initialized = true;
    return;
  }

  const data = await getJson(MANIFEST_URL);

  if (!data) {
    reportError({
      level: "critical",
      source: ERROR_SOURCE,
      message: "Failed to load media manifest",
      code: "MEDIA_MANIFEST_LOAD_FAILED",
      details: { url: MANIFEST_URL },
    });
    initialized = true;
    return;
  }

  if (!isValidManifest(data)) {
    reportError({
      level: "critical",
      source: ERROR_SOURCE,
      message: "Media manifest has invalid structure",
      code: "MEDIA_MANIFEST_INVALID",
      details: { url: MANIFEST_URL },
    });
    initialized = true;
    return;
  }

  manifest = data;
  cacheSet(MANIFEST_CACHE_KEY, data, VERSION_CACHE_TTL_SECONDS);
  initialized = true;
}

export function destroy() {
  manifest = null;
  initialized = false;
}

export function getManifest() {
  return manifest;
}

export function getSlot(name) {
  if (!manifest || !manifest.slots) {
    return null;
  }
  if (typeof name !== "string" || name.length === 0) {
    return null;
  }
  return manifest.slots[name] || null;
}

export function hasSlot(name) {
  return getSlot(name) !== null;
}

export function listSlots() {
  if (!manifest || !manifest.slots) {
    return [];
  }
  return Object.keys(manifest.slots);
}

export function getCachedVersions(slotName, season, theme) {
  const cacheKey = buildVersionCacheKey(slotName, season, theme);
  return cacheGet(cacheKey);
}

export async function discoverVersions(slotName, season, theme) {
  const cacheKey = buildVersionCacheKey(slotName, season, theme);
  const cached = cacheGet(cacheKey);
  if (cached) {
    return cached;
  }

  const slot = getSlot(slotName);
  if (!slot) {
    reportError({
      level: "system",
      source: ERROR_SOURCE,
      message: `Slot "${slotName}" not found in manifest`,
      code: "MEDIA_SLOT_NOT_FOUND",
      details: { slotName },
    });
    return null;
  }

  const formats = getFormatsForType(slot.type);
  if (formats.length === 0) {
    reportError({
      level: "system",
      source: ERROR_SOURCE,
      message: `No formats configured for type "${slot.type}"`,
      code: "MEDIA_FORMATS_MISSING",
      details: { slotName, type: slot.type },
    });
    return null;
  }

  const versions = [];
  const foundFormatsSet = new Set();
  let number = 1;

  while (number <= MAX_VERSIONS) {
    const name = buildName(slot.rotation.pattern, theme, number);
    const versionFormats = await probeFormatsForVersion(
      slot.path,
      season,
      theme,
      name,
      formats
    );

    if (versionFormats.length === 0) {
      break;
    }

    versions.push(name);
    for (const ext of versionFormats) {
      foundFormatsSet.add(ext);
    }

    number += 1;
  }

  const result = {
    versions,
    formats: Array.from(foundFormatsSet),
  };

  cacheSet(cacheKey, result, VERSION_CACHE_TTL_SECONDS);
  return result;
}

export function clearVersionCache(slotName) {
  if (typeof slotName === "string" && slotName.length > 0) {
    const seasons = ["winter", "spring", "summer", "autumn"];
    const themes = ["day", "night"];
    for (const season of seasons) {
      for (const theme of themes) {
        cacheRemove(buildVersionCacheKey(slotName, season, theme));
      }
    }
    return;
  }

  const seasons = ["winter", "spring", "summer", "autumn"];
  const themes = ["day", "night"];
  const slots = listSlots();
  for (const slot of slots) {
    for (const season of seasons) {
      for (const theme of themes) {
        cacheRemove(buildVersionCacheKey(slot, season, theme));
      }
    }
  }
  cacheRemove(MANIFEST_CACHE_KEY);
}

export function isInitialized() {
  return initialized;
}
