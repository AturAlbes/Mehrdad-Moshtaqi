
/*
 * Mehrdad Moshtaqi Website
 * Media Source Resolver
 * Version: 1.0.0
 *
 * Resolves safe media URLs and creates browser source descriptors.
 * It never starts playback or downloads a media file by itself.
 */

const ALLOWED_PROTOCOLS = new Set([
  "http:",
  "https:",
  "blob:"
]);

function isAbsoluteUrl(value) {
  return /^[a-zA-Z][a-zA-Z\d+.-]*:/.test(value);
}

export class MediaSource {
  constructor(options = {}) {
    this.baseUrl = String(
      options.baseUrl || ""
    ).trim();

    this.allowedProtocols = new Set(
      options.allowedProtocols ||
      [...ALLOWED_PROTOCOLS]
    );
  }

  resolve(source) {
    const input = typeof source === "string"
      ? { src: source }
      : (source || {});

    const raw = String(
      input.src || input.url || ""
    ).trim();

    if (!raw) {
      throw new TypeError(
        "Media source URL is required."
      );
    }

    if (/^(javascript|vbscript):/i.test(raw)) {
      throw new TypeError(
        "Unsafe media URL protocol."
      );
    }

    if (raw.startsWith("//")) {
      const protocol =
        typeof location !== "undefined"
          ? location.protocol
          : "https:";

      return `${protocol}${raw}`;
    }

    if (isAbsoluteUrl(raw)) {
      let parsed;

      try {
        parsed = new URL(raw);
      } catch {
        throw new TypeError(
          "Invalid media URL."
        );
      }

      if (
        !this.allowedProtocols.has(
          parsed.protocol
        )
      ) {
        throw new TypeError(
          `Media URL protocol is not allowed: ${parsed.protocol}`
        );
      }

      return parsed.href;
    }

    if (!this.baseUrl) {
      return raw.replace(/\\/g, "/");
    }

    try {
      const base = this.baseUrl.endsWith("/")
        ? this.baseUrl
        : `${this.baseUrl}/`;

      return new URL(raw, base).href;
    } catch {
      throw new TypeError(
        "Unable to resolve media URL against baseUrl."
      );
    }
  }

  resolveSource(source) {
    const input = typeof source === "string"
      ? { src: source }
      : (source || {});

    return {
      ...input,

      src: this.resolve(input),

      mimeType:
        input.mimeType ||
        input.mime ||
        null
    };
  }

  createSourceElement(source) {
    if (typeof document === "undefined") {
      throw new Error(
        "Source elements can only be created in a browser."
      );
    }

    const resolved = this.resolveSource(source);

    const element = document.createElement("source");

    element.src = resolved.src;

    if (resolved.mimeType) {
      const codecs = resolved.codecs
        ? `; codecs="${resolved.codecs}"`
        : "";

      element.type =
        `${resolved.mimeType}${codecs}`;
    }

    if (resolved.media) {
      element.media = resolved.media;
    }

    return element;
  }

  createMediaElement(source, options = {}) {
    if (typeof document === "undefined") {
      throw new Error(
        "Media elements can only be created in a browser."
      );
    }

    const resolved = this.resolveSource(source);

    const kind =
      options.kind ||
      resolved.type;

    if (
      !["image", "audio", "video"].includes(kind)
    ) {
      throw new TypeError(
        `Cannot create an element for media type: ${kind}`
      );
    }

    const element = document.createElement(kind);

    if (kind === "image") {
      element.decoding =
        options.decoding || "async";

      if (options.loading) {
        element.loading = options.loading;
      }

      if (options.alt !== undefined) {
        element.alt = String(options.alt);
      }

      if (options.width) {
        element.width = Number(options.width);
      }

      if (options.height) {
        element.height = Number(options.height);
      }

      if (options.fetchPriority) {
        element.fetchPriority =
          options.fetchPriority;
      }
    } else {
      element.preload =
        options.preload || "none";

      if (options.controls !== undefined) {
        element.controls =
          Boolean(options.controls);
      }

      if (options.muted !== undefined) {
        element.muted =
          Boolean(options.muted);
      }

      if (options.loop !== undefined) {
        element.loop =
          Boolean(options.loop);
      }

      if (options.playsInline !== undefined) {
        element.playsInline =
          Boolean(options.playsInline);
      }
    }

    element.src = resolved.src;

    return element;
  }

  preload(source, options = {}) {
    if (typeof document === "undefined") {
      return null;
    }

    const resolved = this.resolveSource(source);

    const kind =
      options.as ||
      resolved.type;

    if (
      ![
        "image",
        "audio",
        "video",
        "font",
        "fetch"
      ].includes(kind)
    ) {
      throw new TypeError(
        `Unsupported preload destination: ${kind}`
      );
    }

    const link = document.createElement("link");

    link.rel = "preload";
    link.as = kind;
    link.href = resolved.src;

    if (resolved.mimeType) {
      link.type = resolved.mimeType;
    }

    if (options.crossOrigin) {
      link.crossOrigin = options.crossOrigin;
    }

    if (options.fetchPriority) {
      link.fetchPriority =
        options.fetchPriority;
    }

    document.head.appendChild(link);

    return link;
  }
}

export function createMediaSource(options = {}) {
  return new MediaSource(options);
}

export default createMediaSource;
