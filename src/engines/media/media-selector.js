

/*
 * Mehrdad Moshtaqi Website
 * Media Selector
 * Version: 1.1.0
 *
 * Selects compatible media variants and sources.
 * Supports multiple placements in a single slot.
 */

const DEFAULT_CONTEXT = {
  season: null,
  dayNight: null,
  theme: null,
  locale: null,
  device: null,
  saveData: false,
  effectiveType: null,
  downlink: null,
  targetWidth: null,
  maxBitrate: null
};

const asNumber = (value, fallback = null) =>
  Number.isFinite(value) ? value : fallback;

const normalizeText = (value) =>
  typeof value === "string"
    ? value.trim().toLowerCase()
    : null;

const matchesConditions = (conditions, context) => {
  if (!conditions || typeof conditions !== "object") {
    return true;
  }

  for (const [key, expected] of Object.entries(conditions)) {
    if (
      expected === undefined ||
      expected === null ||
      expected === "*"
    ) {
      continue;
    }

    const actual = context[key];

    if (
      actual === undefined ||
      actual === null ||
      actual === "unknown"
    ) {
      return false;
    }

    if (Array.isArray(expected)) {
      if (!expected.includes(actual)) {
        return false;
      }
    } else if (actual !== expected) {
      return false;
    }
  }

  return true;
};

const conditionScore = (conditions) => {
  if (!conditions || typeof conditions !== "object") {
    return 0;
  }

  return Object.values(conditions).filter(
    value =>
      value !== undefined &&
      value !== null &&
      value !== "*"
  ).length;
};

const getExtension = (src) => {
  if (typeof src !== "string") {
    return "";
  }

  const clean = src.split("?")[0].split("#")[0];
  const match = clean.match(/\.([a-z0-9]+)$/i);

  return match ? match[1].toLowerCase() : "";
};

const getMimeEssence = (value) =>
  String(value || "")
    .split(";")[0]
    .trim()
    .toLowerCase();

const getSourceType = (source, assetType) => {
  const mime = getMimeEssence(
    source.mimeType || source.mime || ""
  );

  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("audio/")) return "audio";
  if (mime.startsWith("video/")) return "video";

  if (
    mime === "application/vnd.apple.mpegurl" ||
    mime === "application/x-mpegurl" ||
    mime === "application/dash+xml"
  ) {
    return "stream";
  }

  return assetType;
};

const getNetworkRank = (effectiveType) => {
  const ranks = {
    "slow-2g": 0,
    "2g": 1,
    "3g": 2,
    "4g": 3
  };

  return ranks[normalizeText(effectiveType)] ?? 3;
};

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

export class MediaSelector {
  constructor({ registry, detector = null } = {}) {
    if (!registry) {
      throw new TypeError(
        "MediaSelector requires a media registry."
      );
    }

    this.registry = registry;
    this.detector = detector;
  }

  #getCapability(source, assetType) {
    if (!this.detector) {
      return null;
    }

    const normalizedSource = {
      ...source,
      type: getSourceType(source, assetType)
    };

    if (
      typeof this.detector.canPlaySource === "function"
    ) {
      return this.detector.canPlaySource(normalizedSource);
    }

    if (
      typeof this.detector.isSupported === "function"
    ) {
      return this.detector.isSupported(normalizedSource);
    }

    if (
      typeof this.detector.canPlay === "function"
    ) {
      return this.detector.canPlay(normalizedSource);
    }

    return null;
  }

  #selectVariant(asset, context) {
    const matching = asset.variants
      .filter(variant =>
        matchesConditions(variant.conditions, context)
      )
      .sort(
        (a, b) =>
          conditionScore(b.conditions) -
          conditionScore(a.conditions)
      );

    return matching[0] || null;
  }

  #getFormatRank(source, assetType) {
    if (
      this.detector &&
      typeof this.detector.getFormat === "function"
    ) {
      const format = this.detector.getFormat({
        ...source,
        type: getSourceType(source, assetType)
      });

      if (Number.isFinite(format.rank)) {
        return format.rank;
      }
    }

    const extension = getExtension(source.src);
    const order = FORMAT_ORDER[assetType] || [];
    const index = order.indexOf(extension);

    return index < 0
      ? 0
      : Math.max(0, 100 - index * 5);
  }

  #sourceScore(source, asset, context) {
    let score = Number(source.priority || 0);

    const formatRank = this.#getFormatRank(
      source,
      asset.type
    );

    score += formatRank * 0.25;

    const extension = getExtension(source.src);
    const networkRank = getNetworkRank(
      context.effectiveType
    );

    const targetWidth = asNumber(context.targetWidth);

    if (
      asset.type === "image" &&
      targetWidth &&
      source.width
    ) {
      if (source.width >= targetWidth) {
        score += 20;

        score -= Math.min(
          20,
          ((source.width - targetWidth) / targetWidth) * 10
        );
      } else {
        score -= Math.min(
          30,
          ((targetWidth - source.width) / targetWidth) * 30
        );
      }
    }

    const bitrate = asNumber(source.bitrate);
    const maxBitrate = asNumber(context.maxBitrate);

    if (bitrate && maxBitrate) {
      if (bitrate <= maxBitrate) {
        score += 15;
      } else {
        score -= Math.min(
          50,
          ((bitrate - maxBitrate) / maxBitrate) * 30
        );
      }
    }

    const sizeBytes = asNumber(source.sizeBytes);

    if (context.saveData) {
      if (sizeBytes) {
        score -= Math.min(35, sizeBytes / 100000);
      }

      if (bitrate) {
        score -= Math.min(30, bitrate / 10000);
      }
    } else if (networkRank <= 1) {
      if (bitrate) {
        score -= Math.min(40, bitrate / 5000);
      }

      if (sizeBytes) {
        score -= Math.min(40, sizeBytes / 80000);
      }
    }

    if (Number.isFinite(source.quality)) {
      score += Math.min(10, source.quality / 10);
    }

    if (
      asset.type === "stream" &&
      extension === "mpd"
    ) {
      score -= 2;
    }

    return score;
  }

  #selectSource(asset, variant, context) {
    const candidates = variant.sources
      .map(source => ({
        source,
        capability: this.#getCapability(
          source,
          asset.type
        )
      }))
      .filter(candidate =>
        candidate.capability !== false
      )
      .map(candidate => ({
        ...candidate,
        score: this.#sourceScore(
          candidate.source,
          asset,
          context
        )
      }))
      .sort((a, b) => {
        const aSupported = a.capability === true ? 1 : 0;
        const bSupported = b.capability === true ? 1 : 0;

        if (aSupported !== bSupported) {
          return bSupported - aSupported;
        }

        return b.score - a.score;
      });

    if (candidates.length === 0) {
      return null;
    }

    const selected = candidates[0];

    return {
      ...selected.source,
      capability: selected.capability === true
        ? "supported"
        : "unknown"
    };
  }

  select(assetId, suppliedContext = {}) {
    const asset = this.registry.getAsset(assetId);

    if (!asset) {
      return null;
    }

    const context = {
      ...DEFAULT_CONTEXT,
      ...suppliedContext
    };

    const variant = this.#selectVariant(asset, context);

    if (!variant) {
      return null;
    }

    const source = this.#selectSource(
      asset,
      variant,
      context
    );

    if (!source) {
      return null;
    }

    return {
      asset,
      variant,
      source,
      type: asset.type
    };
  }

  selectBySlot(slotId, suppliedContext = {}) {
    const slot = this.registry.getSlot(slotId);

    if (!slot || !slot.enabled) {
      return [];
    }

    const context = {
      ...DEFAULT_CONTEXT,
      ...suppliedContext
    };

    const placements = this.registry
      .getPlacementsForSlot(slotId)
      .filter(placement =>
        matchesConditions(
          placement.conditions,
          context
        )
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

    return results.sort(
      (a, b) => a.order - b.order
    );
  }
}

export function createMediaSelector(options = {}) {
  return new MediaSelector(options);
}

export default MediaSelector;
