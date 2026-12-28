/*
 * Mehrdad Moshtaqi Website
 * Media Detector
 * Version: 1.2.0
 *
 * Detects media type and format from URLs using path-based and
 * extension-based detection. Supports all media types defined
 * in the application configuration. Uses /public/media/ path prefix.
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
  { segment: "/public/media/images/", type: "images" },
  { segment: "/public/media/videos/", type: "videos" },
  { segment: "/public/media/music/", type: "music" },
  { segment: "/public/media/sounds/", type: "sounds" },
];

const IMAGE_EXTRAS = ["gif", "svg"];
const AUDIO_EXTRAS = ["wav", "flac", "aac", "m4a"];
const VIDEO_EXTRAS = ["mov", "avi", "mkv"];

function buildExtensionMap() {
  const imageFormats = APP_CONFIG.media.images.formats.slice();
  const musicFormats = APP_CONFIG.media.music.formats.slice();
  const soundFormats = APP_CONFIG.media.sounds.formats.slice();
  const videoFormats = APP_CONFIG.media.videos.formats.slice();

  const imageExtensions = [...imageFormats, ...IMAGE_EXTRAS];
  const audioExtensions = [
    ...new Set([...musicFormats, ...soundFormats, ...AUDIO_EXTRAS]),
  ];
  const videoExtensions = [...videoFormats, ...VIDEO_EXTRAS];

  return {
    images: imageExtensions,
    audio: audioExtensions,
    videos: videoExtensions,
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

  if (EXTENSION_MAP.images.includes(clean)) {
    return "images";
  }

  if (EXTENSION_MAP.videos.includes(clean)) {
    return "videos";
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
  return detectMediaType(url) === "images";
}

export function isVideo(url) {
  return detectMediaType(url) === "videos";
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
