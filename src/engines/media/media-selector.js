
/*
 * Mehrdad Moshtaqi Website
 * Media Selector
 * Version: 3.3.0
 *
 * Selects compatible media variants and sources.
 * Supports reusable assets and multiple placements per slot.
 *
 * Capability states:
 *   true  = confirmed supported
 *   false = confirmed unsupported or detector failure
 *   null  = unknown / not tested
 *
 * Detector errors always reject the affected source.
 *
 * Selection order:
 * 1. Matching variants, most specific first.
 * 2. Compatible sources, confirmed support first.
 * 3. Source score, then deterministic code-point ID order.
 *
 * Disabled assets, variants, sources, slots and placements
 * are excluded when enabled === false.
 *
 * When enforceMaxBitrate is true:
 * - maxBitrate must be a positive finite number.
 * - audio, video and stream sources without a positive bitrate are rejected.
 * - audio, video and stream sources above the limit are rejected.
 * - image sources are not rejected for lacking a bitrate.
 *
 * This selector does not download media.
 * It only selects a compatible source.
 */

const DEFAULT_CONTEXT = Object.freeze({
  season: null,
  dayNight: null,
  theme: null,
  locale: null,
  device: null,
  saveData: false,
  effectiveType: null,
  downlink: null,
  targetWidth: null,
  devicePixelRatio: 1,
  maxBitrate: null,
  enforceMaxBitrate: false,
  allowUnknown: true
});

const MEDIA_TYPES = new Set([
  "image",
  "audio",
  "video",
  "stream"
]);

/* ---------- format order ---------- */

/*
 * These are canonical preference orders, not declarations of browser
 * support. Actual support is determined by the detector when available.
 */
const FORMAT_ORDER = Object.freeze({
  image: [
    "avif",
    "webp",
    "jxl",
    "jpeg",
    "png",
    "apng",
    "svg",
    "gif",
    "bmp",
    "ico",
    "tiff",
    "heic",
    "heif"
  ],

  audio: [
    "opus",
    "mp4",
    "m4a",
    "webm",
    "mp3",
    "ogg",
    "aac",
    "flac",
    "wav",
    "aiff",
    "midi",
    "amr",
    "caf",
    "3gp",
    "3g2"
  ],

  video: [
    "webm",
    "mp4",
    "ogv",
    "ogg",
    "mov",
    "mkv",
    "avi",
    "wmv",
    "flv",
    "mpeg",
    "ts",
    "3gp",
    "3g2"
  ],

  stream: [
    "hls",
    "dash"
  ]
});

/* ---------- extension identification ---------- */

const EXTENSION_FORMAT_MAP = new Map([
  /* Images */
  ["avif", "avif"],
  ["webp", "webp"],
  ["jxl", "jxl"],
  ["jpg", "jpeg"],
  ["jpeg", "jpeg"],
  ["jpe", "jpeg"],
  ["jfif", "jpeg"],
  ["png", "png"],
  ["apng", "apng"],
  ["svg", "svg"],
  ["gif", "gif"],
  ["bmp", "bmp"],
  ["ico", "ico"],
  ["cur", "ico"],
  ["tif", "tiff"],
  ["tiff", "tiff"],
  ["heic", "heic"],
  ["heif", "heif"],

  /* Audio */
  ["opus", "opus"],
  ["weba", "webm"],
  ["m4a", "m4a"],
  ["m4b", "mp4"],
  ["mp4", "mp4"],
  ["mp3", "mp3"],
  ["mpga", "mp3"],
  ["ogg", "ogg"],
  ["oga", "ogg"],
  ["ogx", "ogg"],
  ["aac", "aac"],
  ["flac", "flac"],
  ["wav", "wav"],
  ["wave", "wav"],
  ["aiff", "aiff"],
  ["aif", "aiff"],
  ["mid", "midi"],
  ["midi", "midi"],
  ["amr", "amr"],
  ["caf", "caf"],
  ["3gp", "3gp"],
  ["3g2", "3g2"],

  /* Video and shared audio/video containers */
  ["webm", "webm"],
  ["m4v", "mp4"],
  ["ogv", "ogv"],
  ["mov", "mov"],
  ["qt", "mov"],
  ["mkv", "mkv"],
  ["avi", "avi"],
  ["wmv", "wmv"],
  ["flv", "flv"],
  ["mpg", "mpeg"],
  ["mpeg", "mpeg"],
  ["m2v", "mpeg"],
  ["ts", "ts"],
  ["m2ts", "ts"],
  ["mts", "ts"],

  /* Streaming */
  ["m3u8", "hls"],
  ["mpd", "dash"]
]);

/* ---------- MIME identification ---------- */

const MIME_FORMAT_MAP = new Map([
  /* Images */
  ["image/avif", "avif"],
  ["image/webp", "webp"],
  ["image/jxl", "jxl"],
  ["image/jpeg", "jpeg"],
  ["image/jpg", "jpeg"],
  ["image/pjpeg", "jpeg"],
  ["image/png", "png"],
  ["image/x-png", "png"],
  ["image/apng", "apng"],
  ["image/svg+xml", "svg"],
  ["image/gif", "gif"],
  ["image/bmp", "bmp"],
  ["image/x-ms-bmp", "bmp"],
  ["image/x-icon", "ico"],
  ["image/vnd.microsoft.icon", "ico"],
  ["image/tiff", "tiff"],
  ["image/heic", "heic"],
  ["image/heif", "heif"],

  /* Audio */
  ["audio/opus", "opus"],
  ["audio/mp4", "mp4"],
  ["audio/x-m4a", "mp4"],
  ["audio/webm", "webm"],
  ["audio/mpeg", "mp3"],
  ["audio/mp3", "mp3"],
  ["audio/ogg", "ogg"],
  ["audio/x-ogg", "ogg"],
  ["audio/aac", "aac"],
  ["audio/x-aac", "aac"],
  ["audio/flac", "flac"],
  ["audio/x-flac", "flac"],
  ["audio/wav", "wav"],
  ["audio/x-wav", "wav"],
  ["audio/wave", "wav"],
  ["audio/aiff", "aiff"],
  ["audio/x-aiff", "aiff"],
  ["audio/midi", "midi"],
  ["audio/x-midi", "midi"],
  ["audio/amr", "amr"],
  ["audio/x-caf", "caf"],
  ["audio/3gpp", "3gp"],
  ["audio/3gpp2", "3g2"],

  /* Video */
  ["video/webm", "webm"],
  ["video/mp4", "mp4"],
  ["video/x-m4v", "mp4"],
  ["video/ogg", "ogv"],
  ["video/quicktime", "mov"],
  ["video/x-matroska", "mkv"],
  ["video/x-msvideo", "avi"],
  ["video/x-ms-wmv", "wmv"],
  ["video/x-flv", "flv"],
  ["video/mpeg", "mpeg"],
  ["video/mp2t", "ts"],
  ["video/vnd.dlna.mpeg-tts", "ts"],
  ["video/3gpp", "3gp"],
  ["video/3gpp2", "3g2"],

  /* Generic media containers */
  ["application/mp4", "mp4"],
  ["application/ogg", "ogg"],
  ["application/x-ogg", "ogg"],

  /* Streaming */
  ["application/vnd.apple.mpegurl", "hls"],
  ["application/x-mpegurl", "hls"],
  ["audio/mpegurl", "hls"],
  ["audio/x-mpegurl", "hls"],
  ["application/dash+xml", "dash"]
]);

/*
 * These equivalence groups cover legitimate extension/container aliases.
 * They do not imply that every codec inside a container is supported.
 * 3GP and 3G2 are deliberately NOT treated as equivalent.
 */
const FORMAT_EQUIVALENCE = (() => {
  const groups = [
    ["ogg", "opus", "ogv"],
    ["mp4", "m4a"],
    ["png", "apng"],
    ["heic", "heif"]
  ];

  const map = new Map();

  for (const group of groups) {
    const key = group[0];

    for (const format of group) {
      map.set(format, key);
    }
  }

  return map;
})();

const formatsEquivalent = (a, b) => {
  if (a === b) return true;

  const groupA = FORMAT_EQUIVALENCE.get(a);
  const groupB = FORMAT_EQUIVALENCE.get(b);

  return groupA !== undefined && groupA === groupB;
};

/* ---------- constants ---------- */

const FALLBACK_RANK_STEP = 5;
const FALLBACK_RANK_MAX = 100;
const UNKNOWN_FORMAT_RANK = 1;
const MAX_PROBE_CACHE_ENTRIES = 256;
const MAX_TARGET_WIDTH = 100000;
const MAX_DEVICE_PIXEL_RATIO = 16;

const NETWORK_RANKS = Object.freeze({
  "slow-2g": 0,
  "2g": 1,
  "3g": 2,
  "4g": 3
});

const STREAM_EXTENSIONS = new Set([
  "m3u8",
  "mpd"
]);

const OGG_FORMATS = new Set([
  "ogg",
  "opus",
  "ogv"
]);

const STREAM_MIME_TYPES = new Set([
  "application/vnd.apple.mpegurl",
  "application/x-mpegurl",
  "audio/mpegurl",
  "audio/x-mpegurl",
  "application/dash+xml"
]);

const GENERIC_CONTAINER_MIME_TYPES = new Set([
  "application/octet-stream",
  "application/x-octet-stream",
  "binary/octet-stream",
  "application/mp4",
  "application/ogg",
  "application/x-ogg"
]);

const AUDIO_ONLY_EXTENSIONS = new Set([
  "opus",
  "weba",
  "m4a",
  "m4b",
  "mp3",
  "mpga",
  "oga",
  "aac",
  "flac",
  "wav",
  "wave",
  "aiff",
  "aif",
  "mid",
  "midi",
  "amr",
  "caf"
]);

const VIDEO_ONLY_EXTENSIONS = new Set([
  "m4v",
  "ogv"
]);

const AMBIGUOUS_AV_EXTENSIONS = new Set([
  "mp4",
  "webm",
  "ogg",
  "ogx",
  "mov",
  "qt",
  "mkv",
  "avi",
  "wmv",
  "flv",
  "mpg",
  "mpeg",
  "m2v",
  "ts",
  "m2ts",
  "mts",
  "3gp",
  "3g2"
]);

const AV_CONTAINER_SUBTYPES = new Set([
  "mp4",
  "x-m4v",
  "webm",
  "ogg",
  "quicktime",
  "x-matroska",
  "x-msvideo",
  "x-ms-wmv",
  "x-flv",
  "mpeg",
  "mp2t",
  "vnd.dlna.mpeg-tts",
  "3gpp",
  "3gpp2"
]);

const AV_CONTAINER_EXTENSIONS = new Set([
  "mp4",
  "m4v",
  "webm",
  "ogg",
  "ogv",
  "ogx",
  "mov",
  "qt",
  "mkv",
  "avi",
  "wmv",
  "flv",
  "mpg",
  "mpeg",
  "m2v",
  "ts",
  "m2ts",
  "mts",
  "3gp",
  "3g2"
]);

const REGISTRY_METHODS = [
  "getAsset",
  "getSlot",
  "getPlacementsForSlot"
];

/* ---------- small helpers ---------- */

const normalizeText = (value) => {
  if (typeof value !== "string") return null;

  return value.trim().toLowerCase();
};

const toNumber = (value) => {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }

  if (typeof value === "string" && value.trim() !== "") {
    const number = Number(value);

    return Number.isFinite(number) ? number : null;
  }

  return null;
};

const finiteNumber = (value, fallback = null) => {
  const number = toNumber(value);

  return number === null ? fallback : number;
};

const positiveNumber = (value) => {
  const number = finiteNumber(value);

  return number !== null && number > 0
    ? number
    : null;
};

const nonNegativeNumber = (value) => {
  const number = finiteNumber(value);

  return number !== null && number >= 0
    ? number
    : null;
};

const clamp = (value, min, max) => {
  if (!Number.isFinite(value)) return min;

  return Math.min(max, Math.max(min, value));
};

const toBoolean = (value, fallback) => {
  if (typeof value === "boolean") return value;

  if (typeof value === "number") {
    return value !== 0;
  }

  if (typeof value === "string") {
    const text = value.trim().toLowerCase();

    if (["true", "1", "yes", "on"].includes(text)) {
      return true;
    }

    if (["false", "0", "no", "off", ""].includes(text)) {
      return false;
    }
  }

  return fallback;
};

const isThenable = (value) =>
  value !== null &&
  (typeof value === "object" || typeof value === "function") &&
  typeof value.then === "function";

const compareText = (a, b) => {
  if (a === b) return 0;
  return a < b ? -1 : 1;
};

const getMimeEssence = (value) => {
  if (typeof value !== "string") return "";

  return value
    .split(";")[0]
    .trim()
    .toLowerCase();
};

const getSourceMimeFull = (source) => {
  const values = [source?.mimeType, source?.mime];

  for (const value of values) {
    if (typeof value === "string" && value.trim() !== "") {
      return value
        .trim()
        .toLowerCase()
        .replace(/\s*;\s*/g, "; ");
    }
  }

  return "";
};

const getSourceMime = (source) =>
  getMimeEssence(getSourceMimeFull(source));

const getExtension = (src) => {
  if (typeof src !== "string") return "";

  const input = src.trim();

  if (!input || /^(data|blob):/i.test(input)) {
    return "";
  }

  let pathname;

  try {
    pathname = new URL(
      input,
      "https://local.invalid/"
    ).pathname;
  } catch {
    return "";
  }

  const fileName = pathname.slice(
    pathname.lastIndexOf("/") + 1
  );

  const dot = fileName.lastIndexOf(".");

  return dot > 0
    ? fileName.slice(dot + 1).toLowerCase()
    : "";
};

const isAllowedSourceUrl = (value) => {
  if (typeof value !== "string") return false;

  const src = value.trim();

  if (
    src === "" ||
    src !== value ||
    src.includes("\\") ||
    /[\u0000-\u001F\u007F]/.test(src)
  ) {
    return false;
  }

  try {
    const url = new URL(
      src,
      "https://local.invalid/"
    );

    return (
      !url.username &&
      !url.password &&
      ["http:", "https:", "blob:"].includes(url.protocol)
    );
  } catch {
    return false;
  }
};

const isAudioVideoContainer = (mime, extension) => {
  const normalizedMime = getMimeEssence(mime);
  const [major, minor] = normalizedMime.split("/");

  if (
    major === "video" &&
    AV_CONTAINER_SUBTYPES.has(minor)
  ) {
    return true;
  }

  return AV_CONTAINER_EXTENSIONS.has(extension);
};

/* ---------- format identification ---------- */

const getFormatFromMime = (mime) =>
  MIME_FORMAT_MAP.get(mime) || null;

const getFormatFromExtension = (extension) =>
  EXTENSION_FORMAT_MAP.get(extension) || null;

const getSourceTypeFromExtension = (extension, assetType) => {
  if (!extension) return assetType;

  if (STREAM_EXTENSIONS.has(extension)) {
    return "stream";
  }

  if (AUDIO_ONLY_EXTENSIONS.has(extension)) {
    return "audio";
  }

  if (VIDEO_ONLY_EXTENSIONS.has(extension)) {
    return "video";
  }

  if (
    AMBIGUOUS_AV_EXTENSIONS.has(extension) &&
    (assetType === "audio" || assetType === "video")
  ) {
    return assetType;
  }

  const format = getFormatFromExtension(extension);

  if (!format) {
    return "unsupported";
  }

  if (
    MEDIA_TYPES.has(assetType) &&
    (FORMAT_ORDER[assetType] || []).includes(format)
  ) {
    return assetType;
  }

  for (const [type, formats] of Object.entries(FORMAT_ORDER)) {
    if (formats.includes(format)) {
      return type;
    }
  }

  return assetType;
};

const getSourceType = (source, assetType) => {
  const mime = getSourceMime(source);

  if (STREAM_MIME_TYPES.has(mime)) {
    return "stream";
  }

  if (mime.startsWith("image/")) {
    return "image";
  }

  if (mime.startsWith("audio/")) {
    return "audio";
  }

  if (mime.startsWith("video/")) {
    return "video";
  }

  if (mime) {
    if (GENERIC_CONTAINER_MIME_TYPES.has(mime)) {
      return getSourceTypeFromExtension(
        getExtension(source?.src),
        assetType
      );
    }

    /* An explicit non-media MIME type must not be overridden by a filename. */
    return "unsupported";
  }

  return getSourceTypeFromExtension(
    getExtension(source?.src),
    assetType
  );
};

const getMimeExtensionConsistency = (mime, extension) => {
  if (!mime || !extension) {
    return "unknown";
  }

  const mimeFormat = getFormatFromMime(mime);
  const extensionFormat = getFormatFromExtension(extension);
  const major = mime.split("/")[0];

  /* A known streaming MIME and a known file extension must agree. */
  if (STREAM_MIME_TYPES.has(mime)) {
    return STREAM_EXTENSIONS.has(extension)
      ? (mimeFormat === extensionFormat ? "match" : "mismatch")
      : getFormatFromExtension(extension)
        ? "mismatch"
        : "unknown";
  }

  if (STREAM_EXTENSIONS.has(extension)) {
    return mimeFormat
      ? "mismatch"
      : "unknown";
  }

  if (!mimeFormat || !extensionFormat) {
    return "unknown";
  }

  /* Ogg-related extensions are not interchangeable across media kinds. */
  if (
    OGG_FORMATS.has(mimeFormat) &&
    OGG_FORMATS.has(extensionFormat)
  ) {
    if (major === "audio") {
      return ["ogg", "opus"].includes(extensionFormat)
        ? "match"
        : "mismatch";
    }

    if (major === "video") {
      return ["ogg", "ogv"].includes(extensionFormat)
        ? "match"
        : "mismatch";
    }

    return "match";
  }

  /* MP4-family aliases must still respect audio-only/video-only suffixes. */
  if (
    major === "audio" &&
    VIDEO_ONLY_EXTENSIONS.has(extension)
  ) {
    return "mismatch";
  }

  if (
    major === "video" &&
    AUDIO_ONLY_EXTENSIONS.has(extension)
  ) {
    return "mismatch";
  }

  return formatsEquivalent(mimeFormat, extensionFormat)
    ? "match"
    : "mismatch";
};

const isSourceTypeAllowed = (
  sourceType,
  assetType,
  mime,
  extension
) => {
  if (sourceType === "unsupported") {
    return false;
  }

  if (sourceType === assetType) {
    return true;
  }

  if (sourceType === "stream") {
    return assetType === "audio" || assetType === "video";
  }

  if (
    assetType === "audio" &&
    sourceType === "video"
  ) {
    return isAudioVideoContainer(mime, extension);
  }

  return false;
};

/* ---------- network ---------- */

const getNetworkRank = (effectiveType, downlink) => {
  const normalized = normalizeText(effectiveType);

  let rank = NETWORK_RANKS[normalized] ?? 3;

  const speed = positiveNumber(downlink);

  if (speed !== null && speed < 0.5) {
    rank = Math.min(rank, 1);
  }

  return rank;
};

/* ---------- condition matching ---------- */

const normalizeConditionValue = (value) => {
  if (typeof value === "string") {
    return value.trim().toLowerCase();
  }

  if (typeof value === "boolean") {
    return value;
  }

  const number = toNumber(value);

  if (number !== null) {
    return number;
  }

  return value;
};

const valuesEqual = (a, b) => {
  const normalizedA = normalizeConditionValue(a);
  const normalizedB = normalizeConditionValue(b);

  if (
    typeof normalizedA === "boolean" ||
    typeof normalizedB === "boolean"
  ) {
    const booleanA = toBoolean(normalizedA, null);
    const booleanB = toBoolean(normalizedB, null);

    return (
      booleanA !== null &&
      booleanB !== null &&
      booleanA === booleanB
    );
  }

  return normalizedA === normalizedB;
};

// A "fa" condition also matches "fa-IR". Other keys must be equal.
const conditionMatches = (key, expected, actual) => {
  if (valuesEqual(expected, actual)) return true;

  if (key !== "locale") return false;

  const wanted = normalizeText(expected);
  const current = normalizeText(actual);

  return Boolean(wanted && current?.startsWith(`${wanted}-`));
};

const matchesConditions = (conditions, context) => {
  if (conditions === undefined || conditions === null) {
    return true;
  }

  if (
    typeof conditions !== "object" ||
    Array.isArray(conditions)
  ) {
    return false;
  }

  for (const [key, expectedValue] of Object.entries(conditions)) {
    if (
      expectedValue === undefined ||
      expectedValue === null ||
      expectedValue === "*"
    ) {
      continue;
    }

    const actualValue = context[key];

    if (
      actualValue === undefined ||
      actualValue === null ||
      normalizeText(actualValue) === "unknown"
    ) {
      return false;
    }

    if (Array.isArray(expectedValue)) {
      const matched = expectedValue.some(
        item => item === "*" || conditionMatches(key, item, actualValue)
      );

      if (!matched) return false;
    } else if (!conditionMatches(key, expectedValue, actualValue)) {
      return false;
    }
  }

  return true;
};

const conditionScore = (conditions) => {
  if (
    !conditions ||
    typeof conditions !== "object" ||
    Array.isArray(conditions)
  ) {
    return 0;
  }

  return Object.values(conditions).filter(value => {
    if (
      value === undefined ||
      value === null ||
      value === "*"
    ) {
      return false;
    }

    if (Array.isArray(value)) {
      return value.some(
        item =>
          item !== undefined &&
          item !== null &&
          item !== "*"
      );
    }

    return true;
  }).length;
};

/* ---------- context ---------- */

const normalizeContext = (suppliedContext = {}) => {
  if (
    suppliedContext === null ||
    typeof suppliedContext !== "object" ||
    Array.isArray(suppliedContext)
  ) {
    throw new TypeError(
      "Media selection context must be an object."
    );
  }

  const merged = {
    ...DEFAULT_CONTEXT,
    ...suppliedContext
  };

  const maxBitrate = positiveNumber(merged.maxBitrate);
  const targetWidth = positiveNumber(merged.targetWidth);

  const enforceMaxBitrate = toBoolean(
    merged.enforceMaxBitrate,
    false
  );

  if (enforceMaxBitrate && maxBitrate === null) {
    throw new TypeError(
      "maxBitrate must be a positive finite number when enforceMaxBitrate is true."
    );
  }

  return {
    ...merged,

    saveData: toBoolean(merged.saveData, false),

    allowUnknown: toBoolean(
      merged.allowUnknown,
      true
    ),

    enforceMaxBitrate,

    targetWidth: targetWidth === null
      ? null
      : Math.min(MAX_TARGET_WIDTH, targetWidth),

    devicePixelRatio: clamp(
      finiteNumber(merged.devicePixelRatio, 1),
      1,
      MAX_DEVICE_PIXEL_RATIO
    ),

    maxBitrate,

    downlink: positiveNumber(merged.downlink)
  };
};

/* ---------- browser context ---------- */

export function readBrowserContext() {
  const context = {};

  try {
    if (typeof navigator !== "undefined") {
      const connection =
        navigator.connection ||
        navigator.mozConnection ||
        navigator.webkitConnection;

      if (connection) {
        if (typeof connection.saveData === "boolean") {
          context.saveData = connection.saveData;
        }

        if (typeof connection.effectiveType === "string") {
          context.effectiveType = connection.effectiveType;
        }

        if (Number.isFinite(connection.downlink)) {
          context.downlink = connection.downlink;
        }
      }
    }
  } catch {
    /* Browser-specific Network Information APIs are optional. */
  }

  try {
    if (
      typeof window !== "undefined" &&
      Number.isFinite(window.devicePixelRatio)
    ) {
      context.devicePixelRatio = window.devicePixelRatio;
    }

    if (typeof window !== "undefined") {
      const viewport = window.visualViewport;

      if (
        viewport &&
        Number.isFinite(viewport.width) &&
        viewport.width > 0
      ) {
        context.targetWidth = Math.round(viewport.width);
      } else if (
        Number.isFinite(window.innerWidth) &&
        window.innerWidth > 0
      ) {
        context.targetWidth = window.innerWidth;
      }
    }
  } catch {
    /* Viewport information is optional and must not break selection. */
  }

  return context;
}

/* ---------- sorting ---------- */

const getId = (item) => {
  const id = item?.id;

  if (
    id !== undefined &&
    id !== null &&
    String(id).trim() !== ""
  ) {
    return String(id);
  }

  const src = item?.src;

  if (
    src !== undefined &&
    src !== null &&
    String(src).trim() !== ""
  ) {
    return String(src);
  }

  return "";
};

const compareNumberAsc = (a, b) => {
  if (a === b) return 0;
  return a < b ? -1 : 1;
};

const compareNumberDesc = (a, b) => {
  if (a === b) return 0;
  return a > b ? -1 : 1;
};

const compareVariants = (a, b) =>
  compareNumberDesc(
    conditionScore(a.conditions),
    conditionScore(b.conditions)
  ) ||
  compareNumberDesc(
    finiteNumber(a.priority, 0),
    finiteNumber(b.priority, 0)
  ) ||
  compareText(getId(a), getId(b));

const compareCandidates = (a, b) => {
  const aSupported = a.capability === true ? 1 : 0;
  const bSupported = b.capability === true ? 1 : 0;

  return (
    compareNumberDesc(aSupported, bSupported) ||
    /* Among unconfirmed sources, a plain file is safer than a stream. */
    compareNumberAsc(
      !aSupported && a.sourceType === "stream" ? 1 : 0,
      !bSupported && b.sourceType === "stream" ? 1 : 0
    ) ||
    compareNumberDesc(a.score, b.score) ||
    compareText(getId(a.source), getId(b.source))
  );
};

const comparePlacements = (a, b) =>
  compareNumberAsc(
    finiteNumber(a.order, 0),
    finiteNumber(b.order, 0)
  ) ||
  compareText(
    getId(a.placement),
    getId(b.placement)
  );

const toCapability = (value) =>
  value === true || value === false
    ? value
    : null;

/* ---------- format ranking ---------- */

const getSourceOrderRank = (
  source,
  sourceType,
  detectorRank = null
) => {
  if (
    Number.isFinite(detectorRank) &&
    detectorRank > 0
  ) {
    return detectorRank;
  }

  const mime = getSourceMime(source);
  const extension = getExtension(source.src);
  const format =
    getFormatFromMime(mime) ||
    getFormatFromExtension(extension);

  const formats = FORMAT_ORDER[sourceType] || [];
  const index = formats.indexOf(format);

  if (index < 0) {
    return UNKNOWN_FORMAT_RANK;
  }

  return Math.max(
    UNKNOWN_FORMAT_RANK + 1,
    FALLBACK_RANK_MAX -
      index * FALLBACK_RANK_STEP
  );
};

/* ---------- compatibility validation ---------- */

/*
 * Returns null for an invalid source, otherwise returns the source type
 * and the optional rank obtained from one detector.getFormat() call.
 */
const validateSourceCompatibility = (
  source,
  assetType,
  detector
) => {
  if (
    !source ||
    typeof source !== "object" ||
    Array.isArray(source)
  ) {
    return null;
  }

  if (source.enabled === false) {
    return null;
  }

  if (!isAllowedSourceUrl(source.src)) {
    return null;
  }

  const mime = getSourceMime(source);
  const extension = getExtension(source.src);

  const consistency = getMimeExtensionConsistency(
    mime,
    extension
  );

  if (consistency === "mismatch") {
    return null;
  }

  const sourceType = getSourceType(
    source,
    assetType
  );

  if (
    !isSourceTypeAllowed(
      sourceType,
      assetType,
      mime,
      extension
    )
  ) {
    return null;
  }

  let detectorRank = null;

  if (
    detector &&
    typeof detector.getFormat === "function"
  ) {
    try {
      const format = detector.getFormat({
        ...source,
        type: sourceType
      });

      /* getFormat() is a synchronous metadata method. */
      if (isThenable(format)) {
        return null;
      }

      if (
        format &&
        (
          format.mimeMatchesExtension === false ||
          format.kindMatchesMime === false
        )
      ) {
        return null;
      }

      if (
        format &&
        Number.isFinite(format.rank) &&
        format.rank > 0
      ) {
        detectorRank = format.rank;
      }
    } catch {
      return null;
    }
  }

  return {
    sourceType,
    detectorRank
  };
};

/* ---------- scoring ---------- */

const SCORE_WEIGHTS = Object.freeze({
  FORMAT_RANK_SCALE: 0.25,

  WIDTH_MATCH_BONUS: 20,
  WIDTH_OVERSIZE_PENALTY: 20,
  WIDTH_UNDERSIZE_PENALTY: 35,

  BITRATE_MATCH_BONUS: 15,
  BITRATE_EXCEED_PENALTY_MAX: 50,

  SAVE_DATA_SIZE_PENALTY_MAX: 35,
  SAVE_DATA_BITRATE_PENALTY_MAX: 30,

  SLOW_NETWORK_SIZE_PENALTY_MAX: 40,
  SLOW_NETWORK_BITRATE_PENALTY_MAX: 40,

  QUALITY_BONUS_MAX: 10
});

const QUALITY_MIN = 0;
const QUALITY_MAX = 100;

const isBitrateConstrainedType = (type) =>
  type === "audio" ||
  type === "video" ||
  type === "stream";

const getBitrateValue = (source) =>
  positiveNumber(source.bitrate);

const getSizeValue = (source) =>
  nonNegativeNumber(source.sizeBytes);

const getWidthValue = (source) =>
  positiveNumber(source.width);

const getQualityValue = (source) => {
  const quality = finiteNumber(source.quality);

  if (quality === null) {
    return null;
  }

  return clamp(
    quality,
    QUALITY_MIN,
    QUALITY_MAX
  );
};

/* ---------- probe cache ---------- */

/*
 * Concurrent calls with the same key share one Promise.
 * Cache entries are bounded, and a failed older request cannot delete
 * a newer entry that reused the same key after clearProbeCache().
 */
const probeCacheGetOrRun = (
  cache,
  key,
  runner
) => {
  if (cache.has(key)) {
    const existing = cache.get(key);

    /* Refresh insertion order for a small LRU-style cache. */
    cache.delete(key);
    cache.set(key, existing);

    return existing;
  }

  let promise;

  promise = Promise.resolve()
    .then(runner)
    .then(value => {
      const capability = toCapability(value);

      /* "Unknown" is not remembered, so it can be tried again. */
      if (capability === null && cache.get(key) === promise) {
        cache.delete(key);
      }

      return { value: capability };
    })
    .catch(error => {
      if (cache.get(key) === promise) {
        cache.delete(key);
      }

      throw error;
    });

  cache.set(key, promise);

  while (cache.size > MAX_PROBE_CACHE_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    cache.delete(oldestKey);
  }

  return promise;
};

/* ---------- MediaSelector ---------- */

export class MediaSelector {
  constructor({
    registry,
    detector = null
  } = {}) {
    if (
      !registry ||
      (typeof registry !== "object" &&
        typeof registry !== "function")
    ) {
      throw new TypeError(
        "MediaSelector requires a media registry object."
      );
    }

    for (const method of REGISTRY_METHODS) {
      if (typeof registry[method] !== "function") {
        throw new TypeError(
          `The media registry must have a ${method}() method.`
        );
      }
    }

    if (
      detector !== null &&
      (
        typeof detector !== "object" ||
        Array.isArray(detector)
      )
    ) {
      throw new TypeError(
        "detector must be an object or null."
      );
    }

    this.registry = registry;
    this.detector = detector;
    this._probeCache = new Map();
    this._destroyed = false;
  }

  #assertAlive() {
    if (this._destroyed || !this.registry) {
      throw new Error(
        "MediaSelector has been destroyed and can no longer be used."
      );
    }
  }

  #getAsset(assetId) {
    const asset = this.registry.getAsset(assetId);

    if (isThenable(asset)) {
      throw new TypeError(
        "registry.getAsset() must be synchronous."
      );
    }

    if (
      !asset ||
      typeof asset !== "object" ||
      Array.isArray(asset)
    ) {
      return null;
    }

    if (!MEDIA_TYPES.has(asset.type)) {
      return null;
    }

    return asset;
  }

  /* ---------- source normalization ---------- */

  #normalizeSource(source, sourceType) {
    return {
      ...source,
      type: sourceType
    };
  }

  /* ---------- synchronous capability ---------- */

  #getCapability(source, sourceType) {
    const detector = this.detector;

    if (!detector) {
      return null;
    }

    const normalizedSource = this.#normalizeSource(
      source,
      sourceType
    );

    const methods = [
      "canPlaySource",
      "isSupported",
      "canPlay"
    ];

    try {
      for (const method of methods) {
        if (typeof detector[method] !== "function") {
          continue;
        }

        const result = detector[method](normalizedSource);

        /* A Promise from a synchronous method is a detector contract error. */
        if (isThenable(result)) {
          return false;
        }

        return toCapability(result);
      }
    } catch {
      return false;
    }

    return null;
  }

  /* ---------- asynchronous capability ---------- */

  async #getCapabilityAsync(source, sourceType) {
    const detector = this.detector;

    if (!detector) {
      return null;
    }

    const normalizedSource = this.#normalizeSource(
      source,
      sourceType
    );

    const mime = getSourceMimeFull(source);

    const detectKey = JSON.stringify([
      "detect",
      sourceType,
      source.src,
      mime,
      String(source.codecs ?? "")
    ]);

    const probeKey = JSON.stringify([
      "probe-image",
      sourceType,
      mime
    ]);

    try {
      if (typeof detector.detectAsync === "function") {
        const result = await probeCacheGetOrRun(
          this._probeCache,
          detectKey,
          async () => {
            const response = await detector.detectAsync(
              normalizedSource
            );

            const supported =
              response !== null &&
              typeof response === "object" &&
              Object.prototype.hasOwnProperty.call(
                response,
                "supported"
              )
                ? response.supported
                : response;

            return toCapability(supported);
          }
        );

        if (result.value !== null) {
          return result.value;
        }
      }

      if (sourceType === "image" && mime) {
        const probeMethods = [
          detector.probeImageSupport,
          detector.probeImageDecoderSupport
        ];

        const probe = probeMethods.find(
          method => typeof method === "function"
        );

        if (probe) {
          const result = await probeCacheGetOrRun(
            this._probeCache,
            probeKey,
            () => probe.call(detector, getSourceMime(source))
          );

          if (result.value !== null) {
            return result.value;
          }
        }
      }
    } catch {
      return false;
    }

    return this.#getCapability(
      source,
      sourceType
    );
  }

  /* ---------- variants ---------- */

  #matchingVariants(asset, context) {
    const variants = Array.isArray(asset.variants)
      ? asset.variants
      : [];

    return variants
      .filter(variant =>
        variant &&
        typeof variant === "object" &&
        !Array.isArray(variant) &&
        variant.enabled !== false &&
        matchesConditions(
          variant.conditions,
          context
        )
      )
      .sort(compareVariants);
  }

  /* ---------- source scoring ---------- */

  #sourceScore(
    source,
    asset,
    context,
    detectorRank = null,
    sourceType = asset.type
  ) {
    let score = finiteNumber(
      source.priority,
      0
    );

    const formatRank = getSourceOrderRank(
      source,
      sourceType,
      detectorRank
    );

    score +=
      formatRank *
      SCORE_WEIGHTS.FORMAT_RANK_SCALE;

    const isImage = asset.type === "image";
    const isBitrateMedia = isBitrateConstrainedType(asset.type);

    /* Image dimensions */

    if (isImage) {
      const requiredWidth = context.targetWidth
        ? context.targetWidth * context.devicePixelRatio
        : null;

      const sourceWidth = getWidthValue(source);

      if (
        requiredWidth &&
        Number.isFinite(requiredWidth) &&
        sourceWidth
      ) {
        if (sourceWidth >= requiredWidth) {
          score +=
            SCORE_WEIGHTS.WIDTH_MATCH_BONUS;

          score -= Math.min(
            SCORE_WEIGHTS.WIDTH_OVERSIZE_PENALTY,
            (
              (sourceWidth - requiredWidth) /
              requiredWidth
            ) * 10
          );
        } else {
          score -= Math.min(
            SCORE_WEIGHTS.WIDTH_UNDERSIZE_PENALTY,
            (
              (requiredWidth - sourceWidth) /
              requiredWidth
            ) *
              SCORE_WEIGHTS.WIDTH_UNDERSIZE_PENALTY
          );
        }
      }
    }

    /* Bitrate preference */

    const bitrate = getBitrateValue(source);
    const maxBitrate = context.maxBitrate;

    if (
      isBitrateMedia &&
      bitrate !== null &&
      maxBitrate !== null
    ) {
      if (bitrate <= maxBitrate) {
        score +=
          SCORE_WEIGHTS.BITRATE_MATCH_BONUS;
      } else {
        score -= Math.min(
          SCORE_WEIGHTS.BITRATE_EXCEED_PENALTY_MAX,
          (
            (bitrate - maxBitrate) /
            maxBitrate
          ) * 30
        );
      }
    }

    /* Network preferences */

    const sizeBytes = getSizeValue(source);

    const slowNetwork =
      getNetworkRank(
        context.effectiveType,
        context.downlink
      ) <= 1;

    let sizePenalty = 0;
    let bitratePenalty = 0;

    if (context.saveData) {
      if (sizeBytes !== null) {
        sizePenalty = Math.max(
          sizePenalty,
          Math.min(
            SCORE_WEIGHTS.SAVE_DATA_SIZE_PENALTY_MAX,
            sizeBytes / 100000
          )
        );
      }

      if (bitrate !== null && isBitrateMedia) {
        bitratePenalty = Math.max(
          bitratePenalty,
          Math.min(
            SCORE_WEIGHTS.SAVE_DATA_BITRATE_PENALTY_MAX,
            bitrate / 10000
          )
        );
      }
    }

    if (slowNetwork) {
      if (sizeBytes !== null) {
        sizePenalty = Math.max(
          sizePenalty,
          Math.min(
            SCORE_WEIGHTS.SLOW_NETWORK_SIZE_PENALTY_MAX,
            sizeBytes / 80000
          )
        );
      }

      if (bitrate !== null && isBitrateMedia) {
        bitratePenalty = Math.max(
          bitratePenalty,
          Math.min(
            SCORE_WEIGHTS.SLOW_NETWORK_BITRATE_PENALTY_MAX,
            bitrate / 5000
          )
        );
      }
    }

    score -= sizePenalty + bitratePenalty;

    /* Quality preference */

    const quality = getQualityValue(source);

    if (quality !== null) {
      score +=
        (quality / QUALITY_MAX) *
        SCORE_WEIGHTS.QUALITY_BONUS_MAX;
    }

    return Number.isFinite(score)
      ? score
      : 0;
  }

  /* ---------- candidate construction ---------- */

  #buildCandidate(
    source,
    asset,
    context,
    capability,
    detectorRank = null,
    sourceType = asset.type
  ) {
    if (capability === false) {
      return null;
    }

    if (
      capability === null &&
      context.allowUnknown === false
    ) {
      return null;
    }

    if (
      context.enforceMaxBitrate &&
      isBitrateConstrainedType(asset.type)
    ) {
      const bitrate = getBitrateValue(source);

      if (bitrate === null) {
        return null;
      }

      if (bitrate > context.maxBitrate) {
        return null;
      }
    }

    return {
      source,
      capability,
      sourceType,

      score: this.#sourceScore(
        source,
        asset,
        context,
        detectorRank,
        sourceType
      )
    };
  }

  /* ---------- best candidate ---------- */

  #pickBest(candidates, assetType) {
    const valid = candidates
      .filter(Boolean)
      .sort(compareCandidates);

    if (valid.length === 0) {
      return null;
    }

    const selected = valid[0];

    const sourceType = getSourceType(
      selected.source,
      assetType
    );

    const confirmed =
      selected.capability === true;

    return {
      ...selected.source,

      capability: confirmed
        ? "supported"
        : "unknown",

      confirmed,
      sourceType
    };
  }

  /* ---------- synchronous source selection ---------- */

  #selectSource(asset, variant, context) {
    const sources = Array.isArray(variant.sources)
      ? variant.sources
      : [];

    const candidates = [];

    for (const source of sources) {
      const validation = validateSourceCompatibility(
        source,
        asset.type,
        this.detector
      );

      if (!validation) {
        continue;
      }

      const capability = this.#getCapability(
        source,
        validation.sourceType
      );

      candidates.push(
        this.#buildCandidate(
          source,
          asset,
          context,
          capability,
          validation.detectorRank,
          validation.sourceType
        )
      );
    }

    return this.#pickBest(
      candidates,
      asset.type
    );
  }

  /* ---------- asynchronous source selection ---------- */

  async #selectSourceAsync(
    asset,
    variant,
    context
  ) {
    const sources = Array.isArray(variant.sources)
      ? variant.sources
      : [];

    const candidates = await Promise.all(
      sources.map(async source => {
        const validation = validateSourceCompatibility(
          source,
          asset.type,
          this.detector
        );

        if (!validation) {
          return null;
        }

        const capability = await this.#getCapabilityAsync(
          source,
          validation.sourceType
        );

        this.#assertAlive();

        return this.#buildCandidate(
          source,
          asset,
          context,
          capability,
          validation.detectorRank,
          validation.sourceType
        );
      })
    );

    return this.#pickBest(
      candidates,
      asset.type
    );
  }

  /* ---------- direct asset selection ---------- */

  select(assetId, suppliedContext = {}) {
    this.#assertAlive();

    const context = normalizeContext(
      suppliedContext
    );

    const asset = this.#getAsset(assetId);

    if (!asset || asset.enabled === false) {
      return null;
    }

    for (const variant of this.#matchingVariants(
      asset,
      context
    )) {
      const source = this.#selectSource(
        asset,
        variant,
        context
      );

      if (source) {
        return {
          asset,
          variant,
          source,
          type: asset.type
        };
      }
    }

    return null;
  }

  async selectAsync(
    assetId,
    suppliedContext = {}
  ) {
    this.#assertAlive();

    const context = normalizeContext(
      suppliedContext
    );

    const asset = this.#getAsset(assetId);

    if (!asset || asset.enabled === false) {
      return null;
    }

    for (const variant of this.#matchingVariants(
      asset,
      context
    )) {
      const source = await this.#selectSourceAsync(
        asset,
        variant,
        context
      );

      this.#assertAlive();

      if (source) {
        return {
          asset,
          variant,
          source,
          type: asset.type
        };
      }
    }

    return null;
  }

  /* ---------- slot placement retrieval ---------- */

  #getSlotPlacements(slotId, context) {
    const slot = this.registry.getSlot(slotId);

    if (isThenable(slot)) {
      throw new TypeError(
        "registry.getSlot() must be synchronous."
      );
    }

    if (
      !slot ||
      typeof slot !== "object" ||
      Array.isArray(slot) ||
      slot.enabled === false
    ) {
      return {
        slot: null,
        placements: []
      };
    }

    if (!matchesConditions(slot.conditions, context)) {
      return {
        slot,
        placements: []
      };
    }

    const rawPlacements =
      this.registry.getPlacementsForSlot(slotId);

    if (isThenable(rawPlacements)) {
      throw new TypeError(
        "registry.getPlacementsForSlot() must be synchronous."
      );
    }

    if (
      rawPlacements !== null &&
      rawPlacements !== undefined &&
      !Array.isArray(rawPlacements)
    ) {
      throw new TypeError(
        "registry.getPlacementsForSlot() must return an array."
      );
    }

    const placements = (rawPlacements || []).filter(placement =>
      placement &&
      typeof placement === "object" &&
      !Array.isArray(placement) &&
      placement.enabled !== false &&
      matchesConditions(
        placement.conditions,
        context
      )
    );

    return {
      slot,
      placements
    };
  }

  /* ---------- synchronous slot selection ---------- */

  selectBySlot(
    slotId,
    suppliedContext = {}
  ) {
    this.#assertAlive();

    const context = normalizeContext(
      suppliedContext
    );

    const {
      slot,
      placements
    } = this.#getSlotPlacements(
      slotId,
      context
    );

    const results = [];

    for (const placement of placements) {
      const selected = this.select(
        placement.assetId,
        context
      );

      if (!selected) {
        continue;
      }

      results.push({
        ...selected,

        slot,
        placement,

        order: placement.order,
        role: placement.role,
        behavior: placement.behavior
      });
    }

    return results.sort(comparePlacements);
  }

  /* ---------- asynchronous slot selection ---------- */

  async selectBySlotAsync(
    slotId,
    suppliedContext = {}
  ) {
    this.#assertAlive();

    const context = normalizeContext(
      suppliedContext
    );

    const {
      slot,
      placements
    } = this.#getSlotPlacements(
      slotId,
      context
    );

    const results = await Promise.all(
      placements.map(async placement => {
        const selected = await this.selectAsync(
          placement.assetId,
          context
        );

        this.#assertAlive();

        if (!selected) {
          return null;
        }

        return {
          ...selected,

          slot,
          placement,

          order: placement.order,
          role: placement.role,
          behavior: placement.behavior
        };
      })
    );

    this.#assertAlive();

    return results
      .filter(Boolean)
      .sort(comparePlacements);
  }

  /* ---------- cache management ---------- */

  clearProbeCache() {
    if (this._probeCache) {
      this._probeCache.clear();
    }
  }

  destroy() {
    if (this._destroyed) {
      return;
    }

    this._destroyed = true;
    this.clearProbeCache();
    this.registry = null;
    this.detector = null;
  }
}

/* ---------- factory ---------- */

export function createMediaSelector(options = {}) {
  return new MediaSelector(options);
}

export default MediaSelector;
