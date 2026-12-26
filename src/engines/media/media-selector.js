/*
 * Mehrdad Moshtaqi Website
 * Media Selector
 * Version: 1.0.0
 *
 * Selects the appropriate media source for a given slot, season, and theme.
 * Combines version discovery, rotation, and source construction.
 *
 * Features:
 * - Main getSource API with rotation-aware version selection.
 * - Environment validation (season and theme).
 * - Rotation-disabled slots always return version 1.
 * - getAllSources returns all versions without rotating state.
 * - getSourceByIndex returns a specific version without rotating state.
 * - Safe null returns on all failure paths.
 * - Error reporting only for selector-specific failures.
 */

import { getSlot, discoverVersions } from "./media-registry.js";
import { createSource } from "./media-source.js";
import { getNextVersion } from "./media-rotation.js";
import { reportError } from "../../core/error-handler.js";
import {
  isValidSeason,
  isValidTheme,
  isObject,
  isNonEmptyString,
} from "../../utilities/validation-utils.js";

const ERROR_SOURCE = "media-selector";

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

function buildFormatEntries(slot, season, theme, name, formats) {
  return formats.map((ext) => ({
    format: ext,
    url: `${slot.path}/${season}/${theme}/${name}.${ext}`,
  }));
}

function buildSourceForVersion(slot, slotName, season, theme, result, versionIndex) {
  const name = result.versions[versionIndex - 1];
  if (!name) {
    return null;
  }

  const formats = buildFormatEntries(slot, season, theme, name, result.formats);

  return createSource({
    slot: slotName,
    type: slot.type,
    season,
    theme,
    name,
    formats,
    versionIndex,
    totalVersions: result.versions.length,
  });
}

export async function getSource(slotName, env) {
  if (!isNonEmptyString(slotName)) {
    return null;
  }

  if (!validateEnv(env)) {
    reportError({
      level: "system",
      source: ERROR_SOURCE,
      message: "Invalid environment provided to getSource",
      code: "MEDIA_SELECTOR_INVALID_ENV",
      details: { slotName, env },
    });
    return null;
  }

  const slot = getSlot(slotName);
  if (!slot) {
    reportError({
      level: "system",
      source: ERROR_SOURCE,
      message: `Slot "${slotName}" not found in manifest`,
      code: "MEDIA_SELECTOR_SLOT_NOT_FOUND",
      details: { slotName },
    });
    return null;
  }

  const result = await discoverVersions(slotName, env.season, env.theme);
  if (!result || result.versions.length === 0) {
    return null;
  }

  const totalVersions = result.versions.length;

  let versionIndex;
  if (slot.rotation && slot.rotation.enabled) {
    versionIndex = getNextVersion(
      slotName,
      env.season,
      env.theme,
      totalVersions,
      slot.rotation.refreshThreshold,
      slot.rotation.timeGapSeconds
    );
  } else {
    versionIndex = 1;
  }

  if (!versionIndex) {
    reportError({
      level: "system",
      source: ERROR_SOURCE,
      message: "Failed to determine next version index",
      code: "MEDIA_SELECTOR_VERSION_FAILED",
      details: { slotName, totalVersions },
    });
    return null;
  }

  return buildSourceForVersion(
    slot,
    slotName,
    env.season,
    env.theme,
    result,
    versionIndex
  );
}

export async function getAllSources(slotName, env) {
  if (!isNonEmptyString(slotName)) {
    return [];
  }

  if (!validateEnv(env)) {
    return [];
  }

  const slot = getSlot(slotName);
  if (!slot) {
    return [];
  }

  const result = await discoverVersions(slotName, env.season, env.theme);
  if (!result || result.versions.length === 0) {
    return [];
  }

  const sources = [];
  for (let i = 1; i <= result.versions.length; i += 1) {
    const source = buildSourceForVersion(
      slot,
      slotName,
      env.season,
      env.theme,
      result,
      i
    );
    if (source) {
      sources.push(source);
    }
  }

  return sources;
}

export async function getSourceByIndex(slotName, env, index) {
  if (!isNonEmptyString(slotName)) {
    return null;
  }

  if (!validateEnv(env)) {
    return null;
  }

  if (typeof index !== "number" || !Number.isInteger(index) || index <= 0) {
    return null;
  }

  const slot = getSlot(slotName);
  if (!slot) {
    return null;
  }

  const result = await discoverVersions(slotName, env.season, env.theme);
  if (!result || result.versions.length === 0) {
    return null;
  }

  if (index > result.versions.length) {
    return null;
  }

  return buildSourceForVersion(
    slot,
    slotName,
    env.season,
    env.theme,
    result,
    index
  );
}
