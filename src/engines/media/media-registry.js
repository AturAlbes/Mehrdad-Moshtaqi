

const SUPPORTED_SCHEMA_VERSIONS = new Set([1, 2]);

const MEDIA_TYPES = new Set([
  "image",
  "audio",
  "video",
  "stream"
]);

const isObject = (value) =>
  value !== null &&
  typeof value === "object" &&
  !Array.isArray(value);

const asArray = (value) =>
  Array.isArray(value) ? value : [];

const cleanString = (value) =>
  typeof value === "string" ? value.trim() : "";

const normalizeConditions = (conditions) =>
  isObject(conditions) ? { ...conditions } : {};

const normalizeSource = (source, index = 0) => {
  if (!isObject(source)) {
    throw new TypeError("Media source must be an object.");
  }

  const src = cleanString(source.src);

  if (!src) {
    throw new TypeError("Media source requires a src value.");
  }

  return {
    id: cleanString(source.id) || `source-${index + 1}`,
    src,
    type: cleanString(source.type).toLowerCase(),
    mimeType: cleanString(source.mimeType).toLowerCase(),
    codecs: cleanString(source.codecs),
    width: Number.isFinite(source.width) ? source.width : null,
    height: Number.isFinite(source.height) ? source.height : null,
    bitrate: Number.isFinite(source.bitrate) ? source.bitrate : null,
    sizeBytes: Number.isFinite(source.sizeBytes)
      ? source.sizeBytes
      : null,
    quality: Number.isFinite(source.quality) ? source.quality : null,
    priority: Number.isFinite(source.priority) ? source.priority : 0,
    role: cleanString(source.role) || null,
    media: cleanString(source.media) || null
  };
};

const normalizeVariant = (variant, index = 0) => {
  if (!isObject(variant)) {
    throw new TypeError("Media variant must be an object.");
  }

  const sources = asArray(variant.sources).map(normalizeSource);

  if (sources.length === 0) {
    throw new TypeError("Every media variant requires at least one source.");
  }

  return {
    id: cleanString(variant.id) || `variant-${index + 1}`,
    conditions: normalizeConditions(variant.conditions),
    sources
  };
};

const normalizeAsset = (asset) => {
  if (!isObject(asset)) {
    throw new TypeError("Media asset must be an object.");
  }

  const id = cleanString(asset.id);
  const type = cleanString(asset.type).toLowerCase();

  if (!id) {
    throw new TypeError("Media asset requires an id.");
  }

  if (!MEDIA_TYPES.has(type)) {
    throw new TypeError(`Unsupported media type: ${type || "empty"}`);
  }

  const variants = asArray(asset.variants).map(normalizeVariant);

  if (variants.length === 0) {
    throw new TypeError(`Asset "${id}" requires at least one variant.`);
  }

  return {
    id,
    type,
    category: cleanString(asset.category) || null,
    description: cleanString(asset.description),
    priority: Number.isFinite(asset.priority) ? asset.priority : 0,
    tags: asArray(asset.tags).filter(
      (tag) => typeof tag === "string"
    ),
    metadata: isObject(asset.metadata) ? { ...asset.metadata } : {},
    variants
  };
};

const normalizeSlot = (slot) => {
  if (!isObject(slot)) {
    throw new TypeError("Media slot must be an object.");
  }

  const id = cleanString(slot.id);

  if (!id) {
    throw new TypeError("Media slot requires an id.");
  }

  const accepts = asArray(slot.accepts);

  return {
    id,
    page: cleanString(slot.page) || null,
    region: cleanString(slot.region) || null,

    // "*" means that the slot accepts every supported media type.
    accepts: accepts.length > 0
      ? accepts.map((type) => cleanString(type).toLowerCase())
      : ["*"],

    composition: cleanString(slot.composition) || "free",
    enabled: slot.enabled !== false,
    settings: isObject(slot.settings) ? { ...slot.settings } : {}
  };
};

const normalizePlacement = (placement) => {
  if (!isObject(placement)) {
    throw new TypeError("Media placement must be an object.");
  }

  const id = cleanString(placement.id);
  const assetId = cleanString(placement.assetId);
  const slotId = cleanString(placement.slotId);

  if (!id || !assetId || !slotId) {
    throw new TypeError(
      "Placement requires id, assetId and slotId."
    );
  }

  const behavior = isObject(placement.behavior)
    ? placement.behavior
    : {};

  return {
    id,
    assetId,
    slotId,
    enabled: placement.enabled !== false,
    order: Number.isFinite(placement.order) ? placement.order : 0,
    role: cleanString(placement.role) || "content",
    conditions: normalizeConditions(placement.conditions),

    behavior: {
      mode: cleanString(behavior.mode) || "overlay",
      preload: cleanString(behavior.preload) || "none",
      startPolicy: cleanString(behavior.startPolicy) || "manual",
      loop: behavior.loop === true,
      muted: behavior.muted === true,
      autoplay: behavior.autoplay === true,
      settings: isObject(behavior.settings)
        ? { ...behavior.settings }
        : {}
    }
  };
};

export class MediaRegistry {
  constructor(manifest = null) {
    this.schemaVersion = 2;
    this.assets = new Map();
    this.slots = new Map();
    this.placements = new Map();

    if (manifest) {
      this.load(manifest);
    }
  }

  load(manifest) {
    if (!isObject(manifest)) {
      throw new TypeError("Media manifest must be an object.");
    }

    const version = Number(manifest.schemaVersion || 1);

    if (!SUPPORTED_SCHEMA_VERSIONS.has(version)) {
      throw new Error(
        `Unsupported media manifest schema version: ${version}`
      );
    }

    this.assets.clear();
    this.slots.clear();
    this.placements.clear();

    if (version === 1) {
      this.#loadLegacyManifest(manifest);
      return this;
    }

    for (const rawSlot of asArray(manifest.slots)) {
      const slot = normalizeSlot(rawSlot);

      if (this.slots.has(slot.id)) {
        throw new Error(`Duplicate media slot id: ${slot.id}`);
      }

      this.slots.set(slot.id, slot);
    }

    for (const rawAsset of asArray(manifest.assets)) {
      const asset = normalizeAsset(rawAsset);

      if (this.assets.has(asset.id)) {
        throw new Error(`Duplicate media asset id: ${asset.id}`);
      }

      this.assets.set(asset.id, asset);
    }

    for (const rawPlacement of asArray(manifest.placements)) {
      const placement = normalizePlacement(rawPlacement);

      if (this.placements.has(placement.id)) {
        throw new Error(`Duplicate placement id: ${placement.id}`);
      }

      this.placements.set(placement.id, placement);
    }

    this.#validateReferences();

    return this;
  }

  #loadLegacyManifest(manifest) {
    for (const rawAsset of asArray(manifest.assets)) {
      const asset = normalizeAsset(rawAsset);

      if (this.assets.has(asset.id)) {
        throw new Error(`Duplicate media asset id: ${asset.id}`);
      }

      this.assets.set(asset.id, asset);

      const legacySlotId = cleanString(rawAsset.slot);

      if (!legacySlotId) {
        continue;
      }

      if (!this.slots.has(legacySlotId)) {
        this.slots.set(
          legacySlotId,
          normalizeSlot({
            id: legacySlotId,
            accepts: ["*"]
          })
        );
      }

      const placementId = `${asset.id}--legacy-placement`;

      this.placements.set(
        placementId,
        normalizePlacement({
          id: placementId,
          assetId: asset.id,
          slotId: legacySlotId,
          enabled: true,
          order: asset.priority,
          role: "content"
        })
      );
    }

    this.#validateReferences();
  }

  #validateReferences() {
    for (const placement of this.placements.values()) {
      if (!this.assets.has(placement.assetId)) {
        throw new Error(
          `Placement "${placement.id}" references missing asset "${placement.assetId}".`
        );
      }

      if (!this.slots.has(placement.slotId)) {
        throw new Error(
          `Placement "${placement.id}" references missing slot "${placement.slotId}".`
        );
      }

      const asset = this.assets.get(placement.assetId);
      const slot = this.slots.get(placement.slotId);

      if (
        !slot.accepts.includes("*") &&
        !slot.accepts.includes(asset.type)
      ) {
        throw new Error(
          `Slot "${slot.id}" does not accept media type "${asset.type}".`
        );
      }
    }
  }

  getAsset(id) {
    return this.assets.get(cleanString(id)) || null;
  }

  getSlot(id) {
    return this.slots.get(cleanString(id)) || null;
  }

  getPlacement(id) {
    return this.placements.get(cleanString(id)) || null;
  }

  getAssets() {
    return [...this.assets.values()];
  }

  getSlots() {
    return [...this.slots.values()];
  }

  getPlacements() {
    return [...this.placements.values()];
  }

  getPlacementsForSlot(slotId) {
    const id = cleanString(slotId);
    const slot = this.getSlot(id);

    if (!slot || !slot.enabled) {
      return [];
    }

    return [...this.placements.values()]
      .filter(
        (placement) =>
          placement.slotId === id &&
          placement.enabled &&
          this.assets.has(placement.assetId)
      )
      .sort((a, b) => a.order - b.order);
  }

  getAssetsForSlot(slotId) {
    return this.getPlacementsForSlot(slotId)
      .map((placement) => ({
        placement,
        asset: this.getAsset(placement.assetId)
      }))
      .filter((entry) => entry.asset !== null);
  }

  addAsset(rawAsset) {
    const asset = normalizeAsset(rawAsset);

    if (this.assets.has(asset.id)) {
      throw new Error(`Asset already exists: ${asset.id}`);
    }

    this.assets.set(asset.id, asset);
    return asset;
  }

  addSlot(rawSlot) {
    const slot = normalizeSlot(rawSlot);

    if (this.slots.has(slot.id)) {
      throw new Error(`Slot already exists: ${slot.id}`);
    }

    this.slots.set(slot.id, slot);
    return slot;
  }

  addPlacement(rawPlacement) {
    const placement = normalizePlacement(rawPlacement);

    if (this.placements.has(placement.id)) {
      throw new Error(`Placement already exists: ${placement.id}`);
    }

    const asset = this.getAsset(placement.assetId);
    const slot = this.getSlot(placement.slotId);

    if (!asset || !slot) {
      throw new Error(
        "Placement references an unknown asset or slot."
      );
    }

    if (
      !slot.accepts.includes("*") &&
      !slot.accepts.includes(asset.type)
    ) {
      throw new Error(
        `Slot "${slot.id}" does not accept "${asset.type}".`
      );
    }

    this.placements.set(placement.id, placement);
    return placement;
  }

  removePlacement(id) {
    return this.placements.delete(cleanString(id));
  }

  toJSON() {
    return {
      schemaVersion: 2,
      slots: this.getSlots(),
      assets: this.getAssets(),
      placements: this.getPlacements()
    };
  }
}

export function createMediaRegistry(manifest = null) {
  return new MediaRegistry(manifest);
}

export default MediaRegistry;
