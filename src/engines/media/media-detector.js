

/*
 * Mehrdad Moshtaqi Website
 * Media Format Detector
 * Version: 1.1.0
 *
 * Detects media formats and browser-native playback capability.
 * It does not download media files.
 *
 * Capability results:
 * true  = browser support confirmed
 * false = browser support rejected
 * null  = capability could not be determined
 */

const FORMAT_DEFINITIONS = {
  // Images
  avif: { kind: "image", mimeType: "image/avif", rank: 100 },
  webp: { kind: "image", mimeType: "image/webp", rank: 95 },
  jxl: { kind: "image", mimeType: "image/jxl", rank: 90 },
  jpg: { kind: "image", mimeType: "image/jpeg", rank: 85 },
  jpeg: { kind: "image", mimeType: "image/jpeg", rank: 85 },
  png: { kind: "image", mimeType: "image/png", rank: 80 },
  apng: { kind: "image", mimeType: "image/apng", rank: 75 },
  gif: { kind: "image", mimeType: "image/gif", rank: 65 },
  svg: { kind: "image", mimeType: "image/svg+xml", rank: 70 },
  bmp: { kind: "image", mimeType: "image/bmp", rank: 40 },
  ico: { kind: "image", mimeType: "image/x-icon", rank: 40 },
  tif: { kind: "image", mimeType: "image/tiff", rank: 30 },
  tiff: { kind: "image", mimeType: "image/tiff", rank: 30 },
  heic: { kind: "image", mimeType: "image/heic", rank: 35 },
  heif: { kind: "image", mimeType: "image/heif", rank: 35 },

  // Audio
  opus: { kind: "audio", mimeType: "audio/ogg; codecs=opus", rank: 100 },
  oga: { kind: "audio", mimeType: "audio/ogg", rank: 85 },
  ogg: { kind: "audio", mimeType: "audio/ogg", rank: 85 },
  mp3: { kind: "audio", mimeType: "audio/mpeg", rank: 90 },
  mpga: { kind: "audio", mimeType: "audio/mpeg", rank: 90 },
  m4a: { kind: "audio", mimeType: "audio/mp4", rank: 95 },
  mp4a: { kind: "audio", mimeType: "audio/mp4", rank: 95 },
  aac: { kind: "audio", mimeType: "audio/aac", rank: 80 },
  wav: { kind: "audio", mimeType: "audio/wav", rank: 65 },
  wave: { kind: "audio", mimeType: "audio/wav", rank: 65 },
  flac: { kind: "audio", mimeType: "audio/flac", rank: 75 },
  aif: { kind: "audio", mimeType: "audio/aiff", rank: 45 },
  aiff: { kind: "audio", mimeType: "audio/aiff", rank: 45 },
  mid: { kind: "audio", mimeType: "audio/midi", rank: 35 },
  midi: { kind: "audio", mimeType: "audio/midi", rank: 35 },
  amr: { kind: "audio", mimeType: "audio/amr", rank: 25 },
  caf: { kind: "audio", mimeType: "audio/x-caf", rank: 30 },
  "3gp": { kind: "audio", mimeType: "audio/3gpp", rank: 20 },

  // Video
  mp4: { kind: "video", mimeType: "video/mp4", rank: 95 },
  m4v: { kind: "video", mimeType: "video/mp4", rank: 90 },
  webm: { kind: "video", mimeType: "video/webm", rank: 100 },
  ogv: { kind: "video", mimeType: "video/ogg", rank: 70 },
  mov: { kind: "video", mimeType: "video/quicktime", rank: 55 },
  qt: { kind: "video", mimeType: "video/quicktime", rank: 50 },
  mkv: { kind: "video", mimeType: "video/x-matroska", rank: 45 },
  avi: { kind: "video", mimeType: "video/x-msvideo", rank: 35 },
  wmv: { kind: "video", mimeType: "video/x-ms-wmv", rank: 25 },
  flv: { kind: "video", mimeType: "video/x-flv", rank: 20 },
  mpg: { kind: "video", mimeType: "video/mpeg", rank: 35 },
  mpeg: { kind: "video", mimeType: "video/mpeg", rank: 35 },
  m2v: { kind: "video", mimeType: "video/mpeg", rank: 30 },
  ts: { kind: "video", mimeType: "video/mp2t", rank: 30 },
  m2ts: { kind: "video", mimeType: "video/mp2t", rank: 30 },
  mts: { kind: "video", mimeType: "video/mp2t", rank: 30 },
  "3g2": { kind: "video", mimeType: "video/3gpp2", rank: 20 },

  // Streaming
  m3u8: {
    kind: "stream",
    mimeType: "application/vnd.apple.mpegurl",
    rank: 80
  },
  mpd: {
    kind: "stream",
    mimeType: "application/dash+xml",
    rank: 80
  }
};

const MIME_TO_KIND = {
  image: "image",
  audio: "audio",
  video: "video",
  application: "stream"
};

const BASELINE_IMAGE_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/svg+xml",
  "image/bmp",
  "image/x-icon"
]);

function cleanMimeType(value) {
  return String(value || "")
    .trim()
    .toLowerCase();
}

function getMimeEssence(value) {
  return cleanMimeType(value).split(";")[0].trim();
}

function getExtension(value) {
  const input = String(value || "").trim();

  if (!input) {
    return "";
  }

  let pathname = input;

  try {
    pathname = new URL(
      input,
      "https://local.invalid/"
    ).pathname;
  } catch {
    pathname = input.split(/[?#]/, 1)[0];
  }

  const fileName = pathname.slice(
    pathname.lastIndexOf("/") + 1
  );

  const dot = fileName.lastIndexOf(".");

  return dot >= 0
    ? fileName.slice(dot + 1).toLowerCase()
    : "";
}

function normalizeKind(value) {
  const kind = String(value || "").trim().toLowerCase();

  if (kind === "application") {
    return "stream";
  }

  return ["image", "audio", "video", "stream"].includes(kind)
    ? kind
    : null;
}

function buildCodecMimeType(mimeType, codecs) {
  const mime = cleanMimeType(mimeType);

  if (!mime) {
    return "";
  }

  if (!codecs || /codecs\s*=/i.test(mime)) {
    return mime;
  }

  return `${mime}; codecs="${String(codecs).trim()}"`;
}

export class MediaDetector {
  constructor(options = {}) {
    this.options = { ...options };

    this.audioElement = null;
    this.videoElement = null;

    this.imageSupportOverrides = new Map(
      Object.entries(options.imageSupport || {})
        .map(([mime, supported]) => [
          getMimeEssence(mime),
          supported === true
        ])
    );
  }

  getFormat(source) {
    const value = typeof source === "string"
      ? { src: source }
      : (source || {});

    const extension = String(
      value.extension || getExtension(value.src || value.url)
    ).trim().toLowerCase();

    const definition = FORMAT_DEFINITIONS[extension] || null;

    const suppliedMime = cleanMimeType(
      value.mimeType || value.mime || ""
    );

    const mimeType = suppliedMime || definition?.mimeType || null;

    const mimeKind = mimeType
      ? MIME_TO_KIND[getMimeEssence(mimeType).split("/")[0]]
      : null;

    const kind = normalizeKind(
      value.kind ||
      value.mediaType ||
      value.type ||
      mimeKind ||
      definition?.kind
    );

    return {
      extension,
      mimeType,
      kind,
      rank: definition?.rank ?? 0,
      known: Boolean(definition || mimeType),
      codecs: String(value.codecs || "").trim() || null
    };
  }

  detect(source) {
    const format = this.getFormat(source);

    const supported = this.canPlaySource({
      ...(typeof source === "string" ? { src: source } : source),
      type: format.kind,
      mimeType: format.mimeType,
      codecs: format.codecs
    });

    return {
      ...format,
      supported
    };
  }

  getSupportedFormats(kind = null) {
    const normalizedKind = normalizeKind(kind);

    return Object.entries(FORMAT_DEFINITIONS)
      .filter(([, item]) =>
        !normalizedKind || item.kind === normalizedKind
      )
      .map(([extension, item]) => ({
        extension,
        ...item
      }));
  }

  getMediaElement(kind) {
    if (typeof document === "undefined") {
      return null;
    }

    if (kind === "audio") {
      if (!this.audioElement) {
        this.audioElement = document.createElement("audio");
      }

      return this.audioElement;
    }

    if (kind === "video") {
      if (!this.videoElement) {
        this.videoElement = document.createElement("video");
      }

      return this.videoElement;
    }

    return null;
  }

  canPlaySource(source) {
    const value = typeof source === "string"
      ? { src: source }
      : (source || {});

    const format = this.getFormat(value);

    const kind = normalizeKind(
      value.type ||
      value.kind ||
      value.mediaType ||
      format.kind
    );

    if (!kind) {
      return null;
    }

    if (kind === "image") {
      return this.canDisplayImage(format.mimeType);
    }

    if (kind === "audio" || kind === "video") {
      return this.#canPlayNativeMedia(
        kind,
        format.mimeType,
        format.codecs
      );
    }

    if (kind === "stream") {
      return this.#canPlayNativeStream(
        format.mimeType,
        format.codecs
      );
    }

    return null;
  }

  #canPlayNativeMedia(kind, mimeType, codecs) {
    const element = this.getMediaElement(kind);

    if (
      !element ||
      typeof element.canPlayType !== "function"
    ) {
      return null;
    }

    if (!mimeType) {
      return null;
    }

    const fullType = buildCodecMimeType(mimeType, codecs);

    if (!fullType) {
      return null;
    }

    const result = element.canPlayType(fullType);

    if (result === "probably" || result === "maybe") {
      return true;
    }

    return false;
  }

  #canPlayNativeStream(mimeType, codecs) {
    const element = this.getMediaElement("video");

    if (
      !element ||
      typeof element.canPlayType !== "function"
    ) {
      return null;
    }

    if (!mimeType) {
      return null;
    }

    const essence = getMimeEssence(mimeType);

    const isHls = essence === "application/vnd.apple.mpegurl" ||
      essence === "application/x-mpegurl";

    const isDash = essence === "application/dash+xml";

    if (!isHls && !isDash) {
      return false;
    }

    const fullType = buildCodecMimeType(mimeType, codecs);
    const result = element.canPlayType(fullType);

    return result === "probably" || result === "maybe";
  }

  canDisplayImage(mimeType) {
    const essence = getMimeEssence(mimeType);

    if (!essence) {
      return null;
    }

    if (this.imageSupportOverrides.has(essence)) {
      return this.imageSupportOverrides.get(essence);
    }

    if (BASELINE_IMAGE_MIME_TYPES.has(essence)) {
      return true;
    }

    /*
     * CSS.supports() only validates CSS syntax; it does not prove
     * that the browser can decode an image format. Therefore modern
     * image formats remain unknown until a real decoder probe is added.
     */
    return null;
  }

  setImageSupport(mimeType, supported) {
    const essence = getMimeEssence(mimeType);

    if (!essence.startsWith("image/")) {
      throw new TypeError("A valid image MIME type is required.");
    }

    if (typeof supported !== "boolean") {
      throw new TypeError("Image support must be a boolean.");
    }

    this.imageSupportOverrides.set(essence, supported);

    return this;
  }

  getCapabilities() {
    const formats = this.getSupportedFormats();

    return {
      image: formats.filter(item => item.kind === "image"),
      audio: formats.filter(item => item.kind === "audio"),
      video: formats.filter(item => item.kind === "video"),
      streaming: formats.filter(item => item.kind === "stream"),

      browserChecksAvailable:
        typeof document !== "undefined",

      nativeHls: this.#canPlayNativeStream(
        "application/vnd.apple.mpegurl"
      ),

      nativeDash: this.#canPlayNativeStream(
        "application/dash+xml"
      )
    };
  }

  destroy() {
    this.audioElement = null;
    this.videoElement = null;
    this.imageSupportOverrides.clear();
  }
}

export function createMediaDetector(options = {}) {
  return new MediaDetector(options);
}

export default createMediaDetector;
