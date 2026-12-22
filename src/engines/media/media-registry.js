
/*
 * Mehrdad Moshtaqi Website
 * Media Registry
 * Version: 1.5.0
 *
 * Validates and stores media assets, reusable slots and placements.
 *
 * Features:
 * - Schema version 1 and 2 compatibility.
 * - Atomic manifest loading.
 * - Private registry maps.
 * - Deeply frozen normalized records.
 * - Reusable assets and multiple placements.
 * - Media-type agnostic slots.
 * - Wildcard slot acceptance.
 * - Enabled/disabled assets, variants, slots and placements.
 * - MIME, media type and URL validation.
 * - Condition validation.
 * - Source auditing through MediaDetector.
 *
 * A slot is media-type agnostic unless its `accepts` list is restricted.
 *
 * Loading is atomic: invalid manifests never replace the active registry.
 *
 * The registry stores a private, frozen copy of manifest data.
 * External code cannot modify its internal maps or stored records.
 */

const SUPPORTED_SCHEMA_VERSIONS = new Set([1, 2]);

const MEDIA_TYPES = new Set([
  "image",
  "audio",
  "video",
  "stream"
]);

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

const STREAM_EXTENSIONS = new Set([
  "m3u8",
  "mpd"
]);

/*
 * Containers that can carry audio or video.
 */
const AV_CONTAINER_SUBTYPES = new Set([
  "mp4",
  "webm",
  "ogg",
  "3gpp",
  "3gpp2",
  "quicktime",
  "x-matroska",
  "mp2t"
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

  return (
    prototype === Object.prototype ||
    prototype === null
  );
};

const cleanString = (value) => {
  if (typeof value === "string") {
    return value.trim();
  }

  if (
    typeof value === "number" &&
    Number.isFinite(value)
  ) {
    return String(value);
  }

  return "";
};

const asArray = (value, label) => {
  if (value === undefined || value === null) {
    return [];
  }

  if (!Array.isArray(value)) {
    throw new TypeError(
      `${label} must be an array.`
    );
  }

  return value;
};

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

  throw new TypeError(
    `${label} must be a finite number.`
  );
};

const optionalBoolean = (
  value,
  label,
  fallback
) => {
  if (value === undefined || value === null) {
    return fallback;
  }

  if (typeof value === "boolean") {
    return value;
  }

  throw new TypeError(
    `${label} must be true or false.`
  );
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
 * Creates a detached copy containing only plain data.
 */
const cloneData = (
  value,
  label,
  depth = 0
) => {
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
        `${label} contains a non-finite number.`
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
    const result = Object.create(null);

    for (const [key, item] of Object.entries(value)) {
      if (
        key === "__proto__" ||
        key === "prototype"
      ) {
        throw new TypeError(
          `${label} contains a forbidden key "${key}".`
        );
      }

      if (item === undefined) {
        continue;
      }

      result[key] = cloneData(
        item,
        label,
        depth + 1
      );
    }

    return result;
  }

  throw new TypeError(
    `${label} must contain only plain data.`
  );
};

const optionalObject = (value, label) => {
  if (value === undefined || value === null) {
    return Object.create(null);
  }

  if (!isPlainObject(value)) {
    throw new TypeError(
      `${label} must be a plain object.`
    );
  }

  return cloneData(value, label);
};

/*
 * A condition is general when it can match any context value.
 */
const isGeneralConditionValue = (value) => {
  if (value === null || value === "*") {
    return true;
  }

  if (Array.isArray(value)) {
    return value.some(
      (item) => item === null || item === "*"
    );
  }

  return false;
};

const isGeneralConditions = (conditions) =>
  Object.values(conditions).every(
    isGeneralConditionValue
  );

const normalizeConditions = (
  conditions,
  label,
  warnings
) => {
  if (
    conditions === undefined ||
    conditions === null
  ) {
    return Object.create(null);
  }

  if (!isPlainObject(conditions)) {
    throw new TypeError(
      `${label} conditions must be a plain object.`
    );
  }

  const result = Object.create(null);

  for (const [key, raw] of Object.entries(conditions)) {
    if (
      key === "__proto__" ||
      key === "prototype"
    ) {
      throw new TypeError(
        `${label} contains a forbidden condition key.`
      );
    }

    if (Array.isArray(raw) && raw.length === 0) {
      throw new TypeError(
        `${label} condition "${key}" is an empty list.`
      );
    }

    const values = Array.isArray(raw)
      ? raw
      : [raw];

    for (const item of values) {
      if (
        item !== null &&
        typeof item !== "string" &&
        typeof item !== "boolean" &&
        !(
          typeof item === "number" &&
          Number.isFinite(item)
        )
      ) {
        throw new TypeError(
          `${label} condition "${key}" contains an invalid value.`
        );
      }
    }

    result[key] = Array.isArray(raw)
      ? [...raw]
      : raw;

    if (
      warnings &&
      !KNOWN_CONDITION_KEYS.has(key)
    ) {
      warnings.push(
        `${label} uses unknown condition "${key}". Check whether it is intentional.`
      );
    }
  }

  return result;
};

/*
 * Returns the semantic media kind of a MIME type.
 */
const getMimeKind = (mimeType) => {
  const mime = cleanString(mimeType)
    .toLowerCase()
    .split(";")[0]
    .trim();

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

  return null;
};

const isAudioVideoContainer = (mime) => {
  const [major, minor] = cleanString(mime)
    .toLowerCase()
    .split("/");

  return (
    (major === "audio" || major === "video") &&
    AV_CONTAINER_SUBTYPES.has(
      (minor || "").split(";")[0]
    )
  );
};

/*
 * Determines whether a source kind can belong to an asset.
 *
 * Same kind:
 *   allowed.
 *
 * Stream source:
 *   allowed for audio and video assets.
 *
 * Video-labelled audio-capable container:
 *   allowed for audio assets.
 */
const isSourceKindAllowed = (
  kind,
  assetType,
  mime
) => {
  if (kind === assetType) {
    return true;
  }

  if (kind === "stream") {
    return (
      assetType === "audio" ||
      assetType === "video"
    );
  }

  if (
    assetType === "audio" &&
    kind === "video"
  ) {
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

  if (src.includes("\\")) {
    throw new TypeError(
      `${label} source URL contains a backslash.`
    );
  }

  if (src.startsWith("//")) {
    throw new TypeError(
      `${label} source URL must not start with "//". Use https:// or a relative path.`
    );
  }

  let url;

  try {
    url = new URL(
      src,
      "https://local.invalid/"
    );
  } catch {
    throw new TypeError(
      `${label} source URL is invalid.`
    );
  }

  if (!ALLOWED_URL_PROTOCOLS.has(url.protocol)) {
    throw new TypeError(
      `${label} uses a disallowed URL protocol: ${url.protocol}`
    );
  }

  if (
    url.username ||
    url.password
  ) {
    throw new TypeError(
      `${label} source URL must not contain login credentials.`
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
  const label =
    `Source ${index + 1} of asset "${assetId}"`;

  if (!isPlainObject(source)) {
    throw new TypeError(
      `${label} must be a plain object.`
    );
  }

  const src = validateSourceUrl(
    cleanString(source.src),
    label
  );

  const mimeType =
    cleanString(source.mimeType) ||
    cleanString(source.mime);

  const normalizedMime = mimeType.toLowerCase();

  if (
    normalizedMime &&
    !MIME_PATTERN.test(normalizedMime)
  ) {
    throw new TypeError(
      `${label} has an invalid MIME type: "${normalizedMime}".`
    );
  }

  const mimeEssence = normalizedMime
    .split(";")[0]
    .trim();

  const declaredType =
    cleanString(source.type).toLowerCase() ||
    null;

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

  const mimeKind = getMimeKind(normalizedMime);

  if (
    mimeKind &&
    !isSourceKindAllowed(
      mimeKind,
      assetType,
      mimeEssence
    )
  ) {
    throw new TypeError(
      `Source "${src}" MIME type does not match asset "${assetId}" type "${assetType}".`
    );
  }

  if (
    declaredType &&
    mimeKind &&
    !isSourceKindAllowed(
      mimeKind,
      declaredType,
      mimeEssence
    )
  ) {
    throw new TypeError(
      `Source "${src}" declared type conflicts with its MIME type.`
    );
  }

  const numbers = {
    width: optionalNumber(
      source.width,
      `${label} width`
    ),

    height: optionalNumber(
      source.height,
      `${label} height`
    ),

    bitrate: optionalNumber(
      source.bitrate,
      `${label} bitrate`
    ),

    sizeBytes: optionalNumber(
      source.sizeBytes,
      `${label} sizeBytes`
    ),

    quality: optionalNumber(
      source.quality,
      `${label} quality`
    )
  };

  for (const [field, value] of Object.entries(numbers)) {
    if (value !== null && value < 0) {
      throw new RangeError(
        `Source "${src}" has a negative ${field}.`
      );
    }
  }

  const priority =
    optionalNumber(
      source.priority,
      `${label} priority`
    ) ?? 0;

  return deepFreeze({
    id:
      cleanString(source.id) ||
      `source-${index + 1}`,

    src,

    type: declaredType || assetType,

    mimeType: normalizedMime || null,

    codecs:
      cleanString(source.codecs) || null,

    ...numbers,

    priority,

    role:
      cleanString(source.role) || null,

    media:
      cleanString(source.media) || null,

    enabled: optionalBoolean(
      source.enabled,
      `${label} enabled`,
      true
    )
  });
};

const normalizeVariant = (
  variant,
  index,
  assetType,
  assetId,
  warnings
) => {
  if (!isPlainObject(variant)) {
    throw new TypeError(
      `Variant ${index + 1} of asset "${assetId}" must be a plain object.`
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

  return deepFreeze({
    id,

    enabled: optionalBoolean(
      variant.enabled,
      `enabled of variant "${id}"`,
      true
    ),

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
  });
};

const normalizeAsset = (
  asset,
  warnings
) => {
  if (!isPlainObject(asset)) {
    throw new TypeError(
      "Media asset must be a plain object."
    );
  }

  const id = cleanString(asset.id);

  const type = cleanString(asset.type)
    .toLowerCase();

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
    !variants.some(
      (variant) =>
        variant.enabled &&
        isGeneralConditions(variant.conditions)
    )
  ) {
    warnings.push(
      `Asset "${id}" has no enabled general variant. If no conditions match, it may not play anything.`
    );
  }

  const tags = asArray(
    asset.tags,
    `Tags of asset "${id}"`
  );

  if (
    tags.some(
      (tag) => typeof tag !== "string"
    )
  ) {
    throw new TypeError(
      `Tags of asset "${id}" must contain only strings.`
    );
  }

  return deepFreeze({
    id,

    type,

    enabled: optionalBoolean(
      asset.enabled,
      `enabled of asset "${id}"`,
      true
    ),

    category:
      cleanString(asset.category) || null,

    description:
      cleanString(asset.description),

    priority:
      optionalNumber(
        asset.priority,
        `Priority of asset "${id}"`
      ) ?? 0,

    tags: [
      ...new Set(
        tags
          .map((tag) => tag.trim())
          .filter(Boolean)
      )
    ],

    metadata: optionalObject(
      asset.metadata,
      `Metadata of asset "${id}"`
    ),

    variants
  });
};

const normalizeSlot = (slot, warnings) => {
  if (!isPlainObject(slot)) {
    throw new TypeError(
      "Media slot must be a plain object."
    );
  }

  const id = cleanString(slot.id);

  if (!id) {
    throw new TypeError(
      "Media slot requires an id."
    );
  }

  const rawAccepts =
    slot.accepts === undefined ||
    slot.accepts === null
      ? ["*"]
      : asArray(
          slot.accepts,
          `accepts of slot "${id}"`
        );

  const accepts = [
    ...new Set(
      rawAccepts.map(
        (type) =>
          cleanString(type).toLowerCase()
      )
    )
  ];

  if (accepts.length === 0) {
    accepts.push("*");
  }

  if (
    accepts.some(
      (type) =>
        type !== "*" &&
        !MEDIA_TYPES.has(type)
    )
  ) {
    throw new TypeError(
      `Slot "${id}" contains an unsupported accepted media type.`
    );
  }

  if (
    accepts.includes("*") &&
    accepts.length > 1
  ) {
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

    page:
      cleanString(slot.page) || null,

    region:
      cleanString(slot.region) || null,

    accepts,

    composition,

    conditions: normalizeConditions(
      slot.conditions,
      `Slot "${id}"`,
      warnings
    ),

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

const normalizePlacement = (
  placement,
  warnings
) => {
  if (!isPlainObject(placement)) {
    throw new TypeError(
      "Media placement must be a plain object."
    );
  }

  const id = cleanString(placement.id);

  const assetId = cleanString(
    placement.assetId
  );

  const slotId = cleanString(
    placement.slotId
  );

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

  if (!isPlainObject(rawBehavior)) {
    throw new TypeError(
      `Behavior of placement "${id}" must be a plain object.`
    );
  }

  const mode =
    cleanString(rawBehavior.mode) ||
    "overlay";

  const preload =
    cleanString(rawBehavior.preload) ||
    "none";

  const startPolicy =
    cleanString(rawBehavior.startPolicy) ||
    "manual";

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

  const behavior = {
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
  };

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

    role:
      cleanString(placement.role) ||
      "content",

    conditions: normalizeConditions(
      placement.conditions,
      `Placement "${id}"`,
      warnings
    ),

    behavior
  });
};

/*
 * Validates asset, slot and placement references.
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
    asset.enabled &&
    placement.enabled &&
    (asset.type === "audio" ||
      asset.type === "video") &&
    !placement.behavior.muted &&
    (
      placement.behavior.autoplay ||
      placement.behavior.startPolicy === "immediate"
    )
  ) {
    warnings.push(
      `Placement "${placement.id}" starts ${asset.type} automatically with sound. Browsers usually block this until the visitor interacts.`
    );
  }
};

const createEmptyMaps = () => ({
  assets: new Map(),
  slots: new Map(),
  placements: new Map()
});

const assertUnique = (
  map,
  item,
  kind
) => {
  if (map.has(item.id)) {
    throw new Error(
      `Duplicate media ${kind} id: ${item.id}`
    );
  }

  map.set(item.id, item);
};

/*
 * Registry
 */
export class MediaRegistry {
  #assets = new Map();
  #slots = new Map();
  #placements = new Map();
  #warnings = [];

  constructor(manifest = null) {
    this.schemaVersion = 2;

    if (
      manifest !== null &&
      manifest !== undefined
    ) {
      this.load(manifest);
    }
  }

  /*
   * Loads a manifest atomically.
   * Existing state remains untouched if validation fails.
   */
  load(manifest) {
    if (!isPlainObject(manifest)) {
      throw new TypeError(
        "Media manifest must be a plain object."
      );
    }

    const rawVersion =
      manifest.schemaVersion === undefined ||
      manifest.schemaVersion === null
        ? 1
        : ["number", "string"].includes(typeof manifest.schemaVersion)
          ? Number(manifest.schemaVersion)
          : NaN;

    if (
      !Number.isInteger(rawVersion) ||
      !SUPPORTED_SCHEMA_VERSIONS.has(rawVersion)
    ) {
      throw new Error(
        `Unsupported media manifest schema version: ${rawVersion}`
      );
    }

    const version = rawVersion;

    if (
      version === 1 &&
      (
        manifest.slots !== undefined ||
        manifest.placements !== undefined
      )
    ) {
      throw new Error(
        'The manifest contains "slots" or "placements", but its schema version is 1. Add "schemaVersion": 2.'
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
          normalizeSlot(rawSlot, warnings),
          "slot"
        );
      }

      for (const rawAsset of asArray(
        manifest.assets,
        "Manifest assets"
      )) {
        if (
          isPlainObject(rawAsset) &&
          rawAsset.slot !== undefined
        ) {
          warnings.push(
            `Asset "${cleanString(rawAsset.id)}" has a legacy "slot" field. It is ignored in schema version 2; use placements instead.`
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
          normalizePlacement(
            rawPlacement,
            warnings
          ),
          "placement"
        );
      }
    } else {
      for (const rawAsset of asArray(
        manifest.assets,
        "Legacy manifest assets"
      )) {
        const asset = normalizeAsset(
          rawAsset,
          warnings
        );

        assertUnique(
          next.assets,
          asset,
          "asset"
        );

        const legacySlotId = cleanString(
          rawAsset.slot
        );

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

    this.#validateReferences(
      next,
      warnings
    );

    /*
     * Commit only after all validation succeeds.
     */
    this.#assets = next.assets;
    this.#slots = next.slots;
    this.#placements = next.placements;
    this.#warnings = warnings;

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
    return [...this.#warnings];
  }

  getAsset(id) {
    return (
      this.#assets.get(cleanString(id)) ||
      null
    );
  }

  getSlot(id) {
    return (
      this.#slots.get(cleanString(id)) ||
      null
    );
  }

  getPlacement(id) {
    return (
      this.#placements.get(cleanString(id)) ||
      null
    );
  }

  getAssets() {
    return [...this.#assets.values()];
  }

  getSlots() {
    return [...this.#slots.values()];
  }

  getPlacements() {
    return [...this.#placements.values()];
  }

  /*
   * Finds assets by type, category and/or tag.
   */
  findAssets(filters = {}) {
    if (
      filters === null ||
      !isPlainObject(filters)
    ) {
      throw new TypeError(
        "Asset search filters must be a plain object."
      );
    }

    const {
      type = null,
      category = null,
      tag = null
    } = filters;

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
        (!wantedType ||
          asset.type === wantedType) &&
        (!wantedCategory ||
          asset.category?.toLowerCase() ===
            wantedCategory) &&
        (!wantedTag ||
          asset.tags.some(
            (item) =>
              item.toLowerCase() === wantedTag
          ))
    );
  }

  getPlacementsForSlot(slotId) {
    const id = cleanString(slotId);
    const slot = this.getSlot(id);

    if (!slot || !slot.enabled) {
      return [];
    }

    return [...this.#placements.values()]
      .filter((placement) => {
        const asset = this.getAsset(
          placement.assetId
        );

        return (
          placement.slotId === id &&
          placement.enabled &&
          asset !== null &&
          asset.enabled
        );
      })
      .sort(
        (a, b) =>
          a.order - b.order ||
          (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
      );
  }

  getAssetsForSlot(slotId) {
    return this.getPlacementsForSlot(slotId)
      .map((placement) => ({
        placement,
        asset: this.getAsset(placement.assetId)
      }))
      .filter(
        (entry) => entry.asset !== null
      );
  }

  /*
   * Adds a validated asset.
   */
  addAsset(rawAsset) {
    const warnings = [];

    const asset = normalizeAsset(
      rawAsset,
      warnings
    );

    if (this.#assets.has(asset.id)) {
      throw new Error(
        `Asset already exists: ${asset.id}`
      );
    }

    this.#assets.set(asset.id, asset);
    this.#warnings.push(...warnings);

    return asset;
  }

  /*
   * Adds a validated slot.
   */
  addSlot(rawSlot) {
    const warnings = [];
    const slot = normalizeSlot(rawSlot, warnings);

    if (this.#slots.has(slot.id)) {
      throw new Error(
        `Slot already exists: ${slot.id}`
      );
    }

    this.#slots.set(slot.id, slot);
    this.#warnings.push(...warnings);

    return slot;
  }

  /*
   * Adds a placement after validating its references.
   */
  addPlacement(rawPlacement) {
    const warnings = [];

    const placement = normalizePlacement(
      rawPlacement,
      warnings
    );

    if (this.#placements.has(placement.id)) {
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

    this.#placements.set(
      placement.id,
      placement
    );

    this.#warnings.push(...warnings);

    return placement;
  }

  removePlacement(id) {
    return this.#placements.delete(
      cleanString(id)
    );
  }

  /*
   * Removes an asset.
   * Dependent placements require cascade: true.
   */
  removeAsset(
    id,
    { cascade = false } = {}
  ) {
    const key = cleanString(id);

    if (!this.#assets.has(key)) {
      return false;
    }

    const dependents = [
      ...this.#placements.values()
    ].filter(
      (placement) =>
        placement.assetId === key
    );

    if (
      dependents.length > 0 &&
      cascade !== true
    ) {
      throw new Error(
        `Asset "${key}" is used by placement(s): ${dependents
          .map((placement) => placement.id)
          .join(", ")}. Remove them first or use { cascade: true }.`
      );
    }

    for (const placement of dependents) {
      this.#placements.delete(
        placement.id
      );
    }

    return this.#assets.delete(key);
  }

  /*
   * Removes a slot.
   * Dependent placements require cascade: true.
   */
  removeSlot(
    id,
    { cascade = false } = {}
  ) {
    const key = cleanString(id);

    if (!this.#slots.has(key)) {
      return false;
    }

    const dependents = [
      ...this.#placements.values()
    ].filter(
      (placement) =>
        placement.slotId === key
    );

    if (
      dependents.length > 0 &&
      cascade !== true
    ) {
      throw new Error(
        `Slot "${key}" is used by placement(s): ${dependents
          .map((placement) => placement.id)
          .join(", ")}. Remove them first or use { cascade: true }.`
      );
    }

    for (const placement of dependents) {
      this.#placements.delete(
        placement.id
      );
    }

    return this.#slots.delete(key);
  }

  /*
   * Audits all registered sources through MediaDetector.
   *
   * Returns readable problems.
   * An empty array means no problems were reported
   * by the detector.
   */
  auditSources(detector) {
    if (
      !detector ||
      typeof detector.getFormat !== "function"
    ) {
      throw new TypeError(
        "auditSources() requires a detector with getFormat()."
      );
    }

    const problems = [];

    for (const asset of this.#assets.values()) {
      for (const variant of asset.variants) {
        for (const source of variant.sources) {
          const where =
            `Asset "${asset.id}", variant "${variant.id}", source "${source.id}"`;

          const mimeKind = source.mimeType
            ? getMimeKind(source.mimeType)
            : null;

          const extension = getExtension(
            source.src
          );

          const kind =
            mimeKind ||
            (
              STREAM_EXTENSIONS.has(extension)
                ? "stream"
                : source.type
            );

          let format;

          try {
            format = detector.getFormat({
              ...source,
              type: kind
            });
          } catch (error) {
            problems.push(
              `${where}: detector error: ${error?.message || String(error)}`
            );

            continue;
          }

          if (
            !format ||
            typeof format !== "object"
          ) {
            problems.push(
              `${where}: detector returned an invalid format result.`
            );

            continue;
          }

          if (format.known === false) {
            problems.push(
              `${where}: the file format is not recognised.`
            );
          }

          if (
            format.mimeMatchesExtension === false
          ) {
            problems.push(
              `${where}: the file extension and MIME type disagree.`
            );
          }

          if (
            format.kindMatchesMime === false
          ) {
            problems.push(
              `${where}: the media type and MIME type disagree.`
            );
          }
        }
      }
    }

    return problems;
  }

  /*
   * Exports a detached JSON-compatible manifest.
   * Exported objects can be edited without changing this registry.
   */
  toJSON() {
    return cloneData(
      {
        schemaVersion: 2,
        slots: this.getSlots(),
        assets: this.getAssets(),
        placements: this.getPlacements()
      },
      "Media registry export"
    );
  }
}

/*
 * Factory
 */
export function createMediaRegistry(
  manifest = null
) {
  return new MediaRegistry(manifest);
}

export default MediaRegistry;
