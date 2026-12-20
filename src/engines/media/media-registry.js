
/*
 * Mehrdad Moshtaqi Website
 * Media Registry
 * Version: 1.0.0
 *
 * Canonical manifest shape:
 * { schemaVersion: 1, assets: [{ id, type, slot, variants: [...] }] }
 */

const VALID_MEDIA_TYPES = new Set([
  "image",
  "audio",
  "video",
  "stream"
]);

function isPlainObject(value) {
  return Boolean(value) &&
    typeof value === "object" &&
    !Array.isArray(value);
}

function numericOrNull(value) {
  if (
    value === undefined ||
    value === null ||
    value === ""
  ) {
    return null;
  }

  const number = Number(value);

  return Number.isFinite(number)
    ? number
    : null;
}

function normalizeConditions(value) {
  if (value == null) return {};

  if (!isPlainObject(value)) {
    throw new TypeError(
      "Variant conditions must be an object."
    );
  }

  const allowed = [
    "season",
    "dayNight",
    "theme",
    "locale",
    "device"
  ];

  const result = {};

  for (const key of allowed) {
    if (
      value[key] !== undefined &&
      value[key] !== null &&
      value[key] !== ""
    ) {
      result[key] = String(value[key]).toLowerCase();
    }
  }

  return result;
}

function normalizeSource(source, assetType, index) {
  if (!isPlainObject(source)) {
    throw new TypeError(
      "Every media source must be an object."
    );
  }

  const src = String(
    source.src || source.url || ""
  ).trim();

  if (!src) {
    throw new TypeError(
      "Media source is missing src."
    );
  }

  const mimeType =
    source.mimeType ||
    source.mime ||
    null;

  const type = String(
    source.type || assetType
  ).toLowerCase();

  if (!VALID_MEDIA_TYPES.has(type)) {
    throw new TypeError(
      `Unsupported media source type: ${type}`
    );
  }

  return {
    id: String(
      source.id || `source-${index + 1}`
    ),

    src,
    type,

    mimeType: mimeType
      ? String(mimeType).trim().toLowerCase()
      : null,

    codecs: source.codecs
      ? String(source.codecs).trim()
      : null,

    width: numericOrNull(source.width),
    height: numericOrNull(source.height),
    bitrate: numericOrNull(source.bitrate),
    sizeBytes: numericOrNull(source.sizeBytes),

    quality: source.quality
      ? String(source.quality).toLowerCase()
      : "balanced",

    priority: Number.isFinite(Number(source.priority))
      ? Number(source.priority)
      : 0,

    role: source.role
      ? String(source.role).toLowerCase()
      : null,

    media: source.media
      ? String(source.media)
      : null
  };
}

function normalizeVariant(variant, assetType, index) {
  if (!isPlainObject(variant)) {
    throw new TypeError(
      "Every media variant must be an object."
    );
  }

  if (
    !Array.isArray(variant.sources) ||
    variant.sources.length === 0
  ) {
    throw new TypeError(
      "Every media variant must contain at least one source."
    );
  }

  return {
    id: String(
      variant.id || `variant-${index + 1}`
    ),

    conditions: normalizeConditions(
      variant.conditions
    ),

    priority: Number.isFinite(Number(variant.priority))
      ? Number(variant.priority)
      : 0,

    sources: variant.sources.map(
      (source, sourceIndex) =>
        normalizeSource(
          source,
          assetType,
          sourceIndex
        )
    )
  };
}

function normalizeAsset(asset) {
  if (!isPlainObject(asset)) {
    throw new TypeError(
      "Every media asset must be an object."
    );
  }

  const id = String(asset.id || "").trim();
  const type = String(asset.type || "").toLowerCase();

  if (!id) {
    throw new TypeError(
      "Media asset is missing id."
    );
  }

  if (!VALID_MEDIA_TYPES.has(type)) {
    throw new TypeError(
      `Media asset "${id}" has an invalid type.`
    );
  }

  let variants = Array.isArray(asset.variants)
    ? asset.variants.map(
        (variant, index) =>
          normalizeVariant(variant, type, index)
      )
    : [];

  if (
    variants.length === 0 &&
    Array.isArray(asset.sources) &&
    asset.sources.length > 0
  ) {
    variants = [{
      id: `${id}-default`,
      conditions: {},
      priority: 0,

      sources: asset.sources.map(
        (source, index) =>
          normalizeSource(source, type, index)
      )
    }];
  }

  if (variants.length === 0) {
    throw new TypeError(
      `Media asset "${id}" has no variants or sources.`
    );
  }

  return {
    id,
    type,

    slot: asset.slot
      ? String(asset.slot).trim()
      : null,

    description: asset.description
      ? String(asset.description)
      : "",

    priority: Number.isFinite(Number(asset.priority))
      ? Number(asset.priority)
      : 0,

    variants
  };
}

export class MediaRegistry {
  constructor(options = {}) {
    this.options = { ...options };

    this.assets = new Map();
    this.slots = new Map();

    this.version = null;
  }

  load(manifest, options = {}) {
    if (!isPlainObject(manifest)) {
      throw new TypeError(
        "Media manifest must be an object."
      );
    }

    const schemaVersion = Number(
      manifest.schemaVersion
    );

    if (schemaVersion !== 1) {
      throw new Error(
        `Unsupported media manifest schemaVersion: ${manifest.schemaVersion}`
      );
    }

    if (!Array.isArray(manifest.assets)) {
      throw new TypeError(
        "Media manifest must contain an assets array."
      );
    }

    const nextAssets = new Map();
    const nextSlots = new Map();

    for (const rawAsset of manifest.assets) {
      const asset = normalizeAsset(rawAsset);

      if (nextAssets.has(asset.id)) {
        throw new Error(
          `Duplicate media asset id: ${asset.id}`
        );
      }

      nextAssets.set(asset.id, asset);

      if (asset.slot) {
        const ids = nextSlots.get(asset.slot) || [];

        ids.push(asset.id);
        nextSlots.set(asset.slot, ids);
      }
    }

    if (options.replace !== false) {
      this.assets = nextAssets;
      this.slots = nextSlots;
    } else {
      for (const [id, asset] of nextAssets) {
        if (this.assets.has(id)) {
          throw new Error(
            `Media asset already registered: ${id}`
          );
        }

        this.assets.set(id, asset);
      }

      for (const [slot, ids] of nextSlots) {
        const existing = this.slots.get(slot) || [];

        this.slots.set(
          slot,
          [...existing, ...ids]
        );
      }
    }

    this.version = schemaVersion;

    return this.getStats();
  }

  register(asset) {
    const normalized = normalizeAsset(asset);

    if (this.assets.has(normalized.id)) {
      throw new Error(
        `Media asset already registered: ${normalized.id}`
      );
    }

    this.assets.set(
      normalized.id,
      normalized
    );

    if (normalized.slot) {
      const ids = this.slots.get(normalized.slot) || [];

      ids.push(normalized.id);

      this.slots.set(
        normalized.slot,
        ids
      );
    }

    return normalized;
  }

  get(id) {
    return this.assets.get(String(id)) || null;
  }

  getBySlot(slot) {
    const ids = this.slots.get(String(slot)) || [];

    return ids
      .map(id => this.assets.get(id))
      .filter(Boolean);
  }

  getAll() {
    return [...this.assets.values()];
  }

  remove(id) {
    const asset = this.assets.get(String(id));

    if (!asset) return false;

    this.assets.delete(String(id));

    if (asset.slot) {
      const remaining = (
        this.slots.get(asset.slot) || []
      ).filter(
        assetId => assetId !== asset.id
      );

      if (remaining.length) {
        this.slots.set(asset.slot, remaining);
      } else {
        this.slots.delete(asset.slot);
      }
    }

    return true;
  }

  clear() {
    this.assets.clear();
    this.slots.clear();

    this.version = null;
  }

  getStats() {
    return {
      schemaVersion: this.version,

      assetCount: this.assets.size,
      slotCount: this.slots.size,

      variantCount: [...this.assets.values()]
        .reduce(
          (total, asset) =>
            total + asset.variants.length,
          0
        ),

      sourceCount: [...this.assets.values()]
        .reduce(
          (total, asset) =>
            total +
            asset.variants.reduce(
              (count, variant) =>
                count + variant.sources.length,
              0
            ),
          0
        )
    };
  }
}

export function createMediaRegistry(options = {}) {
  return new MediaRegistry(options);
}

export default createMediaRegistry;
