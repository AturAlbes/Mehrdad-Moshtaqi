
/*
 * Mehrdad Moshtaqi Website
 * Media Selector
 * Version: 1.3.0
 *
 * Selects compatible media variants and sources.
 * Supports reusable assets and multiple placements per slot.
 *
 * Unknown browser capability is not treated as confirmed support.
 * Synchronous selection prefers confirmed sources.
 * Asynchronous selection can probe browser capabilities
 * (image decoders, audio capabilities) through the detector.
 *
 * Selection order:
 * 1. Variants whose conditions match the context are tried from the
 *    most specific to the most general.
 * 2. If a variant has no playable source, the next variant is tried
 *    (so a general fallback variant is used instead of silence).
 *
 * Tip: synchronous select() cannot confirm modern image formats
 * (avif, webp, jxl) until the detector has probed them. Use
 * selectAsync() / selectBySlotAsync(), or call
 * detector.getImageCapabilities() once at start-up.
 *
 * The context is not filled automatically. readBrowserContext()
 * reads connection and screen information for you:
 *   selector.select(id, { ...readBrowserContext(), season: "winter" })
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
  allowUnknown: true
});

/*
 * Fallback order, used only when no detector is available.
 */
const FORMAT_ORDER = {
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
};

const NETWORK_RANKS = {
  "slow-2g": 0,
  "2g": 1,
  "3g": 2,
  "4g": 3
};

const STREAM_EXTENSIONS = new Set(["m3u8", "mpd"]);

const STREAM_MIME_TYPES = new Set([
  "application/vnd.apple.mpegurl",
  "application/x-mpegurl",
  "audio/mpegurl",
  "audio/x-mpegurl",
  "application/dash+xml"
]);

/*
 * Containers that can hold audio or video, for example an
 * audio-only .mp4 or .webm file.
 */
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

const normalizeText = (value) => {
  if (typeof value !== "string") {
    return null;
  }

  return value.trim().toLowerCase();
};

const finiteNumber = (value, fallback = null) =>
  Number.isFinite(value) ? value : fallback;

const positiveNumber = (value) => {
  const number = finiteNumber(value);

  return number !== null && number > 0 ? number : null;
};

const nonNegativeNumber = (value) => {
  const number = finiteNumber(value);

  return number !== null && number >= 0 ? number : null;
};

const toBoolean = (value, fallback) => {
  if (typeof value === "boolean") {
    return value;
  }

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

const getExtension = (src) => {
  if (typeof src !== "string") {
    return "";
  }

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

const getMimeEssence = (value) =>
  String(value || "")
    .split(";")[0]
    .trim()
    .toLowerCase();

const getSourceMime = (source) =>
  getMimeEssence(source.mimeType || source.mime || "");

const isAudioVideoContainer = (mime) => {
  const [major, minor] = mime.split("/");

  return (
    (major === "audio" || major === "video") &&
    AV_CONTAINER_SUBTYPES.has(minor)
  );
};

/*
 * What kind of media this source really is.
 * A source without a MIME type falls back to its extension
 * (for streams) and then to the asset type.
 */
const getSourceType = (source, assetType) => {
  const mime = getSourceMime(source);

  if (STREAM_MIME_TYPES.has(mime)) return "stream";
  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("audio/")) return "audio";
  if (mime.startsWith("video/")) return "video";

  if (
    !mime &&
    STREAM_EXTENSIONS.has(getExtension(source.src))
  ) {
    return "stream";
  }

  return assetType;
};

/*
 * Can a source of this type be used by an asset of this type?
 * - same type: yes
 * - audio / video assets can be delivered as streams
 * - audio assets can use audio-only containers that are labelled
 *   as video (mp4, webm, ogg, 3gpp)
 */
const isSourceTypeAllowed = (sourceType, assetType, mime) => {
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

const getNetworkRank = (effectiveType, downlink) => {
  const normalized = normalizeText(effectiveType);

  let rank = NETWORK_RANKS[normalized] ?? 3;

  // A very low measured speed counts as a slow network.
  const speed = positiveNumber(downlink);

  if (speed !== null && speed < 0.5) {
    rank = Math.min(rank, 1);
  }

  return rank;
};

const normalizeConditionValue = (value) =>
  typeof value === "string"
    ? value.trim().toLowerCase()
    : value;

const matchesConditions = (conditions, context) => {
  if (
    conditions === undefined ||
    conditions === null
  ) {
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

    const actual = normalizeConditionValue(actualValue);

    if (Array.isArray(expectedValue)) {
      const matches = expectedValue.some(
        item => normalizeConditionValue(item) === actual
      );

      if (!matches) {
        return false;
      }
    } else if (
      normalizeConditionValue(expectedValue) !== actual
    ) {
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

  return {
    ...merged,
    saveData: toBoolean(merged.saveData, false),
    allowUnknown: toBoolean(merged.allowUnknown, true),
    targetWidth: positiveNumber(merged.targetWidth),
    devicePixelRatio: Math.max(
      1,
      finiteNumber(merged.devicePixelRatio, 1)
    ),
    maxBitrate: nonNegativeNumber(merged.maxBitrate),
    downlink: positiveNumber(merged.downlink)
  };
};

/*
 * Reads connection and screen information from the browser.
 * Returns only what the browser really reports.
 */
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

  return context;
}

const getId = (item) =>
  String(item?.id ?? item?.src ?? "");

const compareVariants = (a, b) =>
  conditionScore(b.conditions) -
    conditionScore(a.conditions) ||
  finiteNumber(Number(b.priority), 0) -
    finiteNumber(Number(a.priority), 0) ||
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

  return getId(a.source).localeCompare(getId(b.source));
};

const comparePlacements = (a, b) =>
  finiteNumber(a.order, 0) - finiteNumber(b.order, 0) ||
  getId(a.placement).localeCompare(getId(b.placement));

const toCapability = (value) =>
  value === true || value === false ? value : null;

const getSourceOrderRank = (source, assetType, detector) => {
  if (
    detector &&
    typeof detector.getFormat === "function"
  ) {
    const format = detector.getFormat({
      ...source,
      type: getSourceType(source, assetType)
    });

    // A rank of 0 means the detector does not know the format.
    if (Number.isFinite(format.rank) && format.rank > 0) {
      return format.rank;
    }
  }

  const extension = getExtension(source.src);
  const formats = FORMAT_ORDER[assetType] || [];
  const index = formats.indexOf(extension);

  return index < 0
    ? 0
    : Math.max(0, 100 - index * 5);
};

const validateSourceCompatibility = (
  source,
  assetType,
  detector
) => {
  if (!source || typeof source !== "object") {
    return false;
  }

  const sourceType = getSourceType(source, assetType);

  if (
    !isSourceTypeAllowed(
      sourceType,
      assetType,
      getSourceMime(source)
    )
  ) {
    return false;
  }

  if (
    detector &&
    typeof detector.getFormat === "function"
  ) {
    const format = detector.getFormat({
      ...source,
      type: sourceType
    });

    if (
      format.mimeMatchesExtension === false ||
      format.kindMatchesMime === false
    ) {
      return false;
    }
  }

  return true;
};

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
      typeof detector !== "object"
    ) {
      throw new TypeError(
        "detector must be an object or null."
      );
    }

    this.registry = registry;
    this.detector = detector;
  }

  #normalizeSource(source, assetType) {
    return {
      ...source,
      type: getSourceType(source, assetType)
    };
  }

  #getCapability(source, assetType) {
    const detector = this.detector;

    if (!detector) {
      return null;
    }

    const normalizedSource = this.#normalizeSource(
      source,
      assetType
    );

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

    return null;
  }

  /*
   * Slower, more thorough capability check.
   * Uses detector.detectAsync() when it exists, then image
   * probing, and finally the quick synchronous check.
   */
  async #getCapabilityAsync(source, assetType) {
    const detector = this.detector;

    if (!detector) {
      return null;
    }

    const normalizedSource = this.#normalizeSource(
      source,
      assetType
    );

    try {
      if (typeof detector.detectAsync === "function") {
        const result = await detector.detectAsync(
          normalizedSource
        );

        return toCapability(result?.supported);
      }

      if (normalizedSource.type === "image") {
        const probe =
          detector.probeImageSupport ||
          detector.probeImageDecoderSupport;

        if (typeof probe === "function") {
          const format =
            typeof detector.getFormat === "function"
              ? detector.getFormat(normalizedSource)
              : null;

          const mimeType = getMimeEssence(
            normalizedSource.mimeType ||
            normalizedSource.mime ||
            format?.mimeType ||
            ""
          );

          if (mimeType) {
            return toCapability(
              await probe.call(detector, mimeType)
            );
          }
        }
      }
    } catch {
      return null;
    }

    return this.#getCapability(source, assetType);
  }

  /*
   * All variants whose conditions match, most specific first.
   */
  #matchingVariants(asset, context) {
    const variants = Array.isArray(asset.variants)
      ? asset.variants
      : [];

    return variants
      .filter(variant =>
        variant &&
        matchesConditions(variant.conditions, context)
      )
      .sort(compareVariants);
  }

  #sourceScore(source, asset, context) {
    let score = finiteNumber(Number(source.priority), 0);

    const formatRank = getSourceOrderRank(
      source,
      asset.type,
      this.detector
    );

    score += formatRank * 0.25;

    const requiredWidth = context.targetWidth
      ? context.targetWidth * context.devicePixelRatio
      : null;

    const sourceWidth = positiveNumber(source.width);

    if (
      asset.type === "image" &&
      requiredWidth &&
      sourceWidth
    ) {
      if (sourceWidth >= requiredWidth) {
        score += 20;

        score -= Math.min(
          20,
          (
            (sourceWidth - requiredWidth) /
            requiredWidth
          ) * 10
        );
      } else {
        score -= Math.min(
          35,
          (
            (requiredWidth - sourceWidth) /
            requiredWidth
          ) * 35
        );
      }
    }

    const bitrate = nonNegativeNumber(source.bitrate);
    const maxBitrate = context.maxBitrate;

    if (bitrate !== null && maxBitrate !== null) {
      if (bitrate <= maxBitrate) {
        score += 15;
      } else {
        score -= maxBitrate > 0
          ? Math.min(
              50,
              ((bitrate - maxBitrate) / maxBitrate) * 30
            )
          : 50;
      }
    }

    const sizeBytes = nonNegativeNumber(source.sizeBytes);

    const slowNetwork = getNetworkRank(
      context.effectiveType,
      context.downlink
    ) <= 1;

    // Data saver and a slow network both punish heavy files.
    // When both apply, the stronger penalty is used.
    let sizePenalty = 0;
    let bitratePenalty = 0;

    if (context.saveData) {
      if (sizeBytes !== null) {
        sizePenalty = Math.max(
          sizePenalty,
          Math.min(35, sizeBytes / 100000)
        );
      }

      if (bitrate !== null) {
        bitratePenalty = Math.max(
          bitratePenalty,
          Math.min(30, bitrate / 10000)
        );
      }
    }

    if (slowNetwork) {
      if (sizeBytes !== null) {
        sizePenalty = Math.max(
          sizePenalty,
          Math.min(40, sizeBytes / 80000)
        );
      }

      if (bitrate !== null) {
        bitratePenalty = Math.max(
          bitratePenalty,
          Math.min(40, bitrate / 5000)
        );
      }
    }

    score -= sizePenalty + bitratePenalty;

    const quality = finiteNumber(source.quality);

    if (quality !== null) {
      score += Math.min(10, quality / 10);
    }

    return Number.isFinite(score) ? score : 0;
  }

  /*
   * Turns one source and its capability answer into a candidate,
   * or null if the source must not be used.
   */
  #buildCandidate(source, asset, context, capability) {
    if (capability === false) {
      return null;
    }

    if (
      capability === null &&
      context.allowUnknown === false
    ) {
      return null;
    }

    return {
      source,
      capability,
      score: this.#sourceScore(source, asset, context)
    };
  }

  #pickBest(candidates) {
    const valid = candidates
      .filter(Boolean)
      .sort(compareCandidates);

    if (valid.length === 0) {
      return null;
    }

    const selected = valid[0];

    return {
      ...selected.source,
      capability: selected.capability === true
        ? "supported"
        : "unknown"
    };
  }

  #selectSource(asset, variant, context) {
    const sources = Array.isArray(variant.sources)
      ? variant.sources
      : [];

    const candidates = [];

    for (const source of sources) {
      if (
        !validateSourceCompatibility(
          source,
          asset.type,
          this.detector
        )
      ) {
        continue;
      }

      candidates.push(
        this.#buildCandidate(
          source,
          asset,
          context,
          this.#getCapability(source, asset.type)
        )
      );
    }

    return this.#pickBest(candidates);
  }

  async #selectSourceAsync(asset, variant, context) {
    const sources = Array.isArray(variant.sources)
      ? variant.sources
      : [];

    const candidates = await Promise.all(
      sources.map(async source => {
        if (
          !validateSourceCompatibility(
            source,
            asset.type,
            this.detector
          )
        ) {
          return null;
        }

        return this.#buildCandidate(
          source,
          asset,
          context,
          await this.#getCapabilityAsync(
            source,
            asset.type
          )
        );
      })
    );

    return this.#pickBest(candidates);
  }

  select(assetId, suppliedContext = {}) {
    const asset = this.registry.getAsset(assetId);

    if (!asset) {
      return null;
    }

    const context = normalizeContext(suppliedContext);

    // Try variants from most specific to most general.
    // If one has no playable source, the next one is tried.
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

  async selectAsync(assetId, suppliedContext = {}) {
    const asset = this.registry.getAsset(assetId);

    if (!asset) {
      return null;
    }

    const context = normalizeContext(suppliedContext);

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

  #getSlotPlacements(slotId, context) {
    const slot = this.registry.getSlot(slotId);

    // Only an explicit enabled: false switches a slot off.
    if (!slot || slot.enabled === false) {
      return { slot: null, placements: [] };
    }

    const placements = Array.from(
      this.registry.getPlacementsForSlot(slotId) || []
    ).filter(placement =>
      placement &&
      matchesConditions(placement.conditions, context)
    );

    return { slot, placements };
  }

  selectBySlot(slotId, suppliedContext = {}) {
    const context = normalizeContext(suppliedContext);

    const { slot, placements } = this.#getSlotPlacements(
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

  async selectBySlotAsync(slotId, suppliedContext = {}) {
    const context = normalizeContext(suppliedContext);

    const { slot, placements } = this.#getSlotPlacements(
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
}

export function createMediaSelector(options = {}) {
  return new MediaSelector(options);
}

export default MediaSelector;
