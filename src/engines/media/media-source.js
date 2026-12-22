



/*
 * Mehrdad Moshtaqi Website
 * Media Source
 * Version: 1.4.2
 *
 * Resolves, validates and prepares media sources.
 * Does not autoplay or download media by itself.
 *
 * Naming note:
 * The class is called MediaSourceHelper, because "MediaSource" is
 * also the name of a built-in browser tool used by streaming libraries.
 * The old name still works as an alias:
 *   import { MediaSource } from "./media-source.js";
 *
 * Streams (m3u8 / mpd): play them with createAudio() or createVideo().
 */

const ALLOWED_PROTOCOLS = new Set([
  "http:",
  "https:",
  "blob:"
]);

const MEDIA_TAGS = new Map([
  ["image", "img"],
  ["audio", "audio"],
  ["video", "video"]
]);

const PRELOAD_VALUES = new Set([
  "none",
  "metadata",
  "auto"
]);

const PRELOAD_DESTINATIONS = new Set([
  "audio",
  "document",
  "fetch",
  "font",
  "image",
  "script",
  "style",
  "track",
  "video",
  "worker"
]);

const LOCAL_HOSTNAMES = new Set([
  "localhost",
  "127.0.0.1",
  "::1"
]);

const PRELOAD_LINKS = new Map();

const cleanString = (value) =>
  typeof value === "string" ? value.trim() : "";

const isObject = (value) =>
  value !== null &&
  typeof value === "object" &&
  !Array.isArray(value);

const hasControlCharacters = (value) =>
  /[\u0000-\u001F\u007F]/.test(value);

const toInputString = (value) => {
  if (typeof value === "string") {
    return value.trim();
  }

  if (value instanceof URL) {
    return value.href;
  }

  return "";
};

const normalizeProtocol = (value) => {
  const protocol = cleanString(value).toLowerCase();

  return protocol.endsWith(":")
    ? protocol
    : `${protocol}:`;
};

const normalizeBasePath = (value) => {
  const path = cleanString(value);

  if (!path) return "/";

  const normalized = path.startsWith("/")
    ? path
    : `/${path}`;

  return normalized.endsWith("/")
    ? normalized
    : `${normalized}/`;
};

const isWithinBasePath = (pathname, basePath) =>
  pathname.startsWith(normalizeBasePath(basePath));

const normalizePreload = (value) => {
  if (value === "eager") {
    return "auto";
  }

  return PRELOAD_VALUES.has(value) ? value : "none";
};

const revokeIfBlobUrl = (value) => {
  if (
    typeof value === "string" &&
    /^blob:/i.test(value) &&
    typeof URL !== "undefined" &&
    typeof URL.revokeObjectURL === "function"
  ) {
    try {
      URL.revokeObjectURL(value);
    } catch {
      // Ignore revoke errors during cleanup.
    }
  }
};

const isProtocolRelative = (value) =>
  value.startsWith("//");

const MIME_PATTERN =
  /^[a-z0-9!#$&^_.+-]+\/[a-z0-9!#$&^_.+-]+(?:\s*;\s*[^;\s]+(?:\s*=\s*(?:"[^"]*"|[^;\s]+))?)*$/i;

/*
 * Extracts the supplied MIME value.
 * Invalid non-empty MIME values are rejected instead of silently ignored.
 */
const getSourceMimeType = (source) => {
  const value =
    source?.mimeType ||
    source?.mime ||
    (
      typeof source?.type === "string" &&
      source.type.includes("/")
        ? source.type
        : ""
    );

  const mime = cleanString(value);

  if (!mime) {
    return "";
  }

  if (
    hasControlCharacters(mime) ||
    !MIME_PATTERN.test(mime)
  ) {
    throw new TypeError(
      `Invalid media MIME type: ${mime}`
    );
  }

  return mime;
};

/*
 * Codec values are supplied without the surrounding quotes.
 *
 * Examples:
 *   vp9
 *   avc1.42E01E
 *   mp4a.40.2
 *   vp09.00.10.08, opus
 */
const normalizeCodecs = (value) => {
const normalizeCodecs = (value) => {
  if (value === undefined || value === null) {
    return "";
  }

  if (typeof value !== "string") {
    throw new TypeError(
      "Media codecs must be provided as a string."
    );
  }

  const codecs = value.trim();

  if (!codecs) {
    return "";
  }

  if (
    hasControlCharacters(codecs) ||
    !/^[a-z0-9._-]+(?:\s*,\s*[a-z0-9._-]+)*$/i.test(codecs)
  ) {
    throw new TypeError(
      `Invalid media codecs value: ${codecs}`
    );
  }

  const normalized = codecs
    .split(",")
    .map(item => item.trim())
    .join(", ");

  return normalized;
};

/*
 * Preserves an existing codecs parameter.
 * Adds a separate codecs option only when MIME has none.
 * Conflicting codec declarations are rejected.
 */
const buildSourceMimeType = (source) => {
  const mime = getSourceMimeType(source);

  const suppliedCodecs = normalizeCodecs(
    source.codecs
  );

  if (!mime) {
    if (suppliedCodecs) {
      throw new TypeError(
        "Codecs cannot be specified without a MIME type."
      );
    }

    return "";
  }

  const codecsMatches = [
    ...mime.matchAll(
      /;\s*codecs\s*=\s*(?:"([^"]*)"|([^;\s]+))/gi
    )
  ];

  if (codecsMatches.length > 1) {
    throw new TypeError(
      "The MIME type contains more than one codecs parameter."
    );
  }

  if (codecsMatches.length === 1) {
    const match = codecsMatches[0];

    const embeddedCodecs = normalizeCodecs(
      match[1] !== undefined
        ? match[1]
        : match[2]
    );

    if (
      suppliedCodecs &&
      suppliedCodecs !== embeddedCodecs
    ) {
      throw new TypeError(
        "The separate codecs value conflicts with the MIME codecs parameter."
      );
    }

    return mime;
  }

  if (!suppliedCodecs) {
    return mime;
  }

  return `${mime}; codecs="${suppliedCodecs}"`;
};

export class MediaSourceHelper {
  constructor(options = {}) {
    if (!isObject(options)) {
      throw new TypeError(
        "MediaSourceHelper options must be an object."
      );
    }

    const merged = {
      allowedProtocols: ["http:", "https:", "blob:"],
      baseUrl:
        typeof location !== "undefined"
          ? location.href
          : "https://local.invalid/",
      basePath: null,
      allowedOrigins: null,
      allowProtocolRelative: false,
      allowMixedContent: false,
      ...options
    };

    if (
      !Array.isArray(merged.allowedProtocols) ||
      merged.allowedProtocols.length === 0
    ) {
      throw new TypeError(
        "allowedProtocols must be a non-empty array."
      );
    }

    const protocols = new Set();

    for (const item of merged.allowedProtocols) {
      const protocol = normalizeProtocol(item);

      if (!ALLOWED_PROTOCOLS.has(protocol)) {
        throw new TypeError(
          `The protocol "${item}" cannot be allowed. Choose from: http, https, blob.`
        );
      }

      protocols.add(protocol);
    }

    let base;

    try {
      base = new URL(cleanString(merged.baseUrl));
    } catch {
      throw new TypeError(
        "baseUrl must be a valid absolute URL."
      );
    }

    let origins = null;

    if (
      merged.allowedOrigins !== null &&
      merged.allowedOrigins !== undefined
    ) {
      if (!Array.isArray(merged.allowedOrigins)) {
        throw new TypeError(
          "allowedOrigins must be an array or null."
        );
      }

      origins = new Set(
        merged.allowedOrigins.map((item) => {
          try {
            return new URL(cleanString(item)).origin;
          } catch {
            throw new TypeError(
              `Invalid origin in allowedOrigins: ${item}`
            );
          }
        })
      );
    }

    this.options = Object.freeze({
      ...merged,
      allowedProtocols: [...protocols],
      baseUrl: base.href,
      allowedOrigins: origins ? [...origins] : null,
      allowProtocolRelative:
        merged.allowProtocolRelative === true,
      allowMixedContent:
        merged.allowMixedContent === true
    });

    this.allowedProtocols = protocols;
    this.allowedOrigins = origins;
    this.baseOrigin = base.origin;
    this.baseProtocol = base.protocol;

    this.createdElements = new Set();
    this.preloadKeys = new Set();
    this.destroyed = false;
  }

  #assertActive() {
    if (this.destroyed) {
      throw new Error(
        "MediaSourceHelper has been destroyed."
      );
    }
  }

  getActiveCount() {
    return this.createdElements.size;
  }

  resolve(src, options = {}) {
    this.#assertActive();

    const input = toInputString(src);

    if (!input) {
      throw new TypeError(
        "Media source URL is required."
      );
    }

    if (hasControlCharacters(input)) {
      throw new TypeError(
        "Media source URL contains control characters."
      );
    }

    if (input.includes("\\")) {
      throw new TypeError(
        "Media source URL contains a backslash. Use forward slashes."
      );
    }

    if (/^(javascript|vbscript|data|file):/i.test(input)) {
      throw new TypeError(
        "Media source uses a disallowed protocol."
      );
    }

    if (
      isProtocolRelative(input) &&
      !this.options.allowProtocolRelative
    ) {
      throw new TypeError(
        "Protocol-relative media URLs are not allowed."
      );
    }

    let url;
    let resolutionBase;

    try {
      resolutionBase = new URL(
        options.baseUrl || this.options.baseUrl
      );

      url = new URL(input, resolutionBase);
    } catch {
      throw new TypeError(
        "Media source URL is invalid."
      );
    }

    if (!this.allowedProtocols.has(url.protocol)) {
      const hint = !this.allowedProtocols.has(this.baseProtocol)
        ? " (The page itself is not on http or https, so relative addresses cannot work. Pass a baseUrl.)"
        : "";

      throw new TypeError(
        `Media source protocol is not allowed: ${url.protocol}${hint}`
      );
    }

    if (url.username || url.password) {
      throw new TypeError(
        "Media source URLs must not contain a user name or password."
      );
    }

    if (
      url.protocol === "http:" &&
      this.baseProtocol === "https:" &&
      !this.options.allowMixedContent &&
      !LOCAL_HOSTNAMES.has(url.hostname)
    ) {
      throw new TypeError(
        "Media source uses http on an https page (mixed content). Use https."
      );
    }

    const isBlob = url.protocol === "blob:";

    if (
      !isBlob &&
      this.allowedOrigins &&
      url.origin !== this.baseOrigin &&
      !this.allowedOrigins.has(url.origin)
    ) {
      throw new TypeError(
        `Media source origin is not allowed: ${url.origin}`
      );
    }

    /*
     * basePath is evaluated against the effective base URL used
     * for this resolution, including a per-call baseUrl override.
     */
    if (
      this.options.basePath &&
      !isBlob &&
      url.origin === resolutionBase.origin
    ) {
      let decodedPath;

      try {
        decodedPath = decodeURIComponent(url.pathname);
      } catch {
        throw new TypeError(
          "Media source URL contains invalid path encoding."
        );
      }

      if (
        hasControlCharacters(decodedPath) ||
        decodedPath.includes("\\") ||
        decodedPath.split("/").includes("..")
      ) {
        throw new TypeError(
          "Media source path traversal is not allowed."
        );
      }

      if (
        !isWithinBasePath(
          decodedPath,
          this.options.basePath
        )
      ) {
        throw new TypeError(
          "Media source is outside the permitted base path."
        );
      }
    }

    return url.href;
  }

  /*
   * Resolves a srcset text such as "a.avif 1x, b.avif 2x".
   * Every address is checked. Addresses must not contain commas.
   *
   * This helper accepts one descriptor per candidate:
   * - positive integer width descriptors, e.g. 640w
   * - positive density descriptors, e.g. 1x or 1.5x
   *
   * Width and density descriptors cannot be mixed.
   */
  resolveSrcset(srcset, options = {}) {
    const text = cleanString(srcset);

    if (!text) {
      throw new TypeError("A srcset value is required.");
    }

    const candidates = text
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);

    if (candidates.length === 0) {
      throw new TypeError("A srcset value is required.");
    }

    const seenDescriptors = new Set();
    let descriptorKind = null;
    let hasDescriptorlessCandidate = false;

    const resolved = candidates.map((candidate) => {
      const parts = candidate.split(/\s+/);
      const url = parts.shift();
      const descriptors = parts;

      if (descriptors.length > 1) {
        throw new TypeError(
          `A srcset candidate may contain only one descriptor: ${candidate}`
        );
      }

      if (descriptors.length === 0) {
        if (hasDescriptorlessCandidate || candidates.length > 1) {
          throw new TypeError(
            "Descriptorless srcset candidates cannot be combined with other candidates."
          );
        }

        hasDescriptorlessCandidate = true;
      } else {
        const descriptor = descriptors[0];

        const widthMatch = descriptor.match(
          /^([1-9]\d*)w$/i
        );

        const densityMatch = descriptor.match(
          /^(?:(\d+(?:\.\d+)?)|(\.\d+))x$/i
        );

        let currentKind;
        let numericValue;

        if (widthMatch) {
          currentKind = "w";
          numericValue = Number(widthMatch[1]);
        } else if (densityMatch) {
          currentKind = "x";
          numericValue = Number(
            densityMatch[1] || densityMatch[2]
          );
        } else {
          throw new TypeError(
            `Invalid srcset descriptor: ${descriptor}`
          );
        }

        if (
          !Number.isFinite(numericValue) ||
          numericValue <= 0
        ) {
          throw new TypeError(
            `Srcset descriptor must be greater than zero: ${descriptor}`
          );
        }

        if (
          descriptorKind &&
          descriptorKind !== currentKind
        ) {
          throw new TypeError(
            "Width and density descriptors cannot be mixed in one srcset."
          );
        }

        descriptorKind = currentKind;

        const normalizedDescriptor =
          `${numericValue}${currentKind}`;

        if (seenDescriptors.has(normalizedDescriptor)) {
          throw new TypeError(
            `Duplicate srcset descriptor: ${descriptor}`
          );
        }

        seenDescriptors.add(normalizedDescriptor);
      }

      return [
        this.resolve(url, options),
        ...descriptors
      ].join(" ");
    });

    return resolved.join(", ");
  }

  createImage(src, options = {}) {
    return this.#createElement("image", src, options);
  }

  createAudio(src, options = {}) {
    return this.#createElement("audio", src, options);
  }

  createVideo(src, options = {}) {
    return this.#createElement("video", src, options);
  }

  createElement(type, src, options = {}) {
    if (!MEDIA_TAGS.has(type)) {
      throw new TypeError(
        type === "stream"
          ? "Streams are played with createAudio() or createVideo()."
          : `Unsupported media element type: ${type}`
      );
    }

    return this.#createElement(type, src, options);
  }

  #createElement(type, src, options = {}) {
    this.#assertActive();

    if (typeof document === "undefined") {
      throw new Error(
        "Media elements can only be created in a browser."
      );
    }

    const resolved = this.resolve(src, options);

    const element = document.createElement(
      MEDIA_TAGS.get(type)
    );

    if (type === "image") {
      element.decoding = options.decoding || "async";

      if (options.alt !== undefined) {
        element.alt = String(options.alt);
      }

      if (options.width) {
        element.width = options.width;
      }

      if (options.height) {
        element.height = options.height;
      }

      if (options.loading === "lazy") {
        element.loading = "lazy";
      } else if (options.loading === "eager") {
        element.loading = "eager";
      }

      if (options.fetchPriority) {
        element.fetchPriority = options.fetchPriority;
      }
    }

    if (type === "audio" || type === "video") {
      element.preload = normalizePreload(options.preload);
      element.controls = options.controls === true;
      element.loop = options.loop === true;
      element.muted = options.muted === true;
      element.autoplay = false;

      if (type === "video") {
        element.playsInline = options.playsInline !== false;
      }
    }

    let crossOrigin = options.crossOrigin;

    if (
      crossOrigin === undefined &&
      options.webAudio === true &&
      !resolved.startsWith("blob:") &&
      new URL(resolved).origin !== this.baseOrigin
    ) {
      crossOrigin = "anonymous";
    }

    if (crossOrigin !== undefined) {
      element.crossOrigin = crossOrigin;
    }

    if (!options.deferSrc) {
      element.src = resolved;
    }

    this.createdElements.add(element);

    return element;
  }

  createSourceElement(
  createSourceElement(
  source,
  { forPicture = false, baseUrl } = {}
) {
  this.#assertActive();

  if (typeof document === "undefined") {
    throw new Error(
      "Source elements require a browser."
    );
  }

  if (!isObject(source)) {
    throw new TypeError(
      "Source configuration must be an object."
    );
  }

  const hasSrc = cleanString(source.src) !== "";
  const hasSrcset = cleanString(source.srcset) !== "";

  if (forPicture && !hasSrcset && !hasSrc) {
    throw new TypeError(
      "A picture source requires a srcset or src value."
    );
  }

  if (!forPicture && !hasSrc) {
    throw new TypeError(
      "A source element requires a src value."
    );
  }

  const element = document.createElement("source");

  if (forPicture) {
    element.srcset = this.resolveSrcset(
      source.srcset || source.src,
      { baseUrl }
    );
  } else {
    element.src = this.resolve(
      source.src,
      { baseUrl }
    );
  }

  /*
   * MIME and codecs are combined safely.
   * Existing MIME codecs are preserved.
   * Separate codecs are appended only when needed.
   */
  const mimeType = buildSourceMimeType(source);

  if (mimeType) {
    element.type = mimeType;
  }

  if (source.media) {
    element.media = cleanString(source.media);
  }

  if (source.sizes) {
    element.sizes = cleanString(source.sizes);
  }

  return element;
}

  createPicture(sources, fallback, options = {}) {
    this.#assertActive();

    if (typeof document === "undefined") {
      throw new Error(
        "Picture elements require a browser."
      );
    }

    if (!Array.isArray(sources)) {
      throw new TypeError(
        "Picture sources must be an array."
      );
    }

    const sourceElements = sources.map((source) =>
      this.createSourceElement(source, {
        forPicture: true,
        baseUrl: options.baseUrl
      })
    );

    const fallbackUrl = this.resolve(fallback, options);

    const image = this.createImage(fallback, {
      ...options,
      deferSrc: true
    });

    const picture = document.createElement("picture");

    for (const element of sourceElements) {
      picture.appendChild(element);
    }

    picture.appendChild(image);

    image.src = fallbackUrl;

    this.createdElements.add(picture);

    return {
      picture,
      image
    };
  }

  #getPreloadSettings(src, options) {
    const href = this.resolve(src, options);

    const as = cleanString(options.as) || "fetch";

    if (!PRELOAD_DESTINATIONS.has(as)) {
      throw new TypeError(
        `Unsupported preload destination: ${as}`
      );
    }

    const type = cleanString(options.type);

    const crossOrigin =
      options.crossOrigin !== undefined
        ? options.crossOrigin
        : as === "fetch" || as === "font"
          ? "anonymous"
          : undefined;

    const key = [
      href,
      as,
      type,
      crossOrigin === undefined
        ? ""
        : cleanString(String(crossOrigin)) || "anonymous"
    ].join("|");

    return {
      href,
      as,
      type,
      crossOrigin,
      key
    };
  }

  #releasePreloadKey(key) {
    this.preloadKeys.delete(key);

    const entry = PRELOAD_LINKS.get(key);

    if (!entry) {
      return false;
    }

    entry.owners.delete(this);

    if (entry.owners.size === 0) {
      entry.link.remove();
      PRELOAD_LINKS.delete(key);
    }

    return true;
  }

  preload(src, options = {}) {
    this.#assertActive();

    if (typeof document === "undefined") {
      return null;
    }

    const settings = this.#getPreloadSettings(
      src,
      options
    );

    let entry = PRELOAD_LINKS.get(settings.key);

    if (!entry) {
      const link = document.createElement("link");

      link.rel = "preload";
      link.href = settings.href;
      link.as = settings.as;

      if (settings.type) {
        link.type = settings.type;
      }

      if (settings.crossOrigin !== undefined) {
        link.crossOrigin = settings.crossOrigin;
      }

      document.head.appendChild(link);

      entry = {
        link,
        owners: new Set()
      };

      PRELOAD_LINKS.set(settings.key, entry);
    }

    entry.owners.add(this);
    this.preloadKeys.add(settings.key);

    return entry.link;
  }

  preloadMedia(
  src,
  { type = "audio", timeoutMs = 15000, ...options } = {}
) {
  this.#assertActive();

  if (typeof document === "undefined") {
    return Promise.resolve(null);
  }

  if (type !== "audio" && type !== "video") {
    throw new TypeError(
      "preloadMedia type must be audio or video."
    );
  }

  const element = this.#createElement(
    type,
    src,
    {
      ...options,
      preload: "auto"
    }
  );

  return new Promise(resolve => {
    let finished = false;

    const cleanup = () => {
      clearTimeout(timer);
      element.removeEventListener("canplaythrough", onReady);
      element.removeEventListener("loadedmetadata", onReady);
      element.removeEventListener("error", onError);
    };

    const finish = value => {
      if (finished) {
        return;
      }

      finished = true;
      cleanup();

      if (value === null) {
        try {
          this.release(element);
        } catch {
          // Ignore release errors during failed preload.
        }
      }

      resolve(value);
    };

    const onReady = () => finish(element);
    const onError = () => finish(null);

    const timer = setTimeout(
      () => finish(null),
      timeoutMs
    );

    element.addEventListener("canplaythrough", onReady, {
      once: true
    });

    element.addEventListener("loadedmetadata", onReady, {
      once: true
    });

    element.addEventListener("error", onError, {
      once: true
    });

    try {
      element.load();
    } catch {
      finish(null);
    }
  });
}

  removePreload(src, options = {}) {
    this.#assertActive();

    const settings = this.#getPreloadSettings(
      src,
      options
    );

    return this.#releasePreloadKey(settings.key);
  }

  release(element, { revokeObjectUrl = false } = {}) {
  this.#assertActive();

  if (!element || !this.createdElements.has(element)) {
    return false;
  }

  this.createdElements.delete(element);

  const elements = element.tagName === "PICTURE"
    ? [
        ...element.querySelectorAll("img, source"),
        element
      ]
    : [element];

  for (const item of elements) {
    this.createdElements.delete(item);

    if (
      revokeObjectUrl &&
      item.src
    ) {
      revokeIfBlobUrl(item.src);
    }

    if (
      item.tagName === "AUDIO" ||
      item.tagName === "VIDEO"
    ) {
      try {
        item.pause();
        item.removeAttribute("src");
        item.load();
      } catch {
        // Ignore media cleanup errors.
      }
    }

    item.remove();
  }

  return true;
}

  destroy() {
    if (this.destroyed) {
      return;
    }

    this.destroyed = true;

    for (const key of [...this.preloadKeys]) {
      this.#releasePreloadKey(key);
    }

    for (const element of [...this.createdElements]) {
      this.createdElements.delete(element);

      try {
        if (
          element.tagName === "AUDIO" ||
          element.tagName === "VIDEO"
        ) {
          element.pause();
          element.removeAttribute("src");
          element.load();
        }

        element.remove();
      } catch {
        // Ignore cleanup errors.
      }
    }

    this.createdElements.clear();
    this.preloadKeys.clear();
  }
}

export { MediaSourceHelper as MediaSource };

export function createMediaSource(options = {}) {
  return new MediaSourceHelper(options);
}

export default createMediaSource;
