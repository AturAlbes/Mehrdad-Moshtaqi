/*
 * Mehrdad Moshtaqi Website
 * Image Engine
 * Version: 1.0.0
 *
 * Main API for preparing images for display. Coordinates Media Selector,
 * Image State, and Image Loader. Does not load images and does not
 * manipulate the DOM. Component is responsible for actual loading and display.
 *
 * Features:
 * - prepareImage returns full data needed by Component for <picture>.
 * - Validates slot and environment before preparing.
 * - Coordinates source selection, format support, and state creation.
 * - Preload descriptor for hero slots.
 * - Component feedback integration via reportLoaded and reportError.
 * - State inspection via getState and getStateBySlot.
 * - Clean destroy for lifecycle integration.
 * - Safe null returns on all failure paths.
 */

import { getSource } from "../media/media-selector.js";
import {
  getSupportedFormats,
  getBestFormat,
  getFallbackEntry,
  getLoadingStrategy,
  getFetchPriority,
  buildPreloadDescriptor,
} from "./image-loader.js";
import {
  createRequest,
  updateStatus,
  getState,
  getStateBySlot,
  remove as removeState,
  clear as clearState,
} from "./image-state.js";
import { reportError } from "../../core/error-handler.js";
import {
  isValidSeason,
  isValidTheme,
  isNonEmptyString,
  isObject,
} from "../../utilities/validation-utils.js";

const ERROR_SOURCE = "image-engine";

function validateEnv(env) {
  if (!isObject(env)) {
    return false;
  }
  if (!isValidSeason(env.season)) {
    return false;
  }
  if (!isValidTheme(env.theme)) {
    return false;
  }
  return true;
}

export async function prepareImage(slotName, env) {
  if (!isNonEmptyString(slotName)) {
    reportError({
      level: "system",
      source: ERROR_SOURCE,
      message: "prepareImage called with invalid slot name",
      code: "IMAGE_ENGINE_INVALID_SLOT",
      details: { slotName },
    });
    return null;
  }

  if (!validateEnv(env)) {
    reportError({
      level: "system",
      source: ERROR_SOURCE,
      message: "prepareImage called with invalid environment",
      code: "IMAGE_ENGINE_INVALID_ENV",
      details: { slotName, env },
    });
    return null;
  }

  const source = await getSource(slotName, env);
  if (!source) {
    return null;
  }

  const supported = await getSupportedFormats(source);
  if (supported.length === 0) {
    reportError({
      level: "system",
      source: ERROR_SOURCE,
      message: "No supported formats available for image",
      code: "IMAGE_ENGINE_NO_SUPPORTED_FORMATS",
      details: { slotName, formats: source.formats.map((f) => f.format) },
    });
    return null;
  }

  const best = await getBestFormat(source);
  const fallback = await getFallbackEntry(source);

  const entry = createRequest(source, slotName);
  if (!entry) {
    return null;
  }

  updateStatus(entry.requestId, "loading");

  const loading = getLoadingStrategy(slotName);
  const fetchPriority = getFetchPriority(slotName);
  const preload = await buildPreloadDescriptor(source, slotName);

  return {
    requestId: entry.requestId,
    slot: slotName,
    source,
    supported,
    best,
    fallback,
    loading,
    fetchPriority,
    preload,
    naturalWidth: 0,
    naturalHeight: 0,
  };
}

export function reportLoaded(requestId, dimensions) {
  if (!isNonEmptyString(requestId)) {
    return null;
  }

  const extra = {
    naturalWidth: 0,
    naturalHeight: 0,
  };

  if (isObject(dimensions)) {
    if (typeof dimensions.naturalWidth === "number") {
      extra.naturalWidth = dimensions.naturalWidth;
    }
    if (typeof dimensions.naturalHeight === "number") {
      extra.naturalHeight = dimensions.naturalHeight;
    }
  }

  return updateStatus(requestId, "loaded", extra);
}

export function reportError(requestId, error) {
  if (!isNonEmptyString(requestId)) {
    return null;
  }

  return updateStatus(requestId, "error", {
    error: error || new Error("Image load failed"),
  });
}

export function getImageState(requestId) {
  return getState(requestId);
}

export function getImageStateBySlot(slotName) {
  return getStateBySlot(slotName);
}

export function removeImage(requestId) {
  return removeState(requestId);
}

export function destroy() {
  clearState();
}
