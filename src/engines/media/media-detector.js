
/*
 * Mehrdad Moshtaqi Website
 * Media Format Detector
 * Version: 1.4.0
 *
 * Identifies media formats and checks browser-native capabilities.
 *
 * Capability results:
 * true  = support confirmed by a browser capability API
 * false = support rejected by a browser capability API
 * null  = capability is unknown or cannot be checked
 *
 * Important:
 * A known format is not necessarily supported by the browser.
 * A browser capability hint is not a guarantee that a file will play.
 *
 * Notes on the answers:
 * - canPlayType() "probably" => true
 * - canPlayType() "maybe"    => null (unknown), unless the option
 *   treatMaybeAsSupported is true
 * - canPlayType() ""         => false
 * - HLS / DASH that the browser cannot play natively => null, because
 *   a script library (hls.js, dash.js) may still be able to play them.
 *
 * "rank" is only a quality preference. It says nothing about browser
 * support. Use pickBestSource() to choose among supported files.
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

  jpe: { kind: "image", mimeType: "image/jpeg", rank: 85 },
  jfif: { kind: "image", mimeType: "image/jpeg", rank: 85 },
  cur: { kind: "image", mimeType: "image/x-icon", rank: 30 },

  // Audio
  weba: { kind: "audio", mimeType: "audio/webm", rank: 95 },
  m4b: { kind: "audio", mimeType: "audio/mp4", rank: 85 },
  ogx: { kind: "audio", mimeType: "audio/ogg", rank: 80 },
  opus: {
    kind: "audio",
    mimeType: "audio/ogg; codecs=opus",
    rank: 100
  },
  oga: { kind: "audio", mimeType: "audio/ogg", rank: 85 },
  ogg: { kind: "audio", mimeType: "audio/ogg", rank: 85 },
  mp3: { kind: "audio", mimeType: "audio/mpeg", rank: 90 },
  mpga: { kind: "audio", mimeType: "audio/mpeg", rank: 90 },
  m4a: { kind: "audio", mimeType: "audio/mp4", rank: 95 },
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

  // Video
  // (3gp / 3g2 are most often video, so they are listed here.
  //  A supplied audio MIME type still turns them into audio.)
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
  "3gp": { kind: "video", mimeType: "video/3gpp", rank: 20 },
  "3g2": { kind: "video", mimeType: "video/3gpp2", rank: 20 },

  // Streaming containers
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

/*
 * Common non-standard spellings of MIME types, mapped to the
 * standard one. Servers often send these.
 */
const MIME_ALIASES = {
  "audio/mp3": "audio/mpeg",
  "audio/mpeg3": "audio/mpeg",
  "audio/x-mpeg": "audio/mpeg",
  "audio/x-mpeg-3": "audio/mpeg",
  "audio/x-wav": "audio/wav",
  "audio/wave": "audio/wav",
  "audio/vnd.wave": "audio/wav",
  "audio/x-pn-wav": "audio/wav",
  "audio/x-m4a": "audio/mp4",
  "audio/m4a": "audio/mp4",
  "audio/x-aac": "audio/aac",
  "audio/aacp": "audio/aac",
  "audio/x-flac": "audio/flac",
  "audio/x-aiff": "audio/aiff",
  "audio/aif": "audio/aiff",
  "audio/x-midi": "audio/midi",
  "audio/mid": "audio/midi",
  "audio/x-mid": "audio/midi",
  "audio/x-ogg": "audio/ogg",
  "application/ogg": "audio/ogg",
  "image/jpg": "image/jpeg",
  "image/pjpeg": "image/jpeg",
  "image/vnd.microsoft.icon": "image/x-icon",
  "image/ico": "image/x-icon",
  "image/tif": "image/tiff",
  "application/x-mpegurl": "application/vnd.apple.mpegurl",
  "audio/mpegurl": "application/vnd.apple.mpegurl",
  "audio/x-mpegurl": "application/vnd.apple.mpegurl",
  "image/x-png": "image/png",
  "image/x-ms-bmp": "image/bmp",
  "video/x-m4v": "video/mp4",
  "video/vnd.dlna.mpeg-tts": "video/mp2t"
};

// These say nothing about the real format, so the extension decides.
const GENERIC_MIME_TYPES = new Set([
  "application/octet-stream",
  "application/x-octet-stream",
  "binary/octet-stream",
  "application/mp4"
]);

// Extensions whose container may hold either audio or video.
const SHARED_EXTENSIONS = new Set(["mp4", "webm", "ogg", "3gp", "3g2"]);

/*
 * Containers that can hold audio OR video, for example a .webm file
 * can be audio-only. MIME types in the same family are treated as
 * matching each other.
 */
const MIME_FAMILIES = {
  "audio/mp4": "mp4",
  "video/mp4": "mp4",
  "audio/webm": "webm",
  "video/webm": "webm",
  "audio/ogg": "ogg",
  "video/ogg": "ogg",
  "audio/opus": "ogg",
  "audio/3gpp": "3gpp",
  "video/3gpp": "3gpp",
  "audio/3gpp2": "3gpp2",
  "video/3gpp2": "3gpp2",
  "image/png": "png",
  "image/apng": "png",
  "image/heic": "heif",
  "image/heif": "heif"
};

const BASELINE_IMAGE_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/apng",
  "image/gif",
  "image/svg+xml",
  "image/bmp",
  "image/x-icon"
]);

const HLS_MIME_TYPES = new Set([
  "application/vnd.apple.mpegurl",
  "application/x-mpegurl",
  "audio/mpegurl",
  "audio/x-mpegurl"
]);

const DASH_MIME_TYPES = new Set([
  "application/dash+xml"
]);

const KINDS = ["image", "audio", "video", "stream"];

function cleanMimeType(value) {
  return String(value || "").trim().toLowerCase();
}

function getMimeEssence(value) {
  return cleanMimeType(value)
    .split(";")[0]
    .trim();
}

/*
 * Returns the standard spelling of a MIME type and keeps any
 * parameters such as "; codecs=opus".
 */
function canonicalizeMimeType(value) {
  const clean = cleanMimeType(value);

  if (!clean) {
    return "";
  }

  const essence = getMimeEssence(clean);
  const canonical = MIME_ALIASES[essence] || essence;
  const semicolon = clean.indexOf(";");

  return semicolon >= 0
    ? `${canonical}${clean.slice(semicolon)}`
    : canonical;
}

function getMimeFamily(value) {
  const essence = getMimeEssence(canonicalizeMimeType(value));

  return MIME_FAMILIES[essence] || essence;
}

function getMimeKind(mimeType) {
  const essence = getMimeEssence(canonicalizeMimeType(mimeType));

  if (
    HLS_MIME_TYPES.has(essence) ||
    DASH_MIME_TYPES.has(essence)
  ) {
    return "stream";
  }

  const majorType = essence.split("/")[0];

  return ["image", "audio", "video"].includes(majorType)
    ? majorType
    : null;
}

function getExtension(value) {
  const input = String(value || "").trim();

  if (!input || /^(data|blob):/i.test(input)) {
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
  const kind = String(value || "")
    .trim()
    .toLowerCase();

  return KINDS.includes(kind) ? kind : null;
}

function normalizeCodecs(codecs) {
  if (Array.isArray(codecs)) {
    return codecs
      .map(item => String(item).trim())
      .filter(Boolean)
      .join(", ");
  }

  return String(codecs || "").trim();
}

function buildCodecMimeType(mimeType, codecs) {
  const mime = cleanMimeType(mimeType);
  const codecText = normalizeCodecs(codecs);

  if (!mime) {
    return "";
  }

  if (!codecText || /codecs\s*=/i.test(mime)) {
    return mime;
  }

  return `${mime}; codecs="${codecText}"`;
}

function isValidOverride(value) {
  return value === true ||
    value === false ||
    value === null;
}

function interpretCanPlayType(result, treatMaybeAsSupported) {
  if (result === "probably") {
    return true;
  }

  if (result === "maybe") {
    return treatMaybeAsSupported ? true : null;
  }

  return false;
}

export class MediaDetector {
  constructor(options = {}) {
    this.options = { ...options };

    this.treatMaybeAsSupported =
      options.treatMaybeAsSupported === true;

    this.audioElement = null;
    this.videoElement = null;

    this.imageSupportOverrides = new Map();
    this.imageProbeCache = new Map();
    this.imageProbeSources = new Map();
    this.canPlayCache = new Map();

    // Only an omitted option means "no overrides".
    // null, false, arrays and other values are rejected.
    const overrides = options.imageSupport === undefined
      ? {}
      : options.imageSupport;

    if (
      overrides === null ||
      typeof overrides !== "object" ||
      Array.isArray(overrides)
    ) {
      throw new TypeError(
        "imageSupport must be an object."
      );
    }

    for (const [mime, supported] of Object.entries(overrides)) {
      this.setImageSupport(mime, supported);
    }

    // Optional tiny test images, used to check image formats by
    // really loading them: { "image/avif": "/test/tiny.avif" }
    const probeSources = options.imageProbeSources === undefined
      ? {}
      : options.imageProbeSources;

    if (
      probeSources === null ||
      typeof probeSources !== "object" ||
      Array.isArray(probeSources)
    ) {
      throw new TypeError(
        "imageProbeSources must be an object."
      );
    }

    for (const [mime, src] of Object.entries(probeSources)) {
      this.setImageProbeSource(mime, src);
    }
  }

  getFormat(source) {
    const value = typeof source === "string"
      ? { src: source }
      : (source || {});

    const extension = String(
      value.extension ||
      getExtension(value.src || value.url)
    ).trim().toLowerCase().replace(/^\./, "");

    const definition =
      FORMAT_DEFINITIONS[extension] || null;

    // "type" may be a kind ("audio") or a MIME type ("audio/mpeg"),
    // like the type attribute of an HTML <source> element.
    const rawType = String(value.type || "").trim();
    const typeIsMime = rawType.includes("/");

    const declaredMime = cleanMimeType(
      value.mimeType ||
      value.mime ||
      (typeIsMime ? rawType : "")
    );

    const suppliedMime = GENERIC_MIME_TYPES.has(getMimeEssence(declaredMime))
      ? ""
      : declaredMime;

    const explicitKind = normalizeKind(
      value.kind ||
      value.mediaType ||
      (typeIsMime ? "" : rawType)
    );

    let mimeType =
      suppliedMime ||
      definition?.mimeType ||
      null;

    // "music.webm" or "music.mp4" declared as audio is valid audio.
    if (
      !suppliedMime &&
      mimeType &&
      SHARED_EXTENSIONS.has(extension) &&
      (explicitKind === "audio" || explicitKind === "video")
    ) {
      mimeType = `${explicitKind}/${mimeType.split("/")[1]}`;
    }

    const canonicalMimeType = mimeType
      ? canonicalizeMimeType(mimeType)
      : null;

    const mimeKind = mimeType
      ? getMimeKind(mimeType)
      : null;

    // An HLS / DASH address may be declared as "audio" or "video".
    const isAvStream =
      mimeKind === "stream" &&
      (explicitKind === "audio" || explicitKind === "video");

    const kind =
      (isAvStream ? "stream" : explicitKind) ||
      mimeKind ||
      definition?.kind ||
      null;

    const mimeMatchesExtension =
      !definition ||
      !suppliedMime ||
      getMimeFamily(suppliedMime) ===
        getMimeFamily(definition.mimeType);

    const kindMatchesMime =
      !explicitKind ||
      !mimeKind ||
      isAvStream ||
      explicitKind === mimeKind;

    return {
      extension,
      mimeType,
      canonicalMimeType,
      kind,
      rank: definition?.rank ?? 0,
      known: Boolean(definition) || mimeKind !== null,
      codecs: normalizeCodecs(value.codecs) || null,
      mimeMatchesExtension,
      kindMatchesMime,
      extensionKind: definition ? definition.kind : null
    };
  }

  detect(source) {
    const format = this.getFormat(source);

    const mismatch =
      !format.mimeMatchesExtension ||
      !format.kindMatchesMime;

    const supported = mismatch ? false : this.#supportFor(format);

    // "maybe" from the browser: still unknown, but better than no answer.
    const likely =
      supported === null &&
      (format.kind === "audio" || format.kind === "video") &&
      this.#queryCanPlayType(
        format.kind,
        format.canonicalMimeType,
        format.codecs
      ) === "maybe";

    return {
      ...format,
      supported,
      likely,
      valid: !mismatch
    };
  }

  /*
   * Same as detect(), but when the quick answer is "unknown" it
   * asks the slower browser APIs (ImageDecoder, test-image loading,
   * MediaCapabilities for audio).
   */
  async detectAsync(source) {
    const result = this.detect(source);

    if (
      !result.valid ||
      result.supported !== null ||
      !result.mimeType
    ) {
      return result;
    }

    if (result.kind === "image") {
      result.supported = await this.probeImageSupport(
        result.mimeType
      );
    } else if (result.kind === "audio") {
      result.supported = await this.probeAudioCapabilities(
        result.canonicalMimeType,
        result.codecs
      );
    }

    return result;
  }

  /*
   * Picks the best file from a list of candidates, looking only at
   * files the browser can play, then at their rank.
   *
   * Returns { source, result } or null.
   * By default, files with unknown support are skipped. Pass
   * { allowUnknown: true } to use them as a fallback.
   *
   * Tip for images: modern formats (avif, webp, jxl) stay "unknown"
   * until you call getImageCapabilities() or setImageSupport().
   */
  pickBestSource(candidates, { allowUnknown = false } = {}) {
    const list = Array.from(candidates || []).map(source => ({
      source,
      result: this.detect(source)
    }));

    const usable = list.filter(({ result }) =>
      result.valid &&
      (
        result.supported === true ||
        result.likely ||
        (allowUnknown && result.supported === null)
      )
    );

    usable.sort((a, b) => {
      const level = ({ result }) =>
        result.supported === true ? 2 : result.likely ? 1 : 0;

      const confirmed = level(b) - level(a);

      return confirmed || b.result.rank - a.result.rank;
    });

    return usable[0] || null;
  }

  getKnownFormats(kind = null) {
    const normalizedKind = normalizeKind(kind);

    return Object.entries(FORMAT_DEFINITIONS)
      .filter(([, item]) =>
        !normalizedKind ||
        item.kind === normalizedKind
      )
      .map(([extension, item]) => ({
        extension,
        ...item
      }));
  }

  /*
   * Deprecated: this returns the format catalogue, not a list of
   * formats confirmed to work in the current browser.
   * Use getConfirmedFormats() for that.
   */
  getSupportedFormats(kind = null) {
    return this.getKnownFormats(kind);
  }

  /*
   * Formats whose support was confirmed (true) in this browser.
   */
  async getConfirmedFormats(kind = null) {
    const formats = this.getKnownFormats(kind);

    const results = await Promise.all(
      formats.map(async item => ({
        item,
        result: await this.detectAsync({
          extension: item.extension
        })
      }))
    );

    return results
      .filter(({ result }) => result.supported === true)
      .map(({ item }) => item);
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
    const format = this.getFormat(source);

    if (
      !format.mimeMatchesExtension ||
      !format.kindMatchesMime
    ) {
      return false;
    }

    return this.#supportFor(format);
  }

  #supportFor(format) {
    if (
      !format.mimeMatchesExtension ||
      !format.kindMatchesMime
    ) {
      return false;
    }

    const kind = format.kind;

    if (!kind) {
      return null;
    }

    if (kind === "image") {
      return this.canDisplayImage(format.mimeType);
    }

    if (kind === "audio" || kind === "video") {
      return this.#canPlayNativeMedia(
        kind,
        format.canonicalMimeType,
        format.codecs
      );
    }

    if (kind === "stream") {
      const native = this.#queryNativeStream(
        format.canonicalMimeType,
        format.codecs
      );

      // The browser cannot play it natively, but a script library
      // may still be able to. That is "unknown", not "rejected".
      return native === false ? null : native;
    }

    return null;
  }

  // Returns "probably", "maybe", "" or null (cannot be checked).
  #queryCanPlayType(kind, mimeType, codecs) {
    const element = this.getMediaElement(kind);

    if (
      !element ||
      typeof element.canPlayType !== "function" ||
      !mimeType
    ) {
      return null;
    }

    const fullType = buildCodecMimeType(mimeType, codecs);

    if (!fullType) {
      return null;
    }

    const key = `${kind}|${fullType}`;

    if (this.canPlayCache.has(key)) {
      return this.canPlayCache.get(key);
    }

    try {
      const result = element.canPlayType(fullType);

      this.canPlayCache.set(key, result);

      return result;
    } catch {
      return null;
    }
  }

  #canPlayNativeMedia(kind, mimeType, codecs) {
    const result = this.#queryCanPlayType(
      kind,
      mimeType,
      codecs
    );

    if (result === null) {
      return null;
    }

    return interpretCanPlayType(
      result,
      this.treatMaybeAsSupported
    );
  }

  // Native-only answer: true, false, or null if it cannot be checked.
  #queryNativeStream(mimeType, codecs) {
    const essence = getMimeEssence(mimeType);

    if (
      !HLS_MIME_TYPES.has(essence) &&
      !DASH_MIME_TYPES.has(essence)
    ) {
      return false;
    }

    const result = this.#queryCanPlayType(
      "video",
      mimeType,
      codecs
    );

    if (result === null) {
      return null;
    }

    return interpretCanPlayType(
      result,
      this.treatMaybeAsSupported
    );
  }

  canDisplayImage(mimeType) {
    const essence = getMimeEssence(
      canonicalizeMimeType(mimeType)
    );

    if (!essence) {
      return null;
    }

    if (this.imageSupportOverrides.has(essence)) {
      return this.imageSupportOverrides.get(essence);
    }

    if (BASELINE_IMAGE_MIME_TYPES.has(essence)) {
      return true;
    }

    // Results of earlier probes are remembered here.
    if (this.imageProbeCache.has(essence)) {
      return this.imageProbeCache.get(essence);
    }

    /*
     * Do not use CSS.supports() as proof of image decoding.
     * Modern image formats remain unknown until they are probed
     * (probeImageSupport) or set by hand (setImageSupport).
     */
    return null;
  }

  /*
   * Checks an image format with real browser tools:
   * 1. ImageDecoder.isTypeSupported (if the browser has it)
   * 2. loading a tiny test image, if one was registered with
   *    setImageProbeSource()
   * Definite answers (true / false) are remembered.
   */
  async probeImageSupport(mimeType) {
    const essence = getMimeEssence(
      canonicalizeMimeType(mimeType)
    );

    if (!essence.startsWith("image/")) {
      throw new TypeError(
        "A valid image MIME type is required."
      );
    }

    const known = this.canDisplayImage(essence);

    // A test image registered later may overturn a cached "false".
    if (known !== null) {
      return known;
    }

    let result = null;

    if (
      typeof ImageDecoder !== "undefined" &&
      typeof ImageDecoder.isTypeSupported === "function"
    ) {
      try {
        const supported =
          await ImageDecoder.isTypeSupported(essence);

        if (typeof supported === "boolean") {
          result = supported;
        }
      } catch {
        result = null;
      }
    }

    // ImageDecoder and <img> can differ, so a "no" is double-checked.
    if (result !== true && this.imageProbeSources.has(essence)) {
      result = await this.#probeImageByLoading(
        this.imageProbeSources.get(essence)
      );
    }

    if (result !== null) {
      this.imageProbeCache.set(essence, result);
    }

    return result;
  }

  // Backward-compatible name.
  async probeImageDecoderSupport(mimeType) {
    return this.probeImageSupport(mimeType);
  }

  #probeImageByLoading(src, timeoutMs = 3000) {
    if (typeof Image === "undefined") {
      return Promise.resolve(null);
    }

    return new Promise(resolve => {
      const image = new Image();
      let finished = false;

      const finish = value => {
        if (finished) {
          return;
        }

        finished = true;
        clearTimeout(timer);
        image.onload = null;
        image.onerror = null;
        resolve(value);
      };

      const timer = setTimeout(() => finish(null), timeoutMs);

      image.onload = () => finish(image.naturalWidth > 0);
      image.onerror = () => finish(false);
      image.src = src;
    });
  }

  /*
   * Audio check through the MediaCapabilities API.
   * Returns true / false, or null if the browser cannot say.
   */
  async probeAudioCapabilities(mimeType, codecs = null) {
    const capabilities =
      typeof navigator !== "undefined"
        ? navigator.mediaCapabilities
        : null;

    if (
      !capabilities ||
      typeof capabilities.decodingInfo !== "function"
    ) {
      return null;
    }

    const contentType = buildCodecMimeType(
      canonicalizeMimeType(mimeType),
      codecs
    );

    if (!contentType.startsWith("audio/")) {
      return null;
    }

    try {
      const info = await capabilities.decodingInfo({
        type: "file",
        audio: { contentType }
      });

      if (typeof info?.supported !== "boolean") {
        return null;
      }

      // Without codecs, a "no" is not reliable.
      if (!info.supported && !/codecs\s*=/i.test(contentType)) {
        return null;
      }

      return info.supported;
    } catch {
      return null;
    }
  }

  setImageSupport(mimeType, supported) {
    const essence = getMimeEssence(
      canonicalizeMimeType(mimeType)
    );

    if (!essence.startsWith("image/")) {
      throw new TypeError(
        `Invalid image MIME type: ${mimeType}`
      );
    }

    if (!isValidOverride(supported)) {
      throw new TypeError(
        `Image support override for "${mimeType}" must be true, false or null.`
      );
    }

    if (supported === null) {
      this.imageSupportOverrides.delete(essence);
      this.imageProbeCache.delete(essence);
    } else {
      this.imageSupportOverrides.set(
        essence,
        supported
      );
    }

    return this;
  }

  /*
   * Registers the URL (or data URI) of a tiny, valid test image of
   * the given type. Used when ImageDecoder is not available.
   */
  setImageProbeSource(mimeType, src) {
    const essence = getMimeEssence(
      canonicalizeMimeType(mimeType)
    );

    if (!essence.startsWith("image/")) {
      throw new TypeError(
        `Invalid image MIME type: ${mimeType}`
      );
    }

    if (typeof src !== "string" || !src.trim()) {
      throw new TypeError(
        "A test image URL is required."
      );
    }

    this.imageProbeSources.set(essence, src.trim());
    this.imageProbeCache.delete(essence);

    return this;
  }

  async getImageCapabilities() {
    const mimeTypes = [
      ...new Set(
        this.getKnownFormats("image").map(format =>
          getMimeEssence(format.mimeType)
        )
      )
    ];

    return Promise.all(
      mimeTypes.map(async mimeType => ({
        mimeType,
        supported: await this.probeImageSupport(mimeType)
      }))
    );
  }

  getCapabilities() {
    const formats = this.getKnownFormats();

    return {
      knownFormats: formats,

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
        typeof document !== "undefined",

      imageDecoderAvailable:
        typeof ImageDecoder !== "undefined" &&
        typeof ImageDecoder.isTypeSupported === "function",

      webAudioAvailable:
        typeof AudioContext !== "undefined" ||
        typeof webkitAudioContext !== "undefined",

      mediaCapabilitiesAvailable:
        typeof navigator !== "undefined" &&
        Boolean(navigator.mediaCapabilities) &&
        typeof navigator.mediaCapabilities.decodingInfo ===
          "function",

      mediaSourceAvailable:
        typeof MediaSource !== "undefined" ||
        typeof ManagedMediaSource !== "undefined",

      // Native playback only. A script library may do better.
      nativeHls: this.#queryNativeStream(
        "application/vnd.apple.mpegurl"
      ),

      nativeDash: this.#queryNativeStream(
        "application/dash+xml"
      )
    };
  }

  destroy() {
    this.audioElement = null;
    this.videoElement = null;
    this.imageSupportOverrides.clear();
    this.imageProbeCache.clear();
    this.imageProbeSources.clear();
    this.canPlayCache.clear();
  }
}

export function createMediaDetector(options = {}) {
  return new MediaDetector(options);
}

export default createMediaDetector;
