/*
 * Mehrdad Moshtaqi Website
 * Image Loader
 * Version: 1.0.0
 *
 * Provides image format detection, loading strategy selection, preload link
 * construction, and fallback resolution. Does not load images and does not
 * manipulate the DOM. Component is responsible for actual loading and display.
 *
 * Features:
 * - Browser format support detection via data URI probes.
 * - Supported format list resolution from source formats.
 * - Best format selection based on browser support and source priority.
 * - Loading strategy resolution (eager vs lazy) per slot.
 * - Preload link descriptor construction for hero images.
 * - Fallback URL resolution based on format support.
 * - Safe null returns for invalid inputs and missing support.
 * - No image loading and no DOM manipulation.
 */

import { APP_CONFIG } from "../../config/app-config.js";
import { reportError } from "../../core/error-handler.js";
import { isObject, isNonEmptyString, isArray } from "../../utilities/validation-utils.js";

const ERROR_SOURCE = "image-loader";

const SUPPORT_PROBES = {
  avif: "data:image/avif;base64,AAAAIGZ0eXBhdmlmAAAAAGF2aWZtaWYxbWlhZk1BMUIAAADybWV0YQAAAAAAAAAoaGRscgAAAAAAAAAAcGljdAAAAAAAAAAAAAAAAGxpYmF2aWYAAAAADnBpdG0AAAAAAAEAAAAeaWxvYwAAAABEAAABAAEAAAABAAABGgAAAB0AAAAoaWluZgAAAAAAAQAAABppbmZlAgAAAAABAABhdjAxQ29sb3IAAAAAamlwcnAAAABLaXBjbwAAABRpc3BlAAAAAAAAAAIAAAACAAAAEHBpeGkAAAAAAwgICAAAAAxhdjFDgQAMAAAAABNjb2xybmNseAACAAIAAYAAAAAXaXBtYQAAAAAAAAABAAEEAQKDBAAAACVtZGF0EgAKCBgABogQEDQgMgkQAAAAB8dSLfI=",
  webp: "data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=",
};

const supportCache = new Map();
const supportedListCache = null;

const EAGER_SLOTS = ["hero"];

function isValidFormat(format) {
  return typeof format === "string" && format.length > 0;
}

function reportLoaderError(message, code, details) {
  reportError({
    level: "system",
    source: ERROR_SOURCE,
    message,
    code,
    details,
  });
}

function probeFormatSupport(format) {
  return new Promise((resolve) => {
    if (!isValidFormat(format)) {
      resolve(false);
      return;
    }

    const probe = SUPPORT_PROBES[format];
    if (!probe) {
      resolve(true);
      return;
    }

    const img = new Image();
    img.onload = () => resolve(true);
    img.onerror = () => resolve(false);
    img.src = probe;
  });
}

export async function checkFormatSupport(format) {
  if (!isValidFormat(format)) {
    return false;
  }

  if (supportCache.has(format)) {
    return supportCache.get(format);
  }

  const supported = await probeFormatSupport(format);
  supportCache.set(format, supported);
  return supported;
}

export async function getSupportedFormats(source) {
  if (!isObject(source) || !isArray(source.formats) || source.formats.length === 0) {
    return [];
  }

  const supported = [];

  for (const entry of source.formats) {
    if (!isObject(entry) || !isNonEmptyString(entry.format)) {
      continue;
    }
    const ok = await checkFormatSupport(entry.format);
    if (ok) {
      supported.push(entry);
    }
  }

  return supported;
}

export async function getBestFormat(source) {
  const supported = await getSupportedFormats(source);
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

export function getLoadingStrategy(slotName) {
  if (!isNonEmptyString(slotName)) {
    return "lazy";
  }
  if (EAGER_SLOTS.includes(slotName)) {
    return "eager";
  }
  return "lazy";
}

export function getFetchPriority(slotName) {
  if (!isNonEmptyString(slotName)) {
    return "auto";
  }
  if (EAGER_SLOTS.includes(slotName)) {
    return "high";
  }
  return "auto";
}

export async function getFallbackEntry(source) {
  if (!isObject(source) || !isArray(source.formats) || source.formats.length === 0) {
    return null;
  }

  const supported = await getSupportedFormats(source);
  if (supported.length === 0) {
    return null;
  }

  return supported[supported.length - 1];
}

export async function buildPreloadDescriptor(source, slotName) {
  if (!isObject(source)) {
    return null;
  }

  if (getLoadingStrategy(slotName) !== "eager") {
    return null;
  }

  const best = await getBestFormat(source);
  if (!best) {
    return null;
  }

  return {
    href: best.url,
    as: "image",
    type: `image/${best.format}`,
    fetchpriority: getFetchPriority(slotName),
  };
}

export function getConfiguredImageFormats() {
  return APP_CONFIG.media.images.formats.slice();
}

export function clearSupportCache() {
  supportCache.clear();
}
