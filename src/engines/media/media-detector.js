/*
 * Mehrdad Moshtaqi Website
 * Media Detector
 * Version: 1.0.0
 *
 * Detects media type and format from URLs using path-based and
 * extension-based detection. Supports all media types defined
 * in the application configuration.
 *
 * Features:
 * - Media type detection from URL path (most reliable).
 * - Media type detection from file extension (fallback).
 * - Format extraction from URL extension.
 * - Extension extraction utility.
 * - Per-type helper checks (isImage, isVideo, isAudio, isMusic, isSound).
 * - Support for path-based music and sounds detection.
 * - Support for external URLs and extensionless URLs.
 * - Safe null returns for invalid or unknown inputs.
 */

import { APP_CONFIG } from "../../config/app-config.js";

const PATH_TYPE_MAP = [
  { segment: "/media/images/", type: "image" },
  { segment: "/media/videos/", type: "video" },
  { segment: "/media/music/", type: "music" },
  { segment: "/media/sounds/", type: "sounds" },
];

const IMAGE_EXTRAS = ["gif", "svg"];
const AUDIO_EXTRAS = ["wav", "flac", "aac", "m4a"];
const VIDEO_EXTRAS = ["mov", "avi", "mkv"];

function buildExtensionMap() {
  const imageFormats = APP_CONFIG.media.image.formats.slice();
  const audioFormats = APP_CONFIG.media.audio.formats.slice();
  const videoFormats = APP_CONFIG.media.video.formats.slice();

  const imageExtensions = [...imageFormats, ...IMAGE_EXTRAS];
  const audioExtensions = [...audioFormats, ...AUDIO_EXTRAS];
  const videoExtensions = [...videoFormats, ...VIDEO_EXTRAS];

  return {
    image: imageExtensions,
    audio: audioExtensions,
    video: videoExtensions,
  };
}

const EXTENSION_MAP = buildExtensionMap();

function isValidUrl(url) {
  return typeof url === "string" && url.length > 0;
}

function stripQueryAndHash(url) {
  const queryIndex = url.indexOf("?");
  const hashIndex = url.indexOf("#");

  let end = url.length;

  if (queryIndex !== -1 && queryIndex < end) {
    end = queryIndex;
  }

  if (hashIndex !== -1 && hashIndex < end) {
    end = hashIndex;
  }

  return url.slice(0, end);
}

export function getExtension(url) {
  if (!isValidUrl(url)) {
    return null;
  }

  const cleaned = stripQueryAndHash(url);
  const lastSlash = cleaned.lastIndexOf("/");
  const filename = lastSlash === -1 ? cleaned : cleaned.slice(lastSlash + 1);
  const lastDot = filename.lastIndexOf(".");

  if (lastDot === -1 || lastDot === filename.length - 1) {
    return null;
  }

  return filename.slice(lastDot + 1).toLowerCase();
}

export function detectFormat(url) {
  return getExtension(url);
}

export function getMediaTypeFromExtension(extension) {
  if (typeof extension !== "string" || extension.length === 0) {
    return null;
  }

  const clean = extension.startsWith(".")
    ? extension.slice(1).toLowerCase()
    : extension.toLowerCase();

  if (EXTENSION_MAP.image.includes(clean)) {
    return "image";
  }

  if (EXTENSION_MAP.video.includes(clean)) {
    return "video";
  }

  if (EXTENSION_MAP.audio.includes(clean)) {
    return "audio";
  }

  return null;
}

export function detectMediaType(url) {
  if (!isValidUrl(url)) {
    return null;
  }

  const lower = url.toLowerCase();

  for (const entry of PATH_TYPE_MAP) {
    if (lower.includes(entry.segment)) {
      return entry.type;
    }
  }

  const extension = getExtension(url);
  if (extension) {
    return getMediaTypeFromExtension(extension);
  }

  return null;
}

export function isImage(url) {
  return detectMediaType(url) === "image";
}

export function isVideo(url) {
  return detectMediaType(url) === "video";
}

export function isAudio(url) {
  const type = detectMediaType(url);
  return type === "audio" || type === "music" || type === "sounds";
}

export function isMusic(url) {
  return detectMediaType(url) === "music";
}

export function isSound(url) {
  return detectMediaType(url) === "sounds";
}
