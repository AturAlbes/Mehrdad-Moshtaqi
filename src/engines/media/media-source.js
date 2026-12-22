
/*
 * Mehrdad Moshtaqi Website
 * Media Source
 * Version: 1.4.0
 *
 * Resolves, validates and prepares media sources.
 * Does not autoplay or download media by itself.
 *
 * Naming note:
 * The class is now called MediaSourceHelper, because "MediaSource" is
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

// Values a media element understands. The manifest value "eager"
// has no element equivalent and is treated as "auto".
const PRELOAD_VALUES = new Set([
  "none",
  "metadata",
  "auto"
]);

const PRELOAD_DESTINATIONS = new Set([
  "image",
  "audio",
  "video",
  "fetch",
  "font",
  "script",
  "style"
]);

const LOCAL_HOSTNAMES = new Set([
  "localhost",
  "127.0.0.1",
  "[::1]"
]);

/*
 * Preload links are shared by all MediaSourceHelper objects, so each
 * link remembers which objects use it. It is removed only when the
 * last one lets go.
 * key -> { link, owners: Set<MediaSourceHelper> }
 */
const PRELOAD_LINKS = new Map();

const isObject = (value) =>
  value !== null &&
  typeof value === "object" &&
  !Array.isArray(value);

const cleanString = (value) =>
  typeof value === "string" ? value.trim() : "";

const toInputString = (value) =>
  typeof URL !== "undefined" && value instanceof URL
    ? value.href
    : cleanString(value);

const isProtocolRelative = (value) =>
  value.startsWith("//");

const hasControlCharacters = (value) =>
  /[\u0000-\u001F\u007F]/.test(value);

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

const MIME_PATTERN =
  /^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*(\s*;.*)?$/;

/*
 * Returns the MIME type to put in a <source type="..."> attribute,
 * or "" if the source has none.
 * - mimeType / mime is used first
 * - `type` is used only if it really is a MIME type ("audio/mpeg"),
 *   never if it is just a media kind ("audio")
 * - codecs are added when given separately
 */
const getSourceMimeType = (source) => {
  const mime = cleanString(
    source.mimeType || source.mime
  ).toLowerCase();

  const declared = cleanString(source.type).toLowerCase();

  const base = MIME_PATTERN.test(mime)
    ? mime
    : MIME_PATTERN.test(declared)
      ? declared
      : "";

  if (!base) {
    return "";
  }

  const codecs = cleanString(source.codecs);

  return codecs && !/codecs\s*=/i.test(base)
    ? `${base}; codecs="${codecs}"`
    : base;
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

      // Only web protocols can ever be allowed.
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

  /*
   * Number of elements created here and not released yet.
   */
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

    // Browsers read a backslash as a slash, so "/\\evil.com/a.mp3"
    // would silently become the protocol-relative "//evil.com/a.mp3".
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

    try {
      url = new URL(
        input,
        options.baseUrl || this.options.baseUrl
      );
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

    // An insecure address on a secure page is blocked or rewritten
    // by browsers, which would look like a silently missing file.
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

    // blob: addresses are created by the page itself.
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

    if (
      this.options.basePath &&
      !isBlob &&
      url.origin === this.baseOrigin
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

    return candidates
      .map((candidate) => {
        const [url, ...descriptors] =
          candidate.split(/\s+/);

        for (const descriptor of descriptors) {
          if (!/^\d+(\.\d+)?[wx]$/i.test(descriptor)) {
            throw new TypeError(
              `Invalid srcset descriptor: ${descriptor}`
            );
          }
        }

        return [this.resolve(url, options), ...descriptors]
          .join(" ");
      })
      .join(", ");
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

      // Only video elements have playsInline.
      if (type === "video") {
        element.playsInline = options.playsInline !== false;
      }
    }

    // crossOrigin must be set before src.
    // Audio from another origin that goes through Web Audio is
    // silent unless it is requested with CORS, so the option
    // webAudio: true turns that on automatically.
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

    // createPicture() sets src later, after the <source> list is in place.
    if (!options.deferSrc) {
      element.src = resolved;
    }

    this.createdElements.add(element);

    return element;
  }

  /*
   * Creates a <source> element.
   * By default it is for audio / video (uses src).
   * With { forPicture: true } it is for <picture> (uses srcset),
   * because browsers ignore src on a <source> inside <picture>.
   */
  createSourceElement(source, { forPicture = false, baseUrl } = {}) {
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

    const element = document.createElement("source");

    if (forPicture) {
      element.srcset = this.resolveSrcset(
        source.srcset || source.src,
        { baseUrl }
      );
    } else {
      element.src = this.resolve(source.src, { baseUrl });
    }

    // The type attribute must be a MIME type such as "audio/mpeg".
    // Registry sources keep the media kind ("audio") in `type`, so the
    // MIME type is read from mimeType first.
    const mimeType = getSourceMimeType(source);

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

    // Build and check everything first, so a bad entry leaves
    // nothing half-created behind.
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

    // Set last, otherwise the fallback is downloaded as well.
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

    // Preloads of type "fetch" and "font" need a crossorigin
    // setting, otherwise the file is downloaded twice.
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

    return { href, as, type, crossOrigin, key };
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

    const { href, as, type, crossOrigin, key } =
      this.#getPreloadSettings(src, options);

    const existing = PRELOAD_LINKS.get(key);

    if (existing && existing.link.isConnected) {
      existing.owners.add(this);
      this.preloadKeys.add(key);

      return existing.link;
    }

    const link = document.createElement("link");

    link.rel = "preload";
    link.href = href;
    link.as = as;

    if (type) {
      link.type = type;
    }

    if (crossOrigin !== undefined) {
      link.crossOrigin = crossOrigin;
    }

    if (options.fetchPriority) {
      link.fetchPriority = options.fetchPriority;
    }

    document.head.appendChild(link);

    // If the old link was removed from the page, keep its other users.
    PRELOAD_LINKS.set(key, {
      link,
      owners: new Set([...(existing?.owners ?? []), this])
    });

    this.preloadKeys.add(key);

    return link;
  }

  /*
   * Downloads an audio or video file before it is needed.
   * preload() cannot do this reliably: browsers largely ignore
   * <link rel="preload"> for audio and video.
   *
   * Returns { element, ready }. Play that same element later.
   * ready resolves to true (can play), or false (error or timeout).
   * Some phones delay loading until the visitor has touched the page.
   */
  preloadMedia(src, { type = "audio", timeoutMs = 15000, ...options } = {}) {
    if (type !== "audio" && type !== "video") {
      throw new TypeError('preloadMedia() type must be "audio" or "video".');
    }

    const element = this.#createElement(type, src, {
      ...options,
      preload: "auto"
    });

    const ready = new Promise((resolve) => {
      let timer = null;

      const finish = (value) => {
        clearTimeout(timer);
        element.removeEventListener("canplaythrough", onReady);
        element.removeEventListener("error", onError);
        element.removeEventListener("emptied", onError);
        resolve(value);
      };

      const onReady = () => finish(true);
      const onError = () => finish(false);

      element.addEventListener("canplaythrough", onReady);
      element.addEventListener("error", onError);
      element.addEventListener("emptied", onError);
      timer = setTimeout(() => finish(false), timeoutMs);
    });

    element.load();

    return { element, ready };
  }

  /*
   * Lets go of a preload. The link itself is removed only when no
   * other MediaSourceHelper still uses it.
   */
  removePreload(src, options = {}) {
    if (this.destroyed || typeof document === "undefined") {
      return false;
    }

    const { key } = this.#getPreloadSettings(src, options);

    if (!this.preloadKeys.has(key)) {
      return false;
    }

    return this.#releasePreloadKey(key);
  }

  /*
   * Frees an element created here.
   * With { revokeObjectUrl: true }, blob: addresses are released
   * too (only do this if nothing else uses that blob).
   */
  release(element, { revokeObjectUrl = false } = {}) {
    if (!element) {
      return false;
    }

    const tag = element.tagName;

    if (tag === "AUDIO" || tag === "VIDEO") {
      try {
        element.pause();
      } catch {
        // Ignore pause errors during cleanup.
      }

      if (revokeObjectUrl) {
        revokeIfBlobUrl(element.getAttribute("src"));
      }

      element.removeAttribute("src");

      for (const source of element.querySelectorAll("source")) {
        if (revokeObjectUrl) {
          revokeIfBlobUrl(source.getAttribute("src"));
        }

        source.removeAttribute("src");
      }

      try {
        element.load();
      } catch {
        // Ignore browser cleanup errors.
      }
    } else if (tag === "IMG") {
      if (revokeObjectUrl) {
        revokeIfBlobUrl(element.getAttribute("src"));
      }

      element.removeAttribute("src");
      element.removeAttribute("srcset");
    } else if (tag === "PICTURE") {
      for (const source of element.querySelectorAll("source")) {
        if (revokeObjectUrl) {
          revokeIfBlobUrl(source.getAttribute("srcset")?.split(/\s+/)[0]);
        }

        source.removeAttribute("srcset");
      }

      for (const image of element.querySelectorAll("img")) {
        this.release(image, { revokeObjectUrl });
      }
    }

    this.createdElements.delete(element);

    return true;
  }

  destroy() {
    if (this.destroyed) {
      return;
    }

    for (const element of [...this.createdElements]) {
      this.release(element);
    }

    for (const key of [...this.preloadKeys]) {
      this.#releasePreloadKey(key);
    }

    this.preloadKeys.clear();
    this.createdElements.clear();

    this.destroyed = true;
  }
}

// Old name, kept so existing imports keep working.
export { MediaSourceHelper as MediaSource };

export function createMediaSource(options = {}) {
  return new MediaSourceHelper(options);
}

export default createMediaSource;
