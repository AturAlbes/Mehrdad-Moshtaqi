

/*
 * Mehrdad Moshtaqi Website
 * Media Registry
 * Version: 1.2.0
 *
 * Validates and stores media assets, reusable slots and placements.
 * A slot is media-type agnostic unless its `accepts` list is restricted.
 * Loading is atomic: invalid manifests never replace the active registry.
 */

const SUPPORTED_SCHEMA_VERSIONS = new Set([1, 2]);
const MEDIA_TYPES = new Set(["image", "audio", "video", "stream"]);

const BEHAVIOR_MODES = new Set([
  "overlay",
  "parallel",
  "sequence",
  "replace",
  "independent"
]);

const PRELOAD_POLICIES = new Set([
  "none",
  "metadata",
  "auto",
  "eager"
]);

const START_POLICIES = new Set([
  "manual",
  "user-activation",
  "visible",
  "immediate",
  "scheduled"
]);

const isObject = (value) =>
  value !== null &&
  typeof value === "object" &&
  !Array.isArray(value);

const asArray = (value, label) => {
  if (value === undefined) return [];

  if (!Array.isArray(value)) {
    throw new TypeError(`${label} must be an array.`);
  }

  return value;
};

const cleanString = (value) =>
  typeof value === "string" ? value.trim() : "";

const finiteOrNull = (value) =>
  Number.isFinite(value) ? value : null;

const normalizeConditions = (conditions, label) => {
  if (conditions === undefined || conditions === null) {
    return {};
  }

  if (!isObject(conditions)) {
    throw new TypeError(
      `${label} conditions must be an object.`
    );
  }

  return { ...conditions };
};

const getMimeKind = (mimeType) => {
  const mime = cleanString(mimeType)
    .toLowerCase()
    .split(";")[0]
    .trim();

  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("audio/")) return "audio";
  if (mime.startsWith("video/")) return "video";

  if (
    [
      "application/vnd.apple.mpegurl",
      "application/x-mpegurl",
      "application/dash+xml"
    ].includes(mime)
  ) {
    return "stream";
  }

  return null;
};

const validateSourceUrl = (src, label) => {
  if (!src) {
    throw new TypeError(
      `${label} requires a source URL.`
    );
  }

  if (/[\u0000-\u001F\u007F]/.test(src)) {
    throw new TypeError(
      `${label} source URL contains invalid characters.`
    );
  }

  if (/^(javascript|vbscript|file|data):/i.test(src)) {
    throw new TypeError(
      `${label} uses a disallowed URL protocol.`
    );
  }

  if (src.startsWith("\\\\")) {
    throw new TypeError(
      `${label} contains an invalid network path.`
    );
  }

  return src;
};

const normalizeSource = (
  source,
  index,
  assetType,
  assetId
) => {
  if (!isObject(source)) {
    throw new TypeError(
      `Source ${index + 1} of asset "${assetId}" must be an object.`
    );
  }

  const src = validateSourceUrl(
    cleanString(source.src),
    `Source ${index + 1} of asset "${assetId}"`
  );

  const mimeType = cleanString(
    source.mimeType || source.mime
  ).toLowerCase();

  const declaredType =
    cleanString(source.type).toLowerCase() ||
    assetType;

  if (!MEDIA_TYPES.has(declaredType)) {
    throw new TypeError(
      `Source "${src}" has an unsupported media type.`
    );
  }

  if (declaredType !== assetType) {
    throw new TypeError(
      `Source "${src}" type "${declaredType}" does not match asset "${assetId}" type "${assetType}".`
    );
  }

  const mimeKind = getMimeKind(mimeType);

  if (mimeKind && mimeKind !== assetType) {
    throw new TypeError(
      `Source "${src}" MIME type does not match asset "${assetId}" type "${assetType}".`
    );
  }

  const width = finiteOrNull(source.width);
  const height = finiteOrNull(source.height);
  const bitrate = finiteOrNull(source.bitrate);
  const sizeBytes = finiteOrNull(source.sizeBytes);
  const quality = finiteOrNull(source.quality);
  const priority = finiteOrNull(source.priority) ?? 0;

  for (const [field, value] of Object.entries({
    width,
    height,
    bitrate,
    sizeBytes,
    quality
  })) {
    if (value !== null && value < 0) {
      throw new RangeError(
        `Source "${src}" has a negative ${field}.`
      );
    }
  }

  return {
    id: cleanString(source.id) || `source-${index + 1}`,
    src,
    type: declaredType,
    mimeType: mimeType || null,
    codecs: cleanString(source.codecs) || null,
    width,
    height,
    bitrate,
    sizeBytes,
    quality,
    priority,
    role: cleanString(source.role) || null,
    media: cleanString(source.media) || null
  };
};

const normalizeVariant = (
  variant,
  index,
  assetType,
  assetId
) => {
  if (!isObject(variant)) {
    throw new TypeError(
      `Variant ${index + 1} of asset "${assetId}" must be an object.`
    );
  }

  const id =
    cleanString(variant.id) ||
    `variant-${index + 1}`;

  const rawSources = asArray(
    variant.sources,
    `Sources in variant "${id}"`
  );

  if (rawSources.length === 0) {
    throw new TypeError(
      `Variant "${id}" of asset "${assetId}" requires at least one source.`
    );
  }

  const sourceIds = new Set();

  const sources = rawSources.map(
    (rawSource, sourceIndex) => {
      const normalized = normalizeSource(
        rawSource,
        sourceIndex,
        assetType,
        assetId
      );

      if (sourceIds.has(normalized.id)) {
        throw new Error(
          `Duplicate source id "${normalized.id}" in variant "${id}" of asset "${assetId}".`
        );
      }

      sourceIds.add(normalized.id);

      return normalized;
    }
  );

  return {
    id,
    conditions: normalizeConditions(
      variant.conditions,
      `Variant "${id}"`
    ),
    sources
  };
};

const normalizeAsset = (asset) => {
  if (!isObject(asset)) {
    throw new TypeError(
      "Media asset must be an object."
    );
  }

  const id = cleanString(asset.id);
  const type = cleanString(asset.type).toLowerCase();

  if (!id) {
    throw new TypeError(
      "Media asset requires an id."
    );
  }

  if (!MEDIA_TYPES.has(type)) {
    throw new TypeError(
      `Unsupported media type for asset "${id}": ${type || "empty"}`
    );
  }

  const rawVariants = asArray(
    asset.variants,
    `Variants of asset "${id}"`
  );

  if (rawVariants.length === 0) {
    throw new TypeError(
      `Asset "${id}" requires at least one variant.`
    );
  }

  const variantIds = new Set();

  const variants = rawVariants.map(
    (rawVariant, index) => {
      const variant = normalizeVariant(
        rawVariant,
        index,
        type,
        id
      );

      if (variantIds.has(variant.id)) {
        throw new Error(
          `Duplicate variant id "${variant.id}" in asset "${id}".`
        );
      }

      variantIds.add(variant.id);

      return variant;
    }
  );

  const tags = asArray(
    asset.tags,
    `Tags of asset "${id}"`
  );

  if (tags.some((tag) => typeof tag !== "string")) {
    throw new TypeError(
      `Tags of asset "${id}" must contain only strings.`
    );
  }

  return {
    id,
    type,
    category: cleanString(asset.category) || null,
    description: cleanString(asset.description),
    priority: finiteOrNull(asset.priority) ?? 0,
    tags: tags.map((tag) => tag.trim()).filter(Boolean),
    metadata: isObject(asset.metadata)
      ? { ...asset.metadata }
      : {},
    variants
  };
};

const normalizeSlot = (slot) => {
  if (!isObject(slot)) {
    throw new TypeError(
      "Media slot must be an object."
    );
  }

  const id = cleanString(slot.id);

  if (!id) {
    throw new TypeError(
      "Media slot requires an id."
    );
  }

  const rawAccepts =
    slot.accepts === undefined
      ? ["*"]
      : asArray(
          slot.accepts,
          `accepts of slot "${id}"`
        );

  const accepts = rawAccepts.map(
    (type) => cleanString(type).toLowerCase()
  );

  if (accepts.length === 0) {
    accepts.push("*");
  }

  if (
    accepts.some(
      (type) => type !== "*" && !MEDIA_TYPES.has(type)
    )
  ) {
    throw new TypeError(
      `Slot "${id}" contains an unsupported accepted media type.`
    );
  }

  if (accepts.includes("*") && accepts.length > 1) {
    throw new TypeError(
      `Slot "${id}" cannot combine "*" with specific media types.`
    );
  }

  const composition =
    cleanString(slot.composition) || "free";

  if (
    !new Set([
      "free",
      "stack",
      "sequence",
      "single"
    ]).has(composition)
  ) {
    throw new TypeError(
      `Slot "${id}" has an unsupported composition value.`
    );
  }

  return {
    id,
    page: cleanString(slot.page) || null,
    region: cleanString(slot.region) || null,
    accepts,
    composition,
    enabled: slot.enabled !== false,
    settings: isObject(slot.settings)
      ? { ...slot.settings }
      : {}
  };
};

const normalizePlacement = (placement) => {
  if (!isObject(placement)) {
    throw new TypeError(
      "Media placement must be an object."
    );
  }

  const id = cleanString(placement.id);
  const assetId = cleanString(placement.assetId);
  const slotId = cleanString(placement.slotId);

  if (!id || !assetId || !slotId) {
    throw new TypeError(
      "Placement requires id, assetId and slotId."
    );
  }

  const rawBehavior =
    placement.behavior === undefined
      ? {}
      : placement.behavior;

  if (!isObject(rawBehavior)) {
    throw new TypeError(
      `Behavior of placement "${id}" must be an object.`
    );
  }

  const mode =
    cleanString(rawBehavior.mode) || "overlay";

  const preload =
    cleanString(rawBehavior.preload) || "none";

  const startPolicy =
    cleanString(rawBehavior.startPolicy) || "manual";

  if (!BEHAVIOR_MODES.has(mode)) {
    throw new TypeError(
      `Placement "${id}" has an unsupported behavior mode.`
    );
  }

  if (!PRELOAD_POLICIES.has(preload)) {
    throw new TypeError(
      `Placement "${id}" has an unsupported preload policy.`
    );
  }

  if (!START_POLICIES.has(startPolicy)) {
    throw new TypeError(
      `Placement "${id}" has an unsupported start policy.`
    );
  }

  return {
    id,
    assetId,
    slotId,
    enabled: placement.enabled !== false,
    order: finiteOrNull(placement.order) ?? 0,
    role: cleanString(placement.role) || "content",
    conditions: normalizeConditions(
      placement.conditions,
      `Placement "${id}"`
    ),

    behavior: {
      mode,
      preload,
      startPolicy,
      loop: rawBehavior.loop === true,
      muted: rawBehavior.muted === true,
      autoplay: rawBehavior.autoplay === true,
      settings: isObject(rawBehavior.settings)
        ? { ...rawBehavior.settings }
        : {}
    }
  };
};

const createEmptyMaps = () => ({
  assets: new Map(),
  slots: new Map(),
  placements: new Map()
});

const assertUnique = (map, item, kind) => {
  if (map.has(item.id)) {
    throw new Error(
      `Duplicate media ${kind} id: ${item.id}`
    );
  }

  map.set(item.id, item);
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
      throw new TypeError(
        "Media manifest must be an object."
      );
    }

    const version =
      manifest.schemaVersion === undefined
        ? 1
        : Number(manifest.schemaVersion);

    if (!SUPPORTED_SCHEMA_VERSIONS.has(version)) {
      throw new Error(
        `Unsupported media manifest schema version: ${version}`
      );
    }

    const next = createEmptyMaps();

    if (version === 2) {
      for (const rawSlot of asArray(
        manifest.slots,
        "Manifest slots"
      )) {
        assertUnique(
          next.slots,
          normalizeSlot(rawSlot),
          "slot"
        );
      }

      for (const rawAsset of asArray(
        manifest.assets,
        "Manifest assets"
      )) {
        assertUnique(
          next.assets,
          normalizeAsset(rawAsset),
          "asset"
        );
      }

      for (const rawPlacement of asArray(
        manifest.placements,
        "Manifest placements"
      )) {
        assertUnique(
          next.placements,
          normalizePlacement(rawPlacement),
          "placement"
        );
      }
    } else {
      for (const rawAsset of asArray(
        manifest.assets,
        "Legacy manifest assets"
      )) {
        const asset = normalizeAsset(rawAsset);

        assertUnique(next.assets, asset, "asset");

        const legacySlotId = cleanString(rawAsset.slot);

        if (!legacySlotId) {
          continue;
        }

        if (!next.slots.has(legacySlotId)) {
          next.slots.set(
            legacySlotId,
            normalizeSlot({
              id: legacySlotId,
              accepts: ["*"]
            })
          );
        }

        const placementId =
          `${asset.id}--legacy-placement`;

        assertUnique(
          next.placements,
          normalizePlacement({
            id: placementId,
            assetId: asset.id,
            slotId: legacySlotId,
            order: asset.priority
          }),
          "placement"
        );
      }
    }

    this.#validateReferences(next);

    // Commit only after every item and reference has passed validation.
    this.assets = next.assets;
    this.slots = next.slots;
    this.placements = next.placements;

    return this;
  }

  #validateReferences(maps = this) {
    for (const placement of maps.placements.values()) {
      const asset = maps.assets.get(placement.assetId);
      const slot = maps.slots.get(placement.slotId);

      if (!asset) {
        throw new Error(
          `Placement "${placement.id}" references missing asset "${placement.assetId}".`
        );
      }

      if (!slot) {
        throw new Error(
          `Placement "${placement.id}" references missing slot "${placement.slotId}".`
        );
      }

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
      .sort(
        (a, b) =>
          a.order - b.order ||
          a.id.localeCompare(b.id)
      );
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
      throw new Error(
        `Asset already exists: ${asset.id}`
      );
    }

    this.assets.set(asset.id, asset);

    return asset;
  }

  addSlot(rawSlot) {
    const slot = normalizeSlot(rawSlot);

    if (this.slots.has(slot.id)) {
      throw new Error(
        `Slot already exists: ${slot.id}`
      );
    }

    this.slots.set(slot.id, slot);

    return slot;
  }

  addPlacement(rawPlacement) {
    const placement = normalizePlacement(rawPlacement);

    if (this.placements.has(placement.id)) {
      throw new Error(
        `Placement already exists: ${placement.id}`
      );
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
