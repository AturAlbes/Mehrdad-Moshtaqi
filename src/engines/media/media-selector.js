
/*
 * Mehrdad Moshtaqi Website
 * Media Selector
 * Version: 3.2.1
 *
 * Selects compatible media variants and sources.
 * Supports reusable assets and multiple placements per slot.
 *
 * Capability states:
 *   true  = confirmed supported
 *   false = confirmed unsupported or detector failure
 *   null  = unknown / not tested
 *
 * Detector errors always reject the source.
 *
 * Selection order:
 * 1. Matching variants, most specific first.
 * 2. Compatible sources, confirmed support first.
 * 3. Source score, then deterministic ID order.
 *
 * Disabled assets, variants, sources, slots and placements
 * are excluded when enabled === false.
 *
 * When enforceMaxBitrate is true:
 * - maxBitrate must be provided.
 * - sources without bitrate are rejected.
 * - sources above the limit are rejected.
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

/* ---------- format order ---------- */

const FORMAT_ORDER = Object.freeze({
  image: [
    "avif",
    "webp",
    "jxl",
    "jpg",
    "jpeg",
    "png",
    "apng",
    "svg",
    "gif",
    "bmp",
    "ico",
    "tif",
    "tiff",
    "heic",
    "heif"
  ],

  audio: [
    "opus",
    "m4a",
    "mp3",
    "ogg",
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
    "caf",
    "3gp"
  ],

  video: [
    "webm",
    "mp4",
    "m4v",
    "ogv",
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
    "3g2"
  ],

  stream: [
    "m3u8",
    "mpd"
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
  ["png", "png"],
  ["apng", "apng"],
  ["svg", "svg"],
  ["gif", "gif"],
  ["bmp", "bmp"],
  ["ico", "ico"],
  ["tif", "tiff"],
  ["tiff", "tiff"],
  ["heic", "heic"],
  ["heif", "heif"],

  /* Audio */
  ["opus", "opus"],
  ["m4a", "m4a"],
  ["mp3", "mp3"],
  ["ogg", "ogg"],
  ["oga", "ogg"],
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

  /* Video */
  ["webm", "webm"],
  ["mp4", "mp4"],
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
  ["3g2", "3g2"],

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
  ["audio/mpeg", "mp3"],
  ["audio/mp3", "mp3"],
  ["audio/ogg", "ogg"],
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

  /* Streaming */
  ["application/vnd.apple.mpegurl", "hls"],
  ["application/x-mpegurl", "hls"],
  ["audio/mpegurl", "hls"],
  ["audio/x-mpegurl", "hls"],
  ["application/dash+xml", "dash"]
]);

/*
 * Equivalent formats.
 *
 * These groups describe legitimate container and extension
 * relationships. They do NOT mean every format is interchangeable.
 */
const FORMAT_EQUIVALENCE = (() => {
  const groups = [
    ["ogg", "opus", "ogv"],
    ["mp4", "m4a"],
    ["ts"],
    ["3gp", "3g2"]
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

const STREAM_MIME_TYPES = new Set([
  "application/vnd.apple.mpegurl",
  "application/x-mpegurl",
  "audio/mpegurl",
  "audio/x-mpegurl",
  "application/dash+xml"
]);

const AV_CONTAINER_SUBTYPES = new Set([
  "mp4",
  "webm",
  "ogg",
  "3gpp",
  "3gpp2"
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

const getMimeEssence = (value) => {
  if (typeof value !== "string") return "";

  return value
    .split(";")[0]
    .trim()
    .toLowerCase();
};

const getSourceMime = (source) =>
  getMimeEssence(source?.mimeType || source?.mime || "");

const getExtension = (src) => {
  if (typeof src !== "string") return "";

  const input = src.trim();

  if (!input || /^(data|blob):/i.test(input)) {
    return "";
  }

  let pathname = input;

  try {
    pathname = new URL(
      input,
      "https://local.invalid/"
    ).pathname;
  } catch {
    pathname = input.split(/[?#]/, 1)[0];
  }

  const fileName = pathname.slice(
    pathname.lastIndexOf("/") + 1
  );

  const dot = fileName.lastIndexOf(".");

  return dot >= 0
    ? fileName.slice(dot + 1).toLowerCase()
    : "";
};

const isAudioVideoContainer = (mime) => {
  const [major, minor] = mime.split("/");

  return (
    (major === "audio" || major === "video") &&
    AV_CONTAINER_SUBTYPES.has(minor)
  );
};

/* ---------- format identification ---------- */

const getFormatFromMime = (mime) =>
  MIME_FORMAT_MAP.get(mime) || null;

const getFormatFromExtension = (extension) =>
  EXTENSION_FORMAT_MAP.get(extension) || null;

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

  const extension = getExtension(source?.src);

  if (extension) {
    if (STREAM_EXTENSIONS.has(extension)) {
      return "stream";
    }

    if (getFormatFromExtension(extension)) {
      for (const [type, formats] of Object.entries(FORMAT_ORDER)) {
        if (formats.includes(extension)) {
          return type;
        }
      }
    }
  }

  return assetType;
};

const getMimeExtensionConsistency = (mime, extension) => {
  if (!mime || !extension) {
    return "unknown";
  }

  const mimeFormat = getFormatFromMime(mime);
  const extensionFormat = getFormatFromExtension(extension);

  if (!mimeFormat || !extensionFormat) {
    return "unknown";
  }

  return formatsEquivalent(mimeFormat, extensionFormat)
    ? "match"
    : "mismatch";
};

const isSourceTypeAllowed = (
  sourceType,
  assetType,
  mime
) => {
  if (sourceType === assetType) {
    return true;
  }

  if (sourceType === "stream") {
    return assetType === "audio" || assetType === "video";
  }

  if (assetType === "audio" && sourceType === "video") {
    return isAudioVideoContainer(mime);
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
    return (
      toBoolean(normalizedA, normalizedA) ===
      toBoolean(normalizedB, normalizedB)
    );
  }

  return normalizedA === normalizedB;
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
      actualValue === "unknown"
    ) {
      return false;
    }

    if (Array.isArray(expectedValue)) {
      const matched = expectedValue.some(
        item => valuesEqual(item, actualValue)
      );

      if (!matched) return false;
    } else if (!valuesEqual(expectedValue, actualValue)) {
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

  return Object.values(conditions).filter(
    value =>
      value !== undefined &&
      value !== null &&
      value !== "*"
  ).length;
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

  const maxBitrate = nonNegativeNumber(merged.maxBitrate);

  const enforceMaxBitrate = toBoolean(
    merged.enforceMaxBitrate,
    false
  );

  if (enforceMaxBitrate && maxBitrate === null) {
    throw new TypeError(
      "maxBitrate is required when enforceMaxBitrate is true."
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

    targetWidth: positiveNumber(merged.targetWidth),

    devicePixelRatio: Math.max(
      1,
      finiteNumber(merged.devicePixelRatio, 1)
    ),

    maxBitrate,

    downlink: positiveNumber(merged.downlink)
  };
};

/* ---------- browser context ---------- */

export function readBrowserContext() {
  const context = {};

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

  return context;
}

/* ---------- sorting ---------- */

const getId = (item) => {
  const raw = item?.id ?? item?.src ?? "";
  const value = String(raw);

  return value.length > 0 ? value : "";
};

const compareVariants = (a, b) =>
  conditionScore(b.conditions) -
    conditionScore(a.conditions) ||

  finiteNumber(b.priority, 0) -
    finiteNumber(a.priority, 0) ||

  getId(a).localeCompare(getId(b));

const compareCandidates = (a, b) => {
  const aSupported = a.capability === true ? 1 : 0;
  const bSupported = b.capability === true ? 1 : 0;

  if (aSupported !== bSupported) {
    return bSupported - aSupported;
  }

  if (a.score !== b.score) {
    return b.score - a.score;
  }

  return getId(a.source).localeCompare(
    getId(b.source)
  );
};

const comparePlacements = (a, b) =>
  finiteNumber(a.order, 0) -
    finiteNumber(b.order, 0) ||

  getId(a.placement).localeCompare(
    getId(b.placement)
  );

const toCapability = (value) => {
  return value === true || value === false
    ? value
    : null;
};

/* ---------- format ranking ---------- */

const getSourceOrderRank = (
  source,
  assetType,
  detectorRank = null
) => {
  if (
    Number.isFinite(detectorRank) &&
    detectorRank > 0
  ) {
    return detectorRank;
  }

  const sourceType = getSourceType(source, assetType);
  const extension = getExtension(source.src);

  const formats = FORMAT_ORDER[sourceType] || [];
  const index = formats.indexOf(extension);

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
 * Returns:
 *   null       = invalid source
 *   object     = valid source with optional detector rank
 *
 * getFormat() is called only once per validation.
 * Its result is reused by scoring.
 */
const validateSourceCompatibility = (
  source,
  assetType,
  detector
) => {
  if (!source || typeof source !== "object") {
    return null;
  }

  if (source.enabled === false) {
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
      mime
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

const getBitrateValue = (source) =>
  nonNegativeNumber(source.bitrate);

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
 *
 * Values are normalized to:
 *   true / false / null
 *
 * Rejected promises are removed from the cache.
 */
const probeCacheGetOrRun = (
  cache,
  key,
  runner
) => {
  const existing = cache.get(key);

  if (existing) {
    return existing;
  }

  const promise = Promise.resolve()
    .then(runner)
    .then(value => ({
      value: toCapability(value)
    }))
    .catch(error => {
      cache.delete(key);
      throw error;
    });

  cache.set(key, promise);

  return promise;
};

/* ---------- MediaSelector ---------- */

export class MediaSelector {
  constructor({
    registry,
    detector = null
  } = {}) {
    if (!registry) {
      throw new TypeError(
        "MediaSelector requires a media registry."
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
        detector === null
      )
    ) {
      throw new TypeError(
        "detector must be an object or null."
      );
    }

    this.registry = registry;
    this.detector = detector;
    this._probeCache = new Map();
  }

  /* ---------- source normalization ---------- */

  #normalizeSource(source, assetType) {
    return {
      ...source,
      type: getSourceType(source, assetType)
    };
  }

  /* ---------- synchronous capability ---------- */

  #getCapability(source, assetType) {
    const detector = this.detector;

    if (!detector) {
      return null;
    }

    const normalizedSource = this.#normalizeSource(
      source,
      assetType
    );

    try {
      if (typeof detector.canPlaySource === "function") {
        return toCapability(
          detector.canPlaySource(normalizedSource)
        );
      }

      if (typeof detector.isSupported === "function") {
        return toCapability(
          detector.isSupported(normalizedSource)
        );
      }

      if (typeof detector.canPlay === "function") {
        return toCapability(
          detector.canPlay(normalizedSource)
        );
      }
    } catch {
      return false;
    }

    return null;
  }

  /* ---------- asynchronous capability ---------- */

  async #getCapabilityAsync(source, assetType) {
    const detector = this.detector;

    if (!detector) {
      return null;
    }

    const normalizedSource = this.#normalizeSource(
      source,
      assetType
    );

    const mime = getSourceMime(source);
    const type = normalizedSource.type;

    const detectKey = [
      "detect",
      type,
      source.src || "",
      mime
    ].join("|");

    const probeKey = [
      "probe",
      type,
      mime
    ].join("|");

    try {
      if (typeof detector.detectAsync === "function") {
        const result = await probeCacheGetOrRun(
          this._probeCache,
          detectKey,
          async () => {
            const response = await detector.detectAsync(
              normalizedSource
            );

            return toCapability(
              response?.supported ?? response
            );
          }
        );

        if (result.value !== null) {
          return result.value;
        }
      }

      if (type === "image" && mime) {
        const probe =
          detector.probeImageSupport ||
          detector.probeImageDecoderSupport;

        if (typeof probe === "function") {
          const result = await probeCacheGetOrRun(
            this._probeCache,
            probeKey,
            () => probe.call(detector, mime)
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
      assetType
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
    detectorRank = null
  ) {
    let score = finiteNumber(
      source.priority,
      0
    );

    const formatRank = getSourceOrderRank(
      source,
      asset.type,
      detectorRank
    );

    score +=
      formatRank *
      SCORE_WEIGHTS.FORMAT_RANK_SCALE;

    const isImage = asset.type === "image";

    const isAudioVideo =
      asset.type === "audio" ||
      asset.type === "video";

    /* Image dimensions */

    if (isImage) {
      const requiredWidth = context.targetWidth
        ? context.targetWidth *
          context.devicePixelRatio
        : null;

      const sourceWidth = getWidthValue(source);

      if (requiredWidth && sourceWidth) {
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
      isAudioVideo &&
      bitrate !== null &&
      maxBitrate !== null
    ) {
      if (bitrate <= maxBitrate) {
        score +=
          SCORE_WEIGHTS.BITRATE_MATCH_BONUS;
      } else {
        score -=
          maxBitrate > 0
            ? Math.min(
                SCORE_WEIGHTS.BITRATE_EXCEED_PENALTY_MAX,
                (
                  (bitrate - maxBitrate) /
                  maxBitrate
                ) * 30
              )
            : SCORE_WEIGHTS.BITRATE_EXCEED_PENALTY_MAX;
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

      if (bitrate !== null) {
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

      if (bitrate !== null) {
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
    detectorRank = null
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
      context.maxBitrate !== null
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

      score: this.#sourceScore(
        source,
        asset,
        context,
        detectorRank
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
        asset.type
      );

      candidates.push(
        this.#buildCandidate(
          source,
          asset,
          context,
          capability,
          validation.detectorRank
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
          asset.type
        );

        return this.#buildCandidate(
          source,
          asset,
          context,
          capability,
          validation.detectorRank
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
    const asset = this.registry.getAsset(assetId);

    if (!asset || asset.enabled === false) {
      return null;
    }

    const context = normalizeContext(
      suppliedContext
    );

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
    const asset = this.registry.getAsset(assetId);

    if (!asset || asset.enabled === false) {
      return null;
    }

    const context = normalizeContext(
      suppliedContext
    );

    for (const variant of this.#matchingVariants(
      asset,
      context
    )) {
      const source = await this.#selectSourceAsync(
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

  /* ---------- slot placement retrieval ---------- */

  #getSlotPlacements(slotId, context) {
    const slot = this.registry.getSlot(slotId);

    if (!slot || slot.enabled === false) {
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

    if (
      rawPlacements &&
      typeof rawPlacements.then === "function"
    ) {
      throw new TypeError(
        "getPlacementsForSlot() must be synchronous. " +
        "The current registry API returns placements synchronously."
      );
    }

    const placements = Array.from(
      rawPlacements || []
    ).filter(placement =>
      placement &&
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

    return results
      .filter(Boolean)
      .sort(comparePlacements);
  }

  /* ---------- cache management ---------- */

  clearProbeCache() {
    this._probeCache.clear();
  }

  destroy() {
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
