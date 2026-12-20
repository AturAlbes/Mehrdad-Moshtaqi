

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
  typeof value === "string" ? value.trim().toLowerCase() : null;

const matchesConditions = (conditions, context) => {
  if (!conditions || typeof conditions !== "object") {
    return true;
  }

  for (const [key, expected] of Object.entries(conditions)) {
    if (expected === undefined || expected === null || expected === "*") {
      continue;
    }

    const actual = context[key];

    if (actual === undefined || actual === null || actual === "unknown") {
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
    (value) =>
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

const getSourceMime = (source) =>
  normalizeText(source.mimeType) ||
  normalizeText(source.type) ||
  "";

const getSourceType = (source, assetType) => {
  const mime = getSourceMime(source);

  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("audio/")) return "audio";
  if (mime.startsWith("video/")) return "video";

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

export class MediaSelector {
  constructor({ registry, detector = null } = {}) {
    if (!registry) {
      throw new TypeError("MediaSelector requires a media registry.");
    }

    this.registry = registry;
    this.detector = detector;
  }

  #canPlaySource(source, assetType) {
    if (!this.detector) {
      return true;
    }

    const type = getSourceType(source, assetType);

    if (typeof this.detector.canPlaySource === "function") {
      return this.detector.canPlaySource(source, type) !== false;
    }

    if (typeof this.detector.isSupported === "function") {
      return this.detector.isSupported(source, type) !== false;
    }

    if (typeof this.detector.canPlay === "function") {
      return this.detector.canPlay(source, type) !== false;
    }

    return true;
  }

  #selectVariant(asset, context) {
    const matching = asset.variants
      .filter((variant) =>
        matchesConditions(variant.conditions, context)
      )
      .sort(
        (a, b) =>
          conditionScore(b.conditions) -
          conditionScore(a.conditions)
      );

    return matching[0] || null;
  }

  #sourceScore(source, asset, context) {
    let score = Number(source.priority || 0);

    const extension = getExtension(source.src);
    const networkRank = getNetworkRank(context.effectiveType);

    const imageOrder = [
      "avif",
      "webp",
      "jxl",
      "jpg",
      "jpeg",
      "png",
      "apng",
      "gif",
      "svg",
      "bmp",
      "ico",
      "tif",
      "tiff",
      "heic",
      "heif"
    ];

    const audioOrder = [
      "opus",
      "ogg",
      "oga",
      "m4a",
      "mp3",
      "aac",
      "flac",
      "wav",
      "wave",
      "aiff",
      "mid",
      "midi",
      "amr",
      "caf",
      "3gp"
    ];

    const videoOrder = [
      "webm",
      "mp4",
      "m4v",
      "ogv",
      "mov",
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
    ];

    const order =
      asset.type === "image"
        ? imageOrder
        : asset.type === "audio"
          ? audioOrder
          : videoOrder;

    const formatIndex = order.indexOf(extension);

    if (formatIndex >= 0) {
      score += Math.max(0, 40 - formatIndex * 2);
    }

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
          (source.width - targetWidth) / targetWidth * 10
        );
      } else {
        score -= Math.min(
          30,
          (targetWidth - source.width) / targetWidth * 30
        );
      }
    }

    const bitrate = asNumber(source.bitrate);

    if (bitrate && context.maxBitrate) {
      if (bitrate <= context.maxBitrate) {
        score += 15;
      } else {
        score -= 30;
      }
    }

    if (context.saveData) {
      if (source.sizeBytes) {
        score -= Math.min(35, source.sizeBytes / 100000);
      }

      if (bitrate) {
        score -= Math.min(30, bitrate / 10000);
      }

      if (
        asset.type === "video" &&
        extension !== "webm" &&
        extension !== "mp4"
      ) {
        score -= 10;
      }
    } else if (networkRank <= 1) {
      if (bitrate) {
        score -= Math.min(40, bitrate / 5000);
      }

      if (source.sizeBytes) {
        score -= Math.min(40, source.sizeBytes / 80000);
      }
    }

    if (Number.isFinite(source.quality)) {
      score += Math.min(10, source.quality / 10);
    }

    return score;
  }

  #selectSource(asset, variant, context) {
    const candidates = variant.sources
      .filter((source) =>
        this.#canPlaySource(source, asset.type)
      )
      .map((source) => ({
        source,
        score: this.#sourceScore(source, asset, context)
      }))
      .sort((a, b) => b.score - a.score);

    return candidates[0]?.source || null;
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

    const source = this.#selectSource(asset, variant, context);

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
      .filter((placement) =>
        matchesConditions(placement.conditions, context)
      );

    const results = [];

    for (const placement of placements) {
      const selected = this.select(placement.assetId, context);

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

    return results.sort((a, b) => a.order - b.order);
  }
}

export function createMediaSelector(options = {}) {
  return new MediaSelector(options);
}

export default MediaSelector;
