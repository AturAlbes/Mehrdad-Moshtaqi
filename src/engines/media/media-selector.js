
/*
 * Mehrdad Moshtaqi Website
 * Media Selector
 * Version: 1.0.0
 *
 * Selects a compatible source for the current environment and network profile.
 */

const FORMAT_PREFERENCE = {
  image: [
    "avif",
    "webp",
    "jxl",
    "jpg",
    "jpeg",
    "png",
    "apng",
    "svg",
    "gif"
  ],

  audio: [
    "opus",
    "m4a",
    "mp3",
    "ogg",
    "oga",
    "aac",
    "flac",
    "wav"
  ],

  video: [
    "webm",
    "mp4",
    "m4v",
    "ogv",
    "mov"
  ],

  stream: [
    "m3u8",
    "mpd"
  ]
};

const NETWORK_LIMITS = {
  slow: 500000,
  "2g": 500000,
  "3g": 1500000,
  "4g": Infinity,
  fast: Infinity
};

function getExtension(src) {
  const clean = String(src || "")
    .split(/[?#]/, 1)[0];

  const name = clean.slice(
    clean.lastIndexOf("/") + 1
  );

  const index = name.lastIndexOf(".");

  return index < 0
    ? ""
    : name.slice(index + 1).toLowerCase();
}

function conditionScore(conditions, context) {
  let score = 0;

  for (const [key, expected] of Object.entries(
    conditions || {}
  )) {
    const actual = context[key];

    if (
      actual === undefined ||
      actual === null ||
      actual === "unknown"
    ) {
      return -1;
    }

    if (
      String(actual).toLowerCase() !==
      String(expected).toLowerCase()
    ) {
      return -1;
    }

    score += 10;
  }

  return score;
}

export class MediaSelector {
  constructor(options = {}) {
    if (!options.registry) {
      throw new TypeError(
        "MediaSelector requires a MediaRegistry instance."
      );
    }

    if (!options.detector) {
      throw new TypeError(
        "MediaSelector requires a MediaDetector instance."
      );
    }

    this.registry = options.registry;
    this.detector = options.detector;

    this.options = { ...options };
  }

  getNetworkProfile(context) {
    if (context.saveData) {
      return "slow";
    }

    const effectiveType = String(
      context.effectiveType || ""
    ).toLowerCase();

    if (
      NETWORK_LIMITS[effectiveType] !== undefined
    ) {
      return effectiveType;
    }

    if (Number.isFinite(context.downlink)) {
      return context.downlink < 0.7
        ? "slow"
        : context.downlink < 1.5
          ? "3g"
          : context.downlink < 5
            ? "4g"
            : "fast";
    }

    return "4g";
  }

  getQualityPreference(context) {
    if (context.saveData) {
      return "low";
    }

    return [
      "low",
      "balanced",
      "high"
    ].includes(context.quality)
      ? context.quality
      : "high";
  }

  getMatchingVariant(asset, context) {
    const ranked = asset.variants
      .map(variant => ({
        variant,
        score: conditionScore(
          variant.conditions,
          context
        )
      }))
      .filter(item => item.score >= 0)
      .sort((a, b) =>
        b.score - a.score ||
        b.variant.priority - a.variant.priority
      );

    return ranked[0]?.variant || null;
  }

  getSourceScore(source, assetType, context) {
    const extension = getExtension(source.src);

    const preference =
      FORMAT_PREFERENCE[assetType] || [];

    const extensionIndex =
      preference.indexOf(extension);

    const formatRank = extensionIndex < 0
      ? -10
      : preference.length - extensionIndex;

    const declaredRank =
      this.detector.getFormat(source).rank;

    const networkProfile =
      this.getNetworkProfile(context);

    const quality =
      this.getQualityPreference(context);

    let score =
      source.priority * 10 +
      formatRank * 3 +
      declaredRank / 10;

    if (quality === "low") {
      if (source.sizeBytes != null) {
        score -= source.sizeBytes / 100000;
      }

      if (source.bitrate != null) {
        score -= source.bitrate / 100;
      }

      if (
        [
          "avif",
          "webp",
          "opus",
          "webm"
        ].includes(extension)
      ) {
        score += 12;
      }
    } else if (quality === "high") {
      if (source.quality === "high") {
        score += 20;
      }

      if (source.quality === "low") {
        score -= 15;
      }
    }

    if (
      networkProfile === "slow" ||
      networkProfile === "2g"
    ) {
      if (source.sizeBytes != null) {
        score -= source.sizeBytes / 50000;
      }

      if (source.bitrate != null) {
        score -= source.bitrate / 50;
      }
    }

    if (
      assetType === "image" &&
      Number.isFinite(context.targetWidth) &&
      source.width
    ) {
      const width = Number(context.targetWidth);

      if (source.width < width) {
        score -= (width - source.width) / 20;
      }

      if (source.width > width * 2) {
        score -= (source.width - width * 2) / 100;
      }
    }

    if (
      assetType === "video" &&
      Number.isFinite(context.maxBitrate) &&
      source.bitrate
    ) {
      if (source.bitrate > context.maxBitrate) {
        score -= (
          source.bitrate - context.maxBitrate
        ) / 100;
      }
    }

    return score;
  }

  getCandidates(assetId, context = {}) {
    const asset = this.registry.get(assetId);

    if (!asset) return [];

    const variant = this.getMatchingVariant(
      asset,
      context
    );

    if (!variant) return [];

    return variant.sources
      .map(source => ({
        source,
        supported:
          this.detector.canPlaySource(source),

        score: this.getSourceScore(
          source,
          asset.type,
          context
        )
      }))
      .filter(
        item => item.supported !== false
      )
      .sort(
        (a, b) => b.score - a.score
      )
      .map(item => ({
        ...item.source,

        assetId: asset.id,
        slot: asset.slot,
        variantId: variant.id,

        support: item.supported === true
          ? "supported"
          : "unknown",

        score: item.score
      }));
  }

  select(assetId, context = {}) {
    const candidates = this.getCandidates(
      assetId,
      context
    );

    return candidates[0] || null;
  }

  selectBySlot(slot, context = {}) {
    const assets = this.registry.getBySlot(slot);

    const results = [];

    for (const asset of assets) {
      const selected = this.select(
        asset.id,
        context
      );

      if (selected) {
        results.push(selected);
      }
    }

    return results.sort(
      (a, b) => b.score - a.score
    );
  }
}

export function createMediaSelector(options = {}) {
  return new MediaSelector(options);
}

export default createMediaSelector;
