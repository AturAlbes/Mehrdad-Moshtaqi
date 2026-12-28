/*
 * Mehrdad Moshtaqi Website
 * Audio Feature
 * Version: 1.0.0
 *
 * Bridge between Media Selector and the Audio Engine. Manages all audio
 * playback through a unified API. Handles music, ambience, scheduled
 * ambience, sound effects, NPC audio, spatial audio, and scene transitions.
 *
 * Features:
 * - Full audio engine lifecycle management (init, destroy, unlock, enable).
 * - Music playback with rotation-aware source selection.
 * - Ambience playback with per-slot independent layers.
 * - Scheduled ambience with configurable delay ranges.
 * - One-shot sound effects with direct URL or slot-based selection.
 * - NPC registration and audio management.
 * - Spatial audio control (listener, source position, pan, occlusion).
 * - Scene transitions for coordinated audio changes.
 * - Volume control at master, bus, and track levels.
 * - Preload support for slots and URLs.
 * - Current source tracking per slot.
 * - Audio error routing to the central Error Handler.
 * - Safe null returns on all failure paths.
 */

import createMehrdadAudioEngine from "../../engines/audio/index.js";
import { getSource } from "../../engines/media/media-selector.js";
import { reportError } from "../../core/error-handler.js";
import {
  isValidSeason,
  isValidTheme,
  isNonEmptyString,
  isObject,
} from "../../utilities/validation-utils.js";

const ERROR_SOURCE = "audio-feature";

let audioEngine = null;
const currentSources = new Map();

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

function pickUrl(source) {
  if (!isObject(source) || !Array.isArray(source.formats) || source.formats.length === 0) {
    return null;
  }

  const preferred = source.preferredFormat;
  if (preferred) {
    const found = source.formats.find((entry) => entry.format === preferred);
    if (found && isNonEmptyString(found.url)) {
      return found.url;
    }
  }

  for (const entry of source.formats) {
    if (entry && isNonEmptyString(entry.url)) {
      return entry.url;
    }
  }

  return null;
}

function reportFeatureError(message, code, details, level) {
  reportError({
    level: level || "system",
    source: ERROR_SOURCE,
    message,
    code,
    details,
  });
}

function ensureEngine() {
  if (!audioEngine) {
    reportFeatureError(
      "Audio Feature has not been initialized",
      "AUDIO_FEATURE_NOT_INITIALIZED"
    );
    return false;
  }
  return true;
}

export function init(options) {
  if (audioEngine) {
    return audioEngine;
  }

  const opts = isObject(options) ? options : {};

  try {
    audioEngine = createMehrdadAudioEngine({
      enabled: opts.enabled !== false,
      masterVolume: opts.masterVolume ?? 1,
      maxVoices: opts.maxVoices ?? 32,
      maxCacheEntries: opts.maxCacheEntries ?? 24,
      maxCacheBytes: opts.maxCacheBytes ?? 192 * 1024 * 1024,
      assetBaseUrl: opts.assetBaseUrl ?? "/",
      pauseWhenHidden: opts.pauseWhenHidden !== false,
      suspendWhenDisabled: opts.suspendWhenDisabled !== false,
      buses: opts.buses,
    });

    audioEngine.events.on("audio:error", ({ error, source: origin }) => {
      reportError({
        level: "system",
        source: ERROR_SOURCE,
        message: "Audio error from engine",
        details: { origin: origin || "unknown" },
        error,
      });
    });

    return audioEngine;
  } catch (error) {
    reportFeatureError(
      "Failed to initialize audio engine",
      "AUDIO_FEATURE_INIT_FAILED",
      null
    );
    audioEngine = null;
    return null;
  }
}

export function destroy() {
  if (audioEngine) {
    try {
      audioEngine.destroy();
    } catch (error) {
      reportFeatureError(
        "Error during audio engine destroy",
        "AUDIO_FEATURE_DESTROY_FAILED"
      );
    }
    audioEngine = null;
  }
  currentSources.clear();
}

export async function unlock() {
  if (!ensureEngine()) {
    return false;
  }
  return audioEngine.unlock();
}

export async function setEnabled(value) {
  if (!ensureEngine()) {
    return false;
  }
  return audioEngine.setEnabled(value);
}

export function isEnabled() {
  return audioEngine ? audioEngine.enabled : false;
}

export function getState() {
  return {
    engine: audioEngine ? audioEngine.getState() : null,
    currentSources: Object.fromEntries(currentSources),
  };
}

export async function playMusic(slotName, env, options) {
  if (!ensureEngine()) {
    return null;
  }

  if (!isNonEmptyString(slotName)) {
    reportFeatureError(
      "playMusic called with invalid slot name",
      "AUDIO_FEATURE_INVALID_SLOT",
      { slotName }
    );
    return null;
  }

  if (!validateEnv(env)) {
    reportFeatureError(
      "playMusic called with invalid environment",
      "AUDIO_FEATURE_INVALID_ENV",
      { slotName, env }
    );
    return null;
  }

  const source = await getSource(slotName, env);
  if (!source) {
    return null;
  }

  const url = pickUrl(source);
  if (!url) {
    reportFeatureError(
      "No playable URL found for music source",
      "AUDIO_FEATURE_NO_URL",
      { slotName }
    );
    return null;
  }

  const playOptions = isObject(options) ? { ...options, src: url } : { src: url };

  try {
    await audioEngine.music.play(playOptions);
    currentSources.set(slotName, source);
    return source;
  } catch (error) {
    reportFeatureError(
      "Failed to play music",
      "AUDIO_FEATURE_PLAY_FAILED",
      { slotName },
      "user"
    );
    return null;
  }
}

export function stopMusic(fade) {
  if (!ensureEngine()) {
    return false;
  }

  for (const [slot, source] of [...currentSources]) {
    if (source.type === "music") {
      currentSources.delete(slot);
    }
  }

  return audioEngine.music.stop(fade ?? 0.5);
}

export function pauseMusic() {
  if (!ensureEngine()) {
    return false;
  }
  audioEngine.music.pause();
  return true;
}

export async function restoreMusic() {
  if (!ensureEngine()) {
    return false;
  }
  await audioEngine.music.restore();
  return true;
}

export async function playAmbience(slotName, env, options) {
  if (!ensureEngine()) {
    return null;
  }

  if (!isNonEmptyString(slotName)) {
    reportFeatureError(
      "playAmbience called with invalid slot name",
      "AUDIO_FEATURE_INVALID_SLOT",
      { slotName }
    );
    return null;
  }

  if (!validateEnv(env)) {
    reportFeatureError(
      "playAmbience called with invalid environment",
      "AUDIO_FEATURE_INVALID_ENV",
      { slotName, env }
    );
    return null;
  }

  const source = await getSource(slotName, env);
  if (!source) {
    return null;
  }

  const url = pickUrl(source);
  if (!url) {
    reportFeatureError(
      "No playable URL found for ambience source",
      "AUDIO_FEATURE_NO_URL",
      { slotName }
    );
    return null;
  }

  const playOptions = isObject(options)
    ? { ...options, src: url, key: options.key || slotName }
    : { src: url, key: slotName };

  try {
    await audioEngine.ambience.play(playOptions);
    currentSources.set(slotName, source);
    return source;
  } catch (error) {
    reportFeatureError(
      "Failed to play ambience",
      "AUDIO_FEATURE_PLAY_FAILED",
      { slotName },
      "user"
    );
    return null;
  }
}

export function stopAmbience(slotName, fade) {
  if (!ensureEngine()) {
    return false;
  }

  if (!isNonEmptyString(slotName)) {
    return false;
  }

  const id = `ambience:${slotName}`;
  currentSources.delete(slotName);
  return audioEngine.ambience.stop(id, fade ?? 0.4);
}

export function stopAllAmbience(fade) {
  if (!ensureEngine()) {
    return false;
  }

  for (const [slot, source] of [...currentSources]) {
    if (source.type === "sounds") {
      currentSources.delete(slot);
    }
  }

  audioEngine.ambience.stopAll(fade ?? 0.4);
  return true;
}

export async function restoreAmbience() {
  if (!ensureEngine()) {
    return false;
  }
  await audioEngine.ambience.restore();
  return true;
}

export async function scheduleAmbience(key, slotName, env, config) {
  if (!ensureEngine()) {
    return null;
  }

  if (!isNonEmptyString(key)) {
    reportFeatureError(
      "scheduleAmbience called with invalid key",
      "AUDIO_FEATURE_INVALID_KEY",
      { key }
    );
    return null;
  }

  if (!isNonEmptyString(slotName)) {
    reportFeatureError(
      "scheduleAmbience called with invalid slot name",
      "AUDIO_FEATURE_INVALID_SLOT",
      { slotName }
    );
    return null;
  }

  if (!validateEnv(env)) {
    reportFeatureError(
      "scheduleAmbience called with invalid environment",
      "AUDIO_FEATURE_INVALID_ENV",
      { slotName, env }
    );
    return null;
  }

  const source = await getSource(slotName, env);
  if (!source) {
    return null;
  }

  const url = pickUrl(source);
  if (!url) {
    reportFeatureError(
      "No playable URL found for scheduled ambience",
      "AUDIO_FEATURE_NO_URL",
      { slotName }
    );
    return null;
  }

  const cfg = isObject(config) ? config : {};
  const jobOptions = isObject(cfg.options) ? { ...cfg.options, src: url } : { src: url };

  try {
    audioEngine.ambienceScheduler.schedule(key, jobOptions, {
      minDelay: cfg.minDelay ?? 10000,
      maxDelay: cfg.maxDelay ?? 30000,
      repeat: cfg.repeat !== false,
    });
    return source;
  } catch (error) {
    reportFeatureError(
      "Failed to schedule ambience",
      "AUDIO_FEATURE_SCHEDULE_FAILED",
      { key, slotName },
      "user"
    );
    return null;
  }
}

export function cancelScheduledAmbience(key) {
  if (!ensureEngine()) {
    return false;
  }
  if (!isNonEmptyString(key)) {
    return false;
  }
  return audioEngine.ambienceScheduler.cancel(key);
}

export function stopAllScheduledAmbience() {
  if (!ensureEngine()) {
    return false;
  }
  audioEngine.ambienceScheduler.stopAll();
  return true;
}

export async function playSound(slotName, env, options) {
  if (!ensureEngine()) {
    return null;
  }

  if (!isNonEmptyString(slotName)) {
    reportFeatureError(
      "playSound called with invalid slot name",
      "AUDIO_FEATURE_INVALID_SLOT",
      { slotName }
    );
    return null;
  }

  if (!validateEnv(env)) {
    reportFeatureError(
      "playSound called with invalid environment",
      "AUDIO_FEATURE_INVALID_ENV",
      { slotName, env }
    );
    return null;
  }

  const source = await getSource(slotName, env);
  if (!source) {
    return null;
  }

  const url = pickUrl(source);
  if (!url) {
    reportFeatureError(
      "No playable URL found for sound effect",
      "AUDIO_FEATURE_NO_URL",
      { slotName }
    );
    return null;
  }

  const playOptions = isObject(options)
    ? { loop: false, ...options, src: url }
    : { src: url, loop: false };

  try {
    await audioEngine.effects.play(playOptions);
    return source;
  } catch (error) {
    reportFeatureError(
      "Failed to play sound effect",
      "AUDIO_FEATURE_PLAY_FAILED",
      { slotName },
      "user"
    );
    return null;
  }
}

export async function playSoundByUrl(url, options) {
  if (!ensureEngine()) {
    return false;
  }

  if (!isNonEmptyString(url)) {
    return false;
  }

  const playOptions = isObject(options)
    ? { loop: false, ...options, src: url }
    : { src: url, loop: false };

  try {
    await audioEngine.effects.play(playOptions);
    return true;
  } catch (error) {
    reportFeatureError(
      "Failed to play sound by URL",
      "AUDIO_FEATURE_PLAY_FAILED",
      null,
      "user"
    );
    return false;
  }
}

export function registerNpc(npcId, config) {
  if (!ensureEngine()) {
    return null;
  }

  if (!isNonEmptyString(npcId)) {
    return null;
  }

  const cfg = isObject(config) ? config : {};

  try {
    return audioEngine.npc.register(npcId, {
      position: cfg.position,
      sounds: cfg.sounds || {},
    });
  } catch (error) {
    reportFeatureError(
      "Failed to register NPC",
      "AUDIO_FEATURE_NPC_REGISTER_FAILED",
      { npcId }
    );
    return null;
  }
}

export function unregisterNpc(npcId) {
  if (!ensureEngine()) {
    return false;
  }
  if (!isNonEmptyString(npcId)) {
    return false;
  }
  return audioEngine.npc.unregister(npcId);
}

export async function playNpcSound(npcId, behavior, slotName, env, config) {
  if (!ensureEngine()) {
    return null;
  }

  if (!isNonEmptyString(npcId) || !isNonEmptyString(behavior)) {
    return null;
  }

  if (!isNonEmptyString(slotName)) {
    return null;
  }

  if (!validateEnv(env)) {
    return null;
  }

  const source = await getSource(slotName, env);
  if (!source) {
    return null;
  }

  const url = pickUrl(source);
  if (!url) {
    return null;
  }

  const cfg = isObject(config) ? config : {};

  try {
    const choice = { src: url };
    await audioEngine.npc.play(npcId, behavior, choice, cfg);
    return source;
  } catch (error) {
    reportFeatureError(
      "Failed to play NPC sound",
      "AUDIO_FEATURE_NPC_PLAY_FAILED",
      { npcId, behavior, slotName },
      "user"
    );
    return null;
  }
}

export async function scheduleNpcSound(npcId, behavior, slotName, env, config) {
  if (!ensureEngine()) {
    return null;
  }

  if (!isNonEmptyString(npcId) || !isNonEmptyString(behavior)) {
    return null;
  }

  if (!isNonEmptyString(slotName)) {
    return null;
  }

  if (!validateEnv(env)) {
    return null;
  }

  const source = await getSource(slotName, env);
  if (!source) {
    return null;
  }

  const url = pickUrl(source);
  if (!url) {
    return null;
  }

  const cfg = isObject(config) ? config : {};

  try {
    const choice = { src: url };
    audioEngine.npc.schedule(npcId, behavior, choice, {
      minDelay: cfg.minDelay ?? 5000,
      maxDelay: cfg.maxDelay ?? 15000,
      repeat: cfg.repeat !== false,
      ...cfg,
    });
    return source;
  } catch (error) {
    reportFeatureError(
      "Failed to schedule NPC sound",
      "AUDIO_FEATURE_NPC_SCHEDULE_FAILED",
      { npcId, behavior, slotName },
      "user"
    );
    return null;
  }
}

export function setNpcPosition(npcId, position) {
  if (!ensureEngine()) {
    return false;
  }
  if (!isNonEmptyString(npcId) || !isObject(position)) {
    return false;
  }
  return audioEngine.npc.setPosition(npcId, position);
}

export function stopNpc(npcId) {
  if (!ensureEngine()) {
    return false;
  }
  if (!isNonEmptyString(npcId)) {
    return false;
  }
  return audioEngine.npc.stop(npcId);
}

export function setListener(config) {
  if (!ensureEngine()) {
    return false;
  }
  audioEngine.spatial.setListener(isObject(config) ? config : {});
  return true;
}

export function setSourcePosition(trackId, position, seconds) {
  if (!ensureEngine()) {
    return false;
  }
  if (!isNonEmptyString(trackId) || !isObject(position)) {
    return false;
  }
  return audioEngine.spatial.setSourcePosition(trackId, position, seconds ?? 0.05);
}

export function setStereoPan(trackId, value, seconds) {
  if (!ensureEngine()) {
    return false;
  }
  if (!isNonEmptyString(trackId)) {
    return false;
  }
  return audioEngine.spatial.setStereoPan(trackId, value, seconds ?? 0.05);
}

export function setOcclusion(trackId, amount, config) {
  if (!ensureEngine()) {
    return false;
  }
  if (!isNonEmptyString(trackId)) {
    return false;
  }
  return audioEngine.spatial.setOcclusion(trackId, amount, isObject(config) ? config : {});
}

export function animateSource(trackId, config) {
  if (!ensureEngine()) {
    return false;
  }
  if (!isNonEmptyString(trackId) || !isObject(config)) {
    return false;
  }
  return audioEngine.spatial.animateSource(trackId, config);
}

export async function transitionScene(sceneId, config) {
  if (!ensureEngine()) {
    return false;
  }

  if (!isNonEmptyString(sceneId)) {
    reportFeatureError(
      "transitionScene called with invalid sceneId",
      "AUDIO_FEATURE_INVALID_SCENE",
      { sceneId }
    );
    return false;
  }

  const cfg = isObject(config) ? config : {};

  try {
    return await audioEngine.scenes.transition({
      sceneId,
      groupId: cfg.groupId ?? sceneId,
      fadeOut: cfg.fadeOut ?? 0.5,
      stopPrevious: cfg.stopPrevious !== false,
    });
  } catch (error) {
    reportFeatureError(
      "Failed to transition scene",
      "AUDIO_FEATURE_SCENE_TRANSITION_FAILED",
      { sceneId }
    );
    return false;
  }
}

export function resetScene() {
  if (!ensureEngine()) {
    return false;
  }
  audioEngine.scenes.reset();
  return true;
}

export function getCurrentScene() {
  if (!audioEngine) {
    return null;
  }
  return { ...audioEngine.scenes.current };
}

export function setMasterVolume(value, seconds) {
  if (!ensureEngine()) {
    return false;
  }
  audioEngine.setMasterVolume(value, seconds ?? 0.05);
  return true;
}

export function setBusVolume(name, value, seconds) {
  if (!ensureEngine()) {
    return false;
  }
  if (!isNonEmptyString(name)) {
    return false;
  }
  audioEngine.setBusVolume(name, value, seconds ?? 0.05);
  return true;
}

export function setTrackVolume(trackId, value, seconds) {
  if (!ensureEngine()) {
    return false;
  }
  if (!isNonEmptyString(trackId)) {
    return false;
  }
  return audioEngine.trackManager.setVolume(trackId, value, seconds ?? 0.05);
}

export function stopTrack(trackId, fade, reason) {
  if (!ensureEngine()) {
    return false;
  }
  if (!isNonEmptyString(trackId)) {
    return false;
  }
  return audioEngine.trackManager.stop(trackId, fade ?? 0.1, reason || "feature-stop");
}

export function stopAllTracks(fade, reason) {
  if (!ensureEngine()) {
    return false;
  }
  audioEngine.trackManager.stopAll(fade ?? 0.1, reason || "feature-stop-all");
  currentSources.clear();
  return true;
}

export function stopAll(fade) {
  return stopAllTracks(fade, "feature-stop-all");
}

export async function preloadSlot(slotName, env) {
  if (!ensureEngine()) {
    return false;
  }

  if (!isNonEmptyString(slotName)) {
    return false;
  }

  if (!validateEnv(env)) {
    return false;
  }

  const source = await getSource(slotName, env);
  if (!source) {
    return false;
  }

  const url = pickUrl(source);
  if (!url) {
    return false;
  }

  try {
    return await audioEngine.preload(url);
  } catch (error) {
    return false;
  }
}

export async function preloadUrl(url) {
  if (!ensureEngine()) {
    return false;
  }
  if (!isNonEmptyString(url)) {
    return false;
  }

  try {
    return await audioEngine.preload(url);
  } catch (error) {
    return false;
  }
}
