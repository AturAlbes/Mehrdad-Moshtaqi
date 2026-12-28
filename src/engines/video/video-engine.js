/*
 * Mehrdad Moshtaqi Website
 * Video Engine
 * Version: 1.0.0
 *
 * Main API for video playback management. Coordinates Media Selector,
 * Video Loader, and Video State. Creates and manages a single video
 * element without placing it in the DOM. Component is responsible for
 * DOM integration and visual controls.
 *
 * Features:
 * - load() prepares the video element with all playback settings.
 * - Video element exposed for Component DOM placement.
 * - Full playback control (play, pause, stop, seek, volume, mute, loop, rate).
 * - Native video event listeners sync state automatically.
 * - Autoplay failure handled as user-level errors.
 * - State and subscription delegated to Video State.
 * - Clean destroy with event listener removal.
 * - Safe null and false returns on all failure paths.
 */

import { getSource } from "../media/media-selector.js";
import {
  getSupportedFormats,
  getBestFormat,
  getFallbackEntry,
  getLoadingStrategy,
  getPlaybackSettings,
  getPosterUrl,
} from "./video-loader.js";
import * as videoState from "./video-state.js";
import { reportError } from "../../core/error-handler.js";
import {
  isValidSeason,
  isValidTheme,
  isNonEmptyString,
  isObject,
} from "../../utilities/validation-utils.js";

const ERROR_SOURCE = "video-engine";
const MIN_PLAYBACK_RATE = 0.25;
const MAX_PLAYBACK_RATE = 4;

let videoElement = null;
let listenersAttached = false;
let attachedHandlers = {};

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

function reportEngineError(message, code, details, level) {
  reportError({
    level: level || "system",
    source: ERROR_SOURCE,
    message,
    code,
    details,
  });
}

function attachNativeListeners(video) {
  if (listenersAttached) {
    detachNativeListeners();
  }

  attachedHandlers = {
    play: () => {
      videoState.update({ isPlaying: true, error: null });
    },
    pause: () => {
      videoState.update({ isPlaying: false });
    },
    ended: () => {
      if (!video.loop) {
        videoState.update({
          isPlaying: false,
          currentTime: video.duration || 0,
        });
      }
    },
    timeupdate: () => {
      videoState.update({ currentTime: video.currentTime });
    },
    loadedmetadata: () => {
      videoState.update({
        duration: video.duration || 0,
        isLoading: false,
      });
    },
    waiting: () => {
      videoState.update({ isLoading: true });
    },
    canplay: () => {
      videoState.update({ isLoading: false });
    },
    error: () => {
      const err = video.error
        ? new Error(`Video error code ${video.error.code}`)
        : new Error("Unknown video error");
      videoState.update({ error: err, isLoading: false, isPlaying: false });
      reportEngineError(
        "Video element reported an error",
        "VIDEO_ENGINE_NATIVE_ERROR",
        { code: video.error ? video.error.code : null }
      );
    },
  };

  for (const eventName of Object.keys(attachedHandlers)) {
    video.addEventListener(eventName, attachedHandlers[eventName]);
  }

  listenersAttached = true;
}

function detachNativeListeners() {
  if (!videoElement || !listenersAttached) {
    attachedHandlers = {};
    listenersAttached = false;
    return;
  }

  for (const eventName of Object.keys(attachedHandlers)) {
    videoElement.removeEventListener(eventName, attachedHandlers[eventName]);
  }

  attachedHandlers = {};
  listenersAttached = false;
}

export async function load(slotName, env) {
  if (!isNonEmptyString(slotName)) {
    reportEngineError(
      "load called with invalid slot name",
      "VIDEO_ENGINE_INVALID_SLOT",
      { slotName }
    );
    return null;
  }

  if (!validateEnv(env)) {
    reportEngineError(
      "load called with invalid environment",
      "VIDEO_ENGINE_INVALID_ENV",
      { slotName, env }
    );
    return null;
  }

  if (videoElement) {
    destroy();
  }

  const source = await getSource(slotName, env);
  if (!source) {
    return null;
  }

  const supported = getSupportedFormats(source);
  if (supported.length === 0) {
    reportEngineError(
      "No supported video formats available",
      "VIDEO_ENGINE_NO_FORMATS",
      { slotName, formats: source.formats.map((f) => f.format) }
    );
    return null;
  }

  const best = getBestFormat(source);
  if (!best) {
    return null;
  }

  const fallback = getFallbackEntry(source);
  const loading = getLoadingStrategy(slotName);
  const playback = getPlaybackSettings(slotName);
  const poster = getPosterUrl(source);

  const video = document.createElement("video");
  video.src = best.url;
  if (poster) {
    video.poster = poster;
  }
  video.preload = playback.preload;
  video.muted = playback.muted;
  video.loop = playback.loop;
  video.playsInline = true;

  videoElement = video;
  attachNativeListeners(video);

  videoState.init(source);
  videoState.update({
    isLoading: true,
    isMuted: playback.muted,
    loop: playback.loop,
  });

  if (playback.autoplay) {
    try {
      await video.play();
    } catch (error) {
      reportError({
        level: "user",
        source: ERROR_SOURCE,
        message: "Autoplay was blocked or failed",
        code: "VIDEO_ENGINE_AUTOPLAY_FAILED",
        details: { slotName },
        error,
      });
    }
  }

  return {
    videoElement: video,
    source,
    supported,
    best,
    fallback,
    loading,
    playback,
    poster,
  };
}

export function getVideoElement() {
  return videoElement;
}

export async function play() {
  if (!videoElement) {
    return false;
  }

  try {
    await videoElement.play();
    return true;
  } catch (error) {
    reportError({
      level: "user",
      source: ERROR_SOURCE,
      message: "play() failed",
      code: "VIDEO_ENGINE_PLAY_FAILED",
      error,
    });
    return false;
  }
}

export function pause() {
  if (!videoElement) {
    return false;
  }
  videoElement.pause();
  return true;
}

export function stop() {
  if (!videoElement) {
    return false;
  }
  videoElement.pause();
  try {
    videoElement.currentTime = 0;
  } catch (error) {
    return false;
  }
  return true;
}

export function seek(time) {
  if (!videoElement) {
    return false;
  }
  if (typeof time !== "number" || !Number.isFinite(time) || time < 0) {
    reportEngineError(
      "seek called with invalid time",
      "VIDEO_ENGINE_SEEK_INVALID",
      { time }
    );
    return false;
  }
  const duration = videoElement.duration;
  if (Number.isFinite(duration) && time > duration) {
    reportEngineError(
      "seek time exceeds duration",
      "VIDEO_ENGINE_SEEK_INVALID",
      { time, duration }
    );
    return false;
  }
  try {
    videoElement.currentTime = time;
    return true;
  } catch (error) {
    return false;
  }
}

export function setVolume(volume) {
  if (!videoElement) {
    return false;
  }
  if (typeof volume !== "number" || !Number.isFinite(volume)) {
    reportEngineError(
      "setVolume called with invalid value",
      "VIDEO_ENGINE_VOLUME_INVALID",
      { volume }
    );
    return false;
  }
  const clamped = Math.max(0, Math.min(1, volume));
  videoElement.volume = clamped;
  videoState.update({ volume: clamped });
  return true;
}

export function setMuted(muted) {
  if (!videoElement) {
    return false;
  }
  const value = Boolean(muted);
  videoElement.muted = value;
  videoState.update({ isMuted: value });
  return true;
}

export function setLoop(loop) {
  if (!videoElement) {
    return false;
  }
  const value = Boolean(loop);
  videoElement.loop = value;
  videoState.update({ loop: value });
  return true;
}

export function setPlaybackRate(rate) {
  if (!videoElement) {
    return false;
  }
  if (
    typeof rate !== "number" ||
    !Number.isFinite(rate) ||
    rate < MIN_PLAYBACK_RATE ||
    rate > MAX_PLAYBACK_RATE
  ) {
    reportEngineError(
      "setPlaybackRate called with invalid value",
      "VIDEO_ENGINE_RATE_INVALID",
      { rate }
    );
    return false;
  }
  videoElement.playbackRate = rate;
  videoState.update({ playbackRate: rate });
  return true;
}

export function getState() {
  return videoState.getState();
}

export function subscribe(callback) {
  return videoState.subscribe(callback);
}

export function destroy() {
  detachNativeListeners();

  if (videoElement) {
    try {
      videoElement.pause();
      videoElement.removeAttribute("src");
      videoElement.load();
    } catch (error) {
      // ignore
    }
    videoElement = null;
  }

  videoState.destroy();
}
