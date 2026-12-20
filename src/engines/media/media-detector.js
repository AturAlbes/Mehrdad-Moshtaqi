
/*
 * Mehrdad Moshtaqi Website
 * Media Format Detector
 * Version: 1.0.0
 *
 * Detects media kind, file extension, MIME type and browser capability.
 * It does not download media files.
 */

const FORMAT_DEFINITIONS = {
  // Images
  avif: { kind: "image", mimeType: "image/avif", rank: 100 },
  webp: { kind: "image", mimeType: "image/webp", rank: 90 },
  jxl: { kind: "image", mimeType: "image/jxl", rank: 85 },
  jpg: { kind: "image", mimeType: "image/jpeg", rank: 80 },
  jpeg: { kind: "image", mimeType: "image/jpeg", rank: 80 },
  png: { kind: "image", mimeType: "image/png", rank: 75 },
  apng: { kind: "image", mimeType: "image/apng", rank: 74 },
  gif: { kind: "image", mimeType: "image/gif", rank: 60 },
  svg: { kind: "image", mimeType: "image/svg+xml", rank: 70 },
  bmp: { kind: "image", mimeType: "image/bmp", rank: 40 },
  ico: { kind: "image", mimeType: "image/x-icon", rank: 40 },
  tif: { kind: "image", mimeType: "image/tiff", rank: 30 },
  tiff: { kind: "image", mimeType: "image/tiff", rank: 30 },
  heic: { kind: "image", mimeType: "image/heic", rank: 35 },
  heif: { kind: "image", mimeType: "image/heif", rank: 35 },

  // Audio
  opus: { kind: "audio", mimeType: 'audio/ogg; codecs="opus"', rank: 100 },
  oga: { kind: "audio", mimeType: "audio/ogg", rank: 80 },
  ogg: { kind: "audio", mimeType: "audio/ogg", rank: 80 },
  mp3: { kind: "audio", mimeType: "audio/mpeg", rank: 85 },
  mpga: { kind: "audio", mimeType: "audio/mpeg", rank: 85 },
  m4a: { kind: "audio", mimeType: "audio/mp4", rank: 90 },
  mp4a: { kind: "audio", mimeType: "audio/mp4", rank: 90 },
  aac: { kind: "audio", mimeType: "audio/aac", rank: 75 },
  wav: { kind: "audio", mimeType: "audio/wav", rank: 65 },
  wave: { kind: "audio", mimeType: "audio/wav", rank: 65 },
  flac: { kind: "audio", mimeType: "audio/flac", rank: 70 },
  aif: { kind: "audio", mimeType: "audio/aiff", rank: 45 },
  aiff: { kind: "audio", mimeType: "audio/aiff", rank: 45 },
  mid: { kind: "audio", mimeType: "audio/midi", rank: 35 },
  midi: { kind: "audio", mimeType: "audio/midi", rank: 35 },
  amr: { kind: "audio", mimeType: "audio/amr", rank: 25 },
  caf: { kind: "audio", mimeType: "audio/x-caf", rank: 30 },
  "3gp": { kind: "audio", mimeType: "audio/3gpp", rank: 20 },

  // Video and streaming containers
  mp4: { kind: "video", mimeType: "video/mp4", rank: 90 },
  m4v: { kind: "video", mimeType: "video/mp4", rank: 85 },
  webm: { kind: "video", mimeType: "video/webm", rank: 100 },
  ogv: { kind: "video", mimeType: "video/ogg", rank: 65 },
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

function cleanMimeType(value) {
  return String(value || "")
    .split(";")[0]
    .trim()
    .toLowerCase();
}

function getExtension(value) {
  const input = String(value || "").trim();
  if (!input) return "";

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

export class MediaDetector {
  constructor(options = {}) {
    this.options = { ...options };

    this.audioElement = null;
    this.videoElement = null;
  }

  getFormat(source) {
    const value = typeof source === "string"
      ? { src: source }
      : (source || {});

    const extension = String(
      value.extension ||
      getExtension(value.src || value.url)
    ).toLowerCase();

    const mimeType = cleanMimeType(
      value.mimeType || value.mime || ""
    );

    const definition =
      FORMAT_DEFINITIONS[extension] || null;

    let kind =
      value.kind ||
      value.mediaType ||
      value.type ||
      definition?.kind ||
      null;

    if (mimeType) {
      const prefix = mimeType.split("/")[0];
      kind = MIME_TO_KIND[prefix] || kind;
    }

    return {
      extension,
      mimeType: mimeType || definition?.mimeType || null,
      kind: kind || null,
      rank: definition?.rank ?? 0,
      known: Boolean(definition || mimeType)
    };
  }

  detect(source) {
    const format = this.getFormat(source);

    const value = typeof source === "string"
      ? { src: source }
      : (source || {});

    const supported = this.canPlaySource({
      ...value,
      type: format.kind,
      mimeType: value.mimeType || format.mimeType
    });

    return {
      ...format,
      supported
    };
  }

  getSupportedFormats(kind) {
    return Object.entries(FORMAT_DEFINITIONS)
      .filter(([, item]) =>
        !kind || item.kind === kind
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
      this.audioElement ||= document.createElement("audio");
      return this.audioElement;
    }

    if (kind === "video") {
      this.videoElement ||= document.createElement("video");
      return this.videoElement;
    }

    return null;
  }

  canPlaySource(source) {
    const format = this.getFormat(source);

    const kind =
      source?.type ||
      source?.kind ||
      format.kind;

    if (!kind) return null;

    if (kind === "image") {
      return this.canDisplayImage(format.mimeType);
    }

    if (kind === "audio" || kind === "video") {
      const element = this.getMediaElement(kind);

      if (
        !element ||
        typeof element.canPlayType !== "function"
      ) {
        return null;
      }

      const mimeType =
        source?.mimeType ||
        format.mimeType;

      if (!mimeType) return null;

      const codecs = source?.codecs;

      const fullType =
        codecs && !String(mimeType).includes("codecs=")
          ? `${mimeType}; codecs="${codecs}"`
          : mimeType;

      const result = element.canPlayType(fullType);

      return result === "probably" ||
        result === "maybe";
    }

    if (kind === "stream") {
      const element = this.getMediaElement("video");

      if (
        !element ||
        typeof element.canPlayType !== "function"
      ) {
        return null;
      }

      return element.canPlayType(
        source?.mimeType || format.mimeType || ""
      ) !== "";
    }

    return null;
  }

  canDisplayImage(mimeType) {
    if (!mimeType) return null;

    const type = cleanMimeType(mimeType);

    const baselineFormats = [
      "image/jpeg",
      "image/png",
      "image/gif",
      "image/svg+xml",
      "image/bmp",
      "image/x-icon"
    ];

    if (baselineFormats.includes(type)) {
      return true;
    }

    if (
      typeof CSS !== "undefined" &&
      typeof CSS.supports === "function"
    ) {
      return CSS.supports(
        "background-image",
        `url("data:${type},")`
      );
    }

    return null;
  }

  getCapabilities() {
    const formats = this.getSupportedFormats();

    return {
      image: formats.filter(
        item => item.kind === "image"
      ),
      audio: formats.filter(
        item => item.kind === "audio"
      ),
      video: formats.filter(
        item => item.kind === "video"
      ),
      streaming: formats.filter(
        item => item.kind === "stream"
      ),
      browserChecksAvailable:
        typeof document !== "undefined"
    };
  }

  destroy() {
    this.audioElement = null;
    this.videoElement = null;
  }
}

export function createMediaDetector(options = {}) {
  return new MediaDetector(options);
}

export default createMediaDetector;
