
/*
 * Mehrdad Moshtaqi Website
 * Media Registry
 * Version: 1.3.0
 *
 * Validates and stores media assets, reusable slots and placements.
 * A slot is media-type agnostic unless its `accepts` list is restricted.
 * Loading is atomic: invalid manifests never replace the active registry.
 *
 * What is stored is a private, frozen copy of the manifest. Nothing
 * returned by the registry can be edited in place, and later changes to
 * the original manifest object do not leak into the registry.
 *
 * Problems that do not stop loading, but probably need attention
 * (for example autoplay with sound, or an asset with no general
 * variant), are collected and can be read with getWarnings().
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

const COMPOSITIONS = new Set([
  "free",
  "stack",
  "sequence",
  "single"
]);

/*
 * Condition keys the media selector understands by default.
 * Other keys are allowed (the context can be extended) but produce
 * a warning, because they are often typos.
 */
const KNOWN_CONDITION_KEYS = new Set([
  "season",
  "dayNight",
  "theme",
  "locale",
  "device",
  "saveData",
  "effectiveType",
  "downlink",
  "targetWidth",
  "devicePixelRatio",
  "maxBitrate",
  "allowUnknown"
]);

const ALLOWED_URL_PROTOCOLS = new Set([
  "http:",
  "https:",
  "blob:"
]);

const STREAM_MIME_TYPES = new Set([
  "application/vnd.apple.mpegurl",
  "application/x-mpegurl",
  "audio/mpegurl",
  "audio/x-mpegurl",
  "application/dash+xml"
]);

const STREAM_EXTENSIONS = new Set(["m3u8", "mpd"]);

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

const MIME_PATTERN =
  /^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*(\s*;.*)?$/;

const MAX_URL_LENGTH = 4096;
const MAX_DATA_DEPTH = 20;

const isObject = (value) =>
  value !== null &&
  typeof value === "object" &&
  !Array.isArray(value);

const isPlainObject = (value) => {
  if (!isObject(value)) {
    return false;
  }

  const prototype = Object.getPrototypeOf(value);

  return prototype === Object.prototype || prototype === null;
};

// A missing value (or null) counts as an empty list.
const asArray = (value, label) => {
  if (value === undefined || value === null) return [];

  if (!Array.isArray(value)) {
    throw new TypeError(`${label} must be an array.`);
  }

  return value;
};

const cleanString = (value) => {
  if (typeof value === "string") {
    return value.trim();
  }

  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }

  return "";
};

/*
 * Numbers must really be numbers. A number written as text
 * ("1200") is accepted; anything else that is not a finite
 * number is an error instead of being silently ignored.
 */
const optionalNumber = (value, label) => {
  if (value === undefined || value === null) {
    return null;
  }

  if (typeof value === "number") {
    if (Number.isFinite(value)) {
      return value;
    }
  } else if (typeof value === "string") {
    const text = value.trim();

    if (!text) {
      return null;
    }

    const number = Number(text);

    if (Number.isFinite(number)) {
      return number;
    }
  }

  throw new TypeError(`${label} must be a finite number.`);
};

/*
 * Booleans must be true or false. The text "false" is an error,
 * because it would otherwise count as "not false".
 */
const optionalBoolean = (value, label, fallback) => {
  if (value === undefined || value === null) {
    return fallback;
  }

  if (typeof value === "boolean") {
    return value;
  }

  throw new TypeError(`${label} must be true or false.`);
};

const deepFreeze = (value) => {
  if (
    value !== null &&
    typeof value === "object" &&
    !Object.isFrozen(value)
  ) {
    Object.freeze(value);

    for (const key of Object.keys(value)) {
      deepFreeze(value[key]);
    }
  }

  return value;
};

/*
 * Makes a private copy of plain data (text, numbers, true/false,
 * lists and objects), so nothing stays connected to the manifest.
 */
const cloneData = (value, label, depth = 0) => {
  if (depth > MAX_DATA_DEPTH) {
    throw new RangeError(
      `${label} is nested too deeply.`
    );
  }

  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "boolean"
  ) {
    return value;
  }

  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new TypeError(
        `${label} contains a number that is not finite.`
      );
    }

    return value;
  }

  if (Array.isArray(value)) {
    return value.map((item) =>
      cloneData(item, label, depth + 1)
    );
  }

  if (isPlainObject(value)) {
    const result = {};

    for (const [key, item] of Object.entries(value)) {
      if (key === "__proto__") {
        throw new TypeError(
          `${label} contains a forbidden key "__proto__".`
        );
      }

      if (item === undefined) {
        continue;
      }

      result[key] = cloneData(item, label, depth + 1);
    }

    return result;
  }

  throw new TypeError(
    `${label} must contain only plain data (text, numbers, true/false, lists and objects).`
  );
};

const optionalObject = (value, label) => {
  if (value === undefined || value === null) {
    return {};
  }

  if (!isObject(value)) {
    throw new TypeError(`${label} must be an object.`);
  }

  return cloneData(value, label);
};

const isGeneralConditions = (conditions) =>
  Object.values(conditions).every(
    (value) => value === null || value === "*"
  );

const normalizeConditions = (conditions, label, warnings) => {
  if (conditions === undefined || conditions === null) {
    return {};
  }

  if (!isObject(conditions)) {
    throw new TypeError(
      `${label} conditions must be an object.`
    );
  }

  const result = {};

  for (const [key, raw] of Object.entries(conditions)) {
    if (key === "__proto__") {
      throw new TypeError(
        `${label} conditions contain a forbidden key "__proto__".`
      );
    }

    if (Array.isArray(raw) && raw.length === 0) {
      throw new TypeError(
        `${label} condition "${key}" is an empty list, which can never match.`
      );
    }

    const values = Array.isArray(raw) ? raw : [raw];

    for (const item of values) {
      if (
        item !== null &&
        !["string", "number", "boolean"].includes(typeof item)
      ) {
        throw new TypeError(
          `${label} condition "${key}" must be text, a number, true/false or a list of those.`
        );
      }
    }

    result[key] = Array.isArray(raw) ? [...raw] : raw;

    if (warnings && !KNOWN_CONDITION_KEYS.has(key)) {
      warnings.push(
        `${label} uses the condition "${key}", which the media selector does not know by default. Is it a typo?`
      );
    }
  }

  return result;
};

const getMimeKind = (mimeType) => {
  const mime = cleanString(mimeType)
    .toLowerCase()
    .split(";")[0]
    .trim();

  if (STREAM_MIME_TYPES.has(mime)) return "stream";
  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("audio/")) return "audio";
  if (mime.startsWith("video/")) return "video";

  return null;
};

const isAudioVideoContainer = (mime) => {
  const [major, minor] = mime.split("/");

  return (
    (major === "audio" || major === "video") &&
    AV_CONTAINER_SUBTYPES.has(minor)
  );
};

/*
 * Can a source of this kind be used by an asset of this type?
 * (The media selector follows the same rules.)
 * - same type: yes
 * - audio / video assets can be delivered as streams
 * - audio assets can use audio-only containers labelled as video
 */
const isSourceKindAllowed = (kind, assetType, mime) => {
  if (kind === assetType) {
    return true;
  }

  if (kind === "stream") {
    return assetType === "audio" || assetType === "video";
  }

  if (assetType === "audio" && kind === "video") {
    return isAudioVideoContainer(mime);
  }

  return false;
};

const getExtension = (src) => {
  try {
    const pathname = new URL(
      src,
      "https://local.invalid/"
    ).pathname;

    const fileName = pathname.slice(
      pathname.lastIndexOf("/") + 1
    );

    const dot = fileName.lastIndexOf(".");

    return dot >= 0
      ? fileName.slice(dot + 1).toLowerCase()
      : "";
  } catch {
    return "";
  }
};

const validateSourceUrl = (src, label) => {
  if (!src) {
    throw new TypeError(
      `${label} requires a source URL.`
    );
  }

  if (src.length > MAX_URL_LENGTH) {
    throw new RangeError(
      `${label} source URL is too long.`
    );
  }

  if (/[\u0000-\u001F\u007F]/.test(src)) {
    throw new TypeError(
      `${label} source URL contains invalid characters.`
    );
  }

  // Browsers treat a backslash like a slash, so "\\\\server\\share"
  // would silently become a web address.
  if (src.includes("\\")) {
    throw new TypeError(
      `${label} source URL contains a backslash. Use forward slashes.`
    );
  }

  let url;

  try {
    url = new URL(src, "https://local.invalid/");
  } catch {
    throw new TypeError(
      `${label} source URL is not a valid URL.`
    );
  }

  if (!ALLOWED_URL_PROTOCOLS.has(url.protocol)) {
    throw new TypeError(
      `${label} uses a disallowed URL protocol (${url.protocol}). Allowed: http, https, blob and relative paths.`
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
  const label = `Source ${index + 1} of asset "${assetId}"`;

  if (!isObject(source)) {
    throw new TypeError(`${label} must be an object.`);
  }

  const src = validateSourceUrl(
    cleanString(source.src),
    label
  );

  const mimeType = cleanString(
    source.mimeType || source.mime
  ).toLowerCase();

  if (mimeType && !MIME_PATTERN.test(mimeType)) {
    throw new TypeError(
      `${label} has an invalid MIME type: "${mimeType}".`
    );
  }

  const mimeEssence = mimeType.split(";")[0].trim();

  const declaredType =
    cleanString(source.type).toLowerCase() || null;

  if (declaredType !== null) {
    if (!MEDIA_TYPES.has(declaredType)) {
      throw new TypeError(
        `Source "${src}" has an unsupported media type.`
      );
    }

    if (
      !isSourceKindAllowed(
        declaredType,
        assetType,
        mimeEssence
      )
    ) {
      throw new TypeError(
        `Source "${src}" type "${declaredType}" does not match asset "${assetId}" type "${assetType}".`
      );
    }
  }

  const mimeKind = getMimeKind(mimeType);

  if (
    mimeKind &&
    !isSourceKindAllowed(mimeKind, assetType, mimeEssence)
  ) {
    throw new TypeError(
      `Source "${src}" MIME type does not match asset "${assetId}" type "${assetType}".`
    );
  }

  const numbers = {
    width: optionalNumber(source.width, `${label} width`),
    height: optionalNumber(source.height, `${label} height`),
    bitrate: optionalNumber(source.bitrate, `${label} bitrate`),
    sizeBytes: optionalNumber(
      source.sizeBytes,
      `${label} sizeBytes`
    ),
    quality: optionalNumber(source.quality, `${label} quality`)
  };

  for (const [field, value] of Object.entries(numbers)) {
    if (value !== null && value < 0) {
      throw new RangeError(
        `Source "${src}" has a negative ${field}.`
      );
    }
  }

  const priority =
    optionalNumber(source.priority, `${label} priority`) ?? 0;

  return {
    id: cleanString(source.id) || `source-${index + 1}`,
    src,
    type: declaredType || assetType,
    mimeType: mimeType || null,
    codecs: cleanString(source.codecs) || null,
    ...numbers,
    priority,
    role: cleanString(source.role) || null,
    media: cleanString(source.media) || null
  };
};

const normalizeVariant = (
  variant,
  index,
  assetType,
  assetId,
  warnings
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
      `Variant "${id}" of asset "${assetId}"`,
      warnings
    ),
    priority:
      optionalNumber(
        variant.priority,
        `Variant "${id}" priority`
      ) ?? 0,
    sources
  };
};

const normalizeAsset = (asset, warnings) => {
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
        id,
        warnings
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

  if (
    warnings &&
    !variants.some((variant) =>
      isGeneralConditions(variant.conditions)
    )
  ) {
    warnings.push(
      `Asset "${id}" has no general variant (one without conditions). If none of its conditions match, it will play nothing.`
    );
  }

  const tags = asArray(
    asset.tags,
    `Tags of asset "${id}"`
  );

  if (tags.some((tag) => typeof tag !== "string")) {
    throw new TypeError(
      `Tags of asset "${id}" must contain only strings.`
    );
  }

  return deepFreeze({
    id,
    type,
    category: cleanString(asset.category) || null,
    description: cleanString(asset.description),
    priority:
      optionalNumber(
        asset.priority,
        `Priority of asset "${id}"`
      ) ?? 0,
    tags: [
      ...new Set(
        tags.map((tag) => tag.trim()).filter(Boolean)
      )
    ],
    metadata: optionalObject(
      asset.metadata,
      `Metadata of asset "${id}"`
    ),
    variants
  });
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
    slot.accepts === undefined || slot.accepts === null
      ? ["*"]
      : asArray(
          slot.accepts,
          `accepts of slot "${id}"`
        );

  const accepts = [
    ...new Set(
      rawAccepts.map(
        (type) => cleanString(type).toLowerCase()
      )
    )
  ];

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

  if (!COMPOSITIONS.has(composition)) {
    throw new TypeError(
      `Slot "${id}" has an unsupported composition value.`
    );
  }

  return deepFreeze({
    id,
    page: cleanString(slot.page) || null,
    region: cleanString(slot.region) || null,
    accepts,
    composition,
    enabled: optionalBoolean(
      slot.enabled,
      `enabled of slot "${id}"`,
      true
    ),
    settings: optionalObject(
      slot.settings,
      `Settings of slot "${id}"`
    )
  });
};

const normalizePlacement = (placement, warnings) => {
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
    placement.behavior === undefined ||
    placement.behavior === null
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

  return deepFreeze({
    id,
    assetId,
    slotId,
    enabled: optionalBoolean(
      placement.enabled,
      `enabled of placement "${id}"`,
      true
    ),
    order:
      optionalNumber(
        placement.order,
        `order of placement "${id}"`
      ) ?? 0,
    role: cleanString(placement.role) || "content",
    conditions: normalizeConditions(
      placement.conditions,
      `Placement "${id}"`,
      warnings
    ),

    behavior: {
      mode,
      preload,
      startPolicy,
      loop: optionalBoolean(
        rawBehavior.loop,
        `loop of placement "${id}"`,
        false
      ),
      muted: optionalBoolean(
        rawBehavior.muted,
        `muted of placement "${id}"`,
        false
      ),
      autoplay: optionalBoolean(
        rawBehavior.autoplay,
        `autoplay of placement "${id}"`,
        false
      ),
      settings: optionalObject(
        rawBehavior.settings,
        `Behavior settings of placement "${id}"`
      )
    }
  });
};

/*
 * Checks that a placement points at an existing asset and slot, that
 * the slot accepts the asset type, and collects warnings.
 */
const checkPlacementReferences = (
  placement,
  asset,
  slot,
  warnings
) => {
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
      `Slot "${slot.id}" does not accept media type "${asset.type}" (placement "${placement.id}").`
    );
  }

  if (
    warnings &&
    (asset.type === "audio" || asset.type === "video") &&
    !placement.behavior.muted &&
    (placement.behavior.autoplay ||
      placement.behavior.startPolicy === "immediate")
  ) {
    warnings.push(
      `Placement "${placement.id}" starts ${asset.type} automatically with sound. Browsers usually block this until the visitor clicks or taps.`
    );
  }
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
    this.warnings = [];

    if (manifest !== null && manifest !== undefined) {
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
      manifest.schemaVersion === undefined ||
      manifest.schemaVersion === null
        ? 1
        : Number(manifest.schemaVersion);

    if (!SUPPORTED_SCHEMA_VERSIONS.has(version)) {
      throw new Error(
        `Unsupported media manifest schema version: ${version}`
      );
    }

    // Version 1 has no slots or placements. Without this check, a
    // manifest that forgot "schemaVersion": 2 would load "successfully"
    // with all its slots and placements silently dropped.
    if (
      version === 1 &&
      (manifest.slots !== undefined ||
        manifest.placements !== undefined)
    ) {
      throw new Error(
        'The manifest has "slots" or "placements", but its schema version is 1 (the default). Add "schemaVersion": 2.'
      );
    }

    const next = createEmptyMaps();
    const warnings = [];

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
        if (isObject(rawAsset) && rawAsset.slot !== undefined) {
          warnings.push(
            `Asset "${cleanString(rawAsset.id)}" has a "slot" field, which is ignored in schema version 2. Use placements instead.`
          );
        }

        assertUnique(
          next.assets,
          normalizeAsset(rawAsset, warnings),
          "asset"
        );
      }

      for (const rawPlacement of asArray(
        manifest.placements,
        "Manifest placements"
      )) {
        assertUnique(
          next.placements,
          normalizePlacement(rawPlacement, warnings),
          "placement"
        );
      }
    } else {
      for (const rawAsset of asArray(
        manifest.assets,
        "Legacy manifest assets"
      )) {
        const asset = normalizeAsset(rawAsset, warnings);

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

        assertUnique(
          next.placements,
          normalizePlacement(
            {
              id: `${asset.id}--legacy-placement`,
              assetId: asset.id,
              slotId: legacySlotId,
              order: asset.priority
            },
            warnings
          ),
          "placement"
        );
      }
    }

    this.#validateReferences(next, warnings);

    // Commit only after every item and reference has passed validation.
    this.assets = next.assets;
    this.slots = next.slots;
    this.placements = next.placements;
    this.warnings = warnings;

    return this;
  }

  #validateReferences(maps, warnings) {
    for (const placement of maps.placements.values()) {
      checkPlacementReferences(
        placement,
        maps.assets.get(placement.assetId),
        maps.slots.get(placement.slotId),
        warnings
      );
    }
  }

  getWarnings() {
    return [...this.warnings];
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

  /*
   * Finds assets by type, category and/or tag.
   * Example: registry.findAssets({ type: "audio", tag: "rain" })
   */
  findAssets({ type = null, category = null, tag = null } = {}) {
    const wantedType = type
      ? cleanString(type).toLowerCase()
      : null;

    const wantedCategory = category
      ? cleanString(category).toLowerCase()
      : null;

    const wantedTag = tag
      ? cleanString(tag).toLowerCase()
      : null;

    return this.getAssets().filter(
      (asset) =>
        (!wantedType || asset.type === wantedType) &&
        (!wantedCategory ||
          asset.category?.toLowerCase() === wantedCategory) &&
        (!wantedTag ||
          asset.tags.some(
            (item) => item.toLowerCase() === wantedTag
          ))
    );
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
    const warnings = [];
    const asset = normalizeAsset(rawAsset, warnings);

    if (this.assets.has(asset.id)) {
      throw new Error(
        `Asset already exists: ${asset.id}`
      );
    }

    this.assets.set(asset.id, asset);
    this.warnings.push(...warnings);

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
    const warnings = [];

    const placement = normalizePlacement(
      rawPlacement,
      warnings
    );

    if (this.placements.has(placement.id)) {
      throw new Error(
        `Placement already exists: ${placement.id}`
      );
    }

    checkPlacementReferences(
      placement,
      this.getAsset(placement.assetId),
      this.getSlot(placement.slotId),
      warnings
    );

    this.placements.set(placement.id, placement);
    this.warnings.push(...warnings);

    return placement;
  }

  removePlacement(id) {
    return this.placements.delete(cleanString(id));
  }

  /*
   * Removes an asset. If placements still use it, this stops with an
   * error unless { cascade: true } is given (then they are removed too).
   */
  removeAsset(id, { cascade = false } = {}) {
    const key = cleanString(id);

    if (!this.assets.has(key)) {
      return false;
    }

    const dependents = [...this.placements.values()].filter(
      (placement) => placement.assetId === key
    );

    if (dependents.length > 0 && !cascade) {
      throw new Error(
        `Asset "${key}" is used by placement(s): ${dependents
          .map((placement) => placement.id)
          .join(", ")}. Remove them first or use { cascade: true }.`
      );
    }

    for (const placement of dependents) {
      this.placements.delete(placement.id);
    }

    return this.assets.delete(key);
  }

  /*
   * Removes a slot. Same rule as removeAsset().
   */
  removeSlot(id, { cascade = false } = {}) {
    const key = cleanString(id);

    if (!this.slots.has(key)) {
      return false;
    }

    const dependents = [...this.placements.values()].filter(
      (placement) => placement.slotId === key
    );

    if (dependents.length > 0 && !cascade) {
      throw new Error(
        `Slot "${key}" is used by placement(s): ${dependents
          .map((placement) => placement.id)
          .join(", ")}. Remove them first or use { cascade: true }.`
      );
    }

    for (const placement of dependents) {
      this.placements.delete(placement.id);
    }

    return this.slots.delete(key);
  }

  /*
   * Checks every source against a media detector and lists the ones
   * the media selector would silently reject (extension and MIME type
   * disagree, or the format is not recognised).
   * Returns an array of readable problems; empty means all is well.
   */
  auditSources(detector) {
    if (
      !detector ||
      typeof detector.getFormat !== "function"
    ) {
      throw new TypeError(
        "auditSources() needs a detector with a getFormat() method."
      );
    }

    const problems = [];

    for (const asset of this.assets.values()) {
      for (const variant of asset.variants) {
        for (const source of variant.sources) {
          const where = `Asset "${asset.id}", variant "${variant.id}", source "${source.id}"`;

          const mimeKind = source.mimeType
            ? getMimeKind(source.mimeType)
            : null;

          const kind =
            mimeKind ||
            (STREAM_EXTENSIONS.has(getExtension(source.src))
              ? "stream"
              : asset.type);

          const format = detector.getFormat({
            ...source,
            type: kind
          });

          if (!format.known) {
            problems.push(
              `${where}: the file format is not recognised.`
            );
          }

          if (format.mimeMatchesExtension === false) {
            problems.push(
              `${where}: the file extension and the MIME type disagree.`
            );
          }

          if (format.kindMatchesMime === false) {
            problems.push(
              `${where}: the media type and the MIME type disagree.`
            );
          }
        }
      }
    }

    return problems;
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
