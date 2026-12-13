


/*
  Mehrdad Moshtaqi Website
  Universal Visual Media Engine

  Responsibilities:
  - Seasonal visual media selection
  - Astronomical season configuration integration
  - Day / Night visual selection
  - Image and video format detection
  - Automatic media version selection
  - Hero image / video management
  - Home continuation image / video management
  - Universal visual slots
  - Safe asynchronous updates
  - Stale request protection

  Audio:
  - No audio playback in this file.
  - No audio preloading in this file.
  - No audio volume management in this file.
  - MMehrdadAudio remains the sole audio engine.
*/

(() => {
  "use strict";

  // ==========================================
  // 1. CONFIGURATION
  // ==========================================

  const CONFIG_PATH = "content/seasons/";

  const SEASONS = [
    "winter",
    "spring",
    "summer",
    "autumn"
  ];

  const THEMES = [
    "day",
    "night"
  ];

  let currentConfig = null;
  let currentSeason = null;
  let currentTheme = null;
  let currentScene = "home";

  // Prevent outdated environment requests
  // from replacing newer media.
  let loadingRequest = 0;
  let visualRequest = 0;

  const existenceCache = new Map();
  const imageSupportCache = new Map();

  const heroVideo = document.querySelector(".hero-video");
  const gallery = document.querySelector(".gallery-section");

  let heroPicture = null;
  let heroImage = null;

  // ==========================================
  // 2. GENERAL HELPERS
  // ==========================================

  function log(...args) {
    console.info("[Media]", ...args);
  }

  function warn(...args) {
    console.warn("[Media]", ...args);
  }

  function isValidSeason(season) {
    return SEASONS.includes(season);
  }

  function isValidTheme(theme) {
    return THEMES.includes(theme);
  }

  function normalizeVersion(version) {
    if (
      version === undefined ||
      version === null ||
      version === ""
    ) {
      return null;
    }

    return String(version).padStart(2, "0");
  }

  function getVersionPath(pattern, version) {
    if (!pattern || !version) {
      return null;
    }

    return pattern.replace(
      /\{version\}/g,
      normalizeVersion(version)
    );
  }

  function getFileExtension(path) {
    if (!path) return "";

    const cleanPath = String(path).split("?")[0];

    const match = cleanPath.match(
      /\.([a-zA-Z0-9]+)$/
    );

    return match
      ? match[1].toLowerCase()
      : "";
  }

  function isImageFormat(format) {
    return [
      "avif",
      "webp",
      "jpg",
      "jpeg",
      "png",
      "gif",
      "svg",
      "bmp",
      "ico"
    ].includes(String(format).toLowerCase());
  }

  function isVideoFormat(format) {
    return [
      "mp4",
      "webm",
      "ogv",
      "ogg",
      "mov",
      "m4v"
    ].includes(String(format).toLowerCase());
  }

  function getMediaType(format) {
    if (isImageFormat(format)) {
      return "image";
    }

    if (isVideoFormat(format)) {
      return "video";
    }

    return "unknown";
  }

  function isCurrentVisualRequest(requestId) {
    return requestId === visualRequest;
  }

  function isCurrentEnvironmentRequest(requestId) {
    return requestId === loadingRequest;
  }

  function createCssUrl(path) {
    return `url(${JSON.stringify(path)})`;
  }

  // ==========================================
  // 3. IMAGE FORMAT TEST DATA
  // ==========================================

  const IMAGE_TEST_DATA = {
    avif:
      "data:image/avif;base64,AAAAHGZ0eXBhdmlmAAAAAGF2aWZtaWYxbWlhZgAAAOptZXRhAAAAAAAAACFoZGxyAAAAAAAAAABwaWN0AAAAAAAAAAAAAAAAAAAAAA5waXRtAAAAAAABAAAAImlsbG9jAAAAAREAAAQABAAAAAAEOAAEAAAAAAAAAEgAAACNpaW5mAAAAAAABAAAAFWluZmUCAAAAAAEAAGF2MDEAAAAAamlwcnAAAABLaXBjbwAAABNjb2xybmNseAABAA0ABoAAAAAMYXYxQ4EgAgAAAAAUaXNwZQAAAAAAAAABAAAAAQAAABBwaXhpAAAAAAMICAgAAAAXaXBtYQAAAAAAAAABAAEEAYIDBAAAABptZGF0EgAKBzgABhAQ0GkyBRAAAAtA",

    webp:
      "data:image/webp;base64,UklGRj4AAABXRUJQVlA4TDIAAAAvD8ADEAoFbRs5YJ/k87vxE0DUnqLkpuv9nwC2jsvM5URySxFwzycsyb30B/TYAhVbAQ==",

    gif:
      "data:image/gif;base64,R0lGODdhAQABAIABAICAgP///ywAAAAAAQABAAACAkQBADs=",

    jpeg:
      "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA",

    jpg:
      "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA",

    png:
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",

    svg:
      "data:image/svg+xml," +
      encodeURIComponent(
        '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"><rect width="1" height="1" fill="#000"/></svg>'
      )
  };

  // ==========================================
  // 4. IMAGE FORMAT SUPPORT
  // ==========================================

  function testImageFormat(format) {
    format = String(format).toLowerCase();

    if (imageSupportCache.has(format)) {
      return imageSupportCache.get(format);
    }

    const testData = IMAGE_TEST_DATA[format];

    if (!testData) {
      return Promise.resolve(
        isImageFormat(format)
      );
    }

    const result = new Promise(resolve => {
      const img = new Image();

      img.onload = () => {
        resolve(
          img.naturalWidth > 0 &&
          img.naturalHeight > 0
        );
      };

      img.onerror = () => {
        resolve(false);
      };

      img.src = testData;
    });

    imageSupportCache.set(format, result);

    return result;
  }

  // ==========================================
  // 5. BROWSER VIDEO SUPPORT
  // ==========================================

  function getVideoMimeType(format) {
    const mimeTypes = {
      mp4: "video/mp4",
      webm: 'video/webm; codecs="vp9,opus"',
      ogv: "video/ogg",
      ogg: "video/ogg",
      mov: "video/quicktime",
      m4v: "video/x-m4v"
    };

    return mimeTypes[format] || "";
  }

  async function getBrowserMediaSupport(source, type) {
    if (!source) return false;

    const format = String(
      source.format ||
      getFileExtension(source.filePattern)
    ).toLowerCase();

    if (type === "image") {
      return testImageFormat(format);
    }

    if (type === "video") {
      const video = document.createElement("video");

      const mimeType =
        source.mimeType ||
        getVideoMimeType(format);

      if (!mimeType) {
        return isVideoFormat(format);
      }

      return video.canPlayType(mimeType) !== "";
    }

    return false;
  }

  // ==========================================
  // 6. CHECK FILE AVAILABILITY
  // ==========================================

  async function fileExists(path) {
    if (!path) return false;

    if (existenceCache.has(path)) {
      return existenceCache.get(path);
    }

    let exists = false;

    try {
      let response = await fetch(path, {
        method: "HEAD",
        cache: "no-cache"
      });

      // Some static hosts do not support HEAD.
      // Try a small GET request in that case.

      if (
        response.status === 405 ||
        response.status === 501
      ) {
        response = await fetch(path, {
          method: "GET",
          headers: {
            Range: "bytes=0-0"
          },
          cache: "no-cache"
        });
      }

      exists = response.ok;

    } catch (error) {
      warn(
        "Could not check media file:",
        path,
        error
      );
    }

    existenceCache.set(path, exists);

    return exists;
  }

  // ==========================================
  // 7. SELECT BEST AVAILABLE MEDIA SOURCE
  // ==========================================

  async function selectMediaSource(setting, type) {
    if (
      !setting ||
      !Array.isArray(setting.sources)
    ) {
      return null;
    }

    const version = normalizeVersion(
      setting.activeVersion
    );

    if (!version) return null;

    for (const source of setting.sources) {
      if (
        !source ||
        !source.filePattern
      ) {
        continue;
      }

      const path = getVersionPath(
        source.filePattern,
        version
      );

      if (!path) continue;

      const format = String(
        source.format ||
        getFileExtension(path)
      ).toLowerCase();

      if (getMediaType(format) !== type) {
        continue;
      }

      const supported = await getBrowserMediaSupport(
        source,
        type
      );

      if (!supported) continue;

      const exists = await fileExists(path);

      if (!exists) continue;

      return {
        path,
        type,
        format,
        mimeType:
          source.mimeType ||
          (
            type === "video"
              ? getVideoMimeType(format)
              : ""
          )
      };
    }

    return null;
  }

  // ==========================================
  // 8. SELECT ALL AVAILABLE IMAGE SOURCES
  // ==========================================

  async function selectAvailableImageSources(setting) {
    if (
      !setting ||
      !Array.isArray(setting.sources)
    ) {
      return [];
    }

    const version = normalizeVersion(
      setting.activeVersion
    );

    if (!version) return [];

    const results = [];

    for (const source of setting.sources) {
      if (
        !source ||
        !source.filePattern
      ) {
        continue;
      }

      const format = String(
        source.format ||
        getFileExtension(source.filePattern)
      ).toLowerCase();

      if (getMediaType(format) !== "image") {
        continue;
      }

      const path = getVersionPath(
        source.filePattern,
        version
      );

      if (!path) continue;

      const supported = await getBrowserMediaSupport(
        source,
        "image"
      );

      if (!supported) continue;

      const exists = await fileExists(path);

      if (!exists) continue;

      results.push({
        path,
        type: "image",
        format,
        mimeType:
          "image/" +
          (
            format === "jpg"
              ? "jpeg"
              : format
          )
      });
    }

    return results;
  }

  // ==========================================
  // 9. LOAD SEASON CONFIGURATION
  // ==========================================

  async function loadSeasonConfig(season) {
    if (!isValidSeason(season)) {
      throw new Error(
        "Invalid season: " + season
      );
    }

    const response = await fetch(
      CONFIG_PATH + season + ".json",
      {
        cache: "no-cache"
      }
    );

    if (!response.ok) {
      throw new Error(
        "Could not load configuration for " +
        season
      );
    }

    const config = await response.json();

    if (
      config.season !== season ||
      (
        !config.home &&
        !Array.isArray(config.visuals)
      )
    ) {
      throw new Error(
        "Invalid season configuration: " +
        season
      );
    }

    return config;
  }

  // ==========================================
  // 10. VISUAL MEDIA REGISTRY
  // ==========================================

  function getVisualRegistry(config) {
    if (!config) return [];

    const registry = [];

    if (Array.isArray(config.visuals)) {
      registry.push(...config.visuals);
    }

    if (
      config.home &&
      Array.isArray(config.home.visuals)
    ) {
      for (const item of config.home.visuals) {
        if (!item) continue;

        const alreadyExists = registry.some(
          existing =>
            existing &&
            existing.id === item.id
        );

        if (!alreadyExists) {
          registry.push(item);
        }
      }
    }

    return registry;
  }

  function getVisualBySlot(config, slot) {
    return getVisualRegistry(config).find(
      item =>
        item &&
        item.slot === slot
    ) || null;
  }

  // ==========================================
  // 11. HERO IMAGE CREATION
  // ==========================================

  function createHeroImage() {
    if (heroPicture && heroImage) {
      return heroPicture;
    }

    if (
      !heroVideo ||
      !heroVideo.parentElement
    ) {
      warn(
        "Hero video element was not found."
      );

      return null;
    }

    heroPicture = document.createElement("picture");

    heroPicture.className = "hero-picture";

    Object.assign(
      heroPicture.style,
      {
        width: "100%",
        height: "100%",
        position: "absolute",
        inset: "0",
        display: "none"
      }
    );

    heroImage = document.createElement("img");

    heroImage.className = "hero-image";

    heroImage.alt = "";

    heroImage.setAttribute(
      "aria-hidden",
      "true"
    );

    Object.assign(
      heroImage.style,
      {
        width: "100%",
        height: "100%",
        objectFit: "cover"
      }
    );

    heroPicture.appendChild(heroImage);

    heroVideo.parentElement.insertBefore(
      heroPicture,
      heroVideo
    );

    return heroPicture;
  }

  // ==========================================
  // 12. APPLY HERO IMAGE
  // ==========================================

  function applyHeroImage(imageSources) {
    const picture = createHeroImage();

    if (!picture || !heroImage) {
      return false;
    }

    if (!imageSources.length) {
      return false;
    }

    picture.querySelectorAll("source").forEach(
      source => source.remove()
    );

    const fallback =
      imageSources.find(source =>
        ["jpg", "jpeg", "png"].includes(
          source.format
        )
      ) ||
      imageSources[imageSources.length - 1];

    if (!fallback) return false;

    const preferredSources = imageSources.filter(
      source => source.path !== fallback.path
    );

    for (const media of preferredSources) {
      const source = document.createElement("source");

      source.type = media.mimeType;
      source.srcset = media.path;

      picture.insertBefore(
        source,
        heroImage
      );
    }

    heroImage.src = fallback.path;

    picture.style.display = "block";

    if (heroVideo) {
      heroVideo.pause();
      heroVideo.style.display = "none";
    }

    log(
      "Hero image selected:",
      fallback.path
    );

    return true;
  }

  // ==========================================
  // 13. APPLY HERO VIDEO
  // ==========================================

  function applyHeroVideo(selected) {
    if (!heroVideo || !selected) {
      return false;
    }

    const source = heroVideo.querySelector("source");

    if (!source) {
      warn(
        "Hero video source element was not found."
      );

      return false;
    }

    if (heroPicture) {
      heroPicture.style.display = "none";
    }

    heroVideo.style.display = "";

    if (
      source.getAttribute("src") !== selected.path
    ) {
      source.setAttribute(
        "src",
        selected.path
      );

      if (selected.mimeType) {
        source.setAttribute(
          "type",
          selected.mimeType
        );
      }

      heroVideo.load();
    }

    const playRequest = heroVideo.play();

    if (
      playRequest &&
      typeof playRequest.catch === "function"
    ) {
      playRequest.catch(() => {
        log(
          "Hero video playback requires browser permission."
        );
      });
    }

    log(
      "Hero video selected:",
      selected.path
    );

    return true;
  }

  // ==========================================
  // 14. SELECT PREFERRED VISUAL
  // ==========================================

  function selectPreferredVisual(
    setting,
    imageSources,
    videoSource
  ) {
    if (!setting || !Array.isArray(setting.sources)) {
      return null;
    }

    for (const source of setting.sources) {
      if (!source) continue;

      const format = String(
        source.format ||
        getFileExtension(source.filePattern)
      ).toLowerCase();

      const type = getMediaType(format);

      if (type === "image" && imageSources.length) {
        const matchingImage = imageSources.find(
          image => image.format === format
        );

        if (matchingImage) {
          return matchingImage;
        }

        // If a particular image format is not
        // available, use the first available image.

        return imageSources[0];
      }

      if (
        type === "video" &&
        videoSource
      ) {
        return videoSource;
      }
    }

    return imageSources[0] || videoSource || null;
  }

  // ==========================================
  // 15. UPDATE HERO VISUAL
  // ==========================================

  async function updateHeroVisual(
    config,
    theme,
    requestId
  ) {
    const item = getVisualBySlot(
      config,
      "home.hero"
    );

    if (!item) {
      warn(
        "No home.hero visual is configured."
      );

      return;
    }

    const setting = item[theme];

    if (!setting) {
      warn(
        "No hero media configured for:",
        theme
      );

      return;
    }

    const imageSources =
      await selectAvailableImageSources(setting);

    if (!isCurrentVisualRequest(requestId)) {
      return;
    }

    const videoSource =
      await selectMediaSource(
        setting,
        "video"
      );

    if (!isCurrentVisualRequest(requestId)) {
      return;
    }

    const selected = selectPreferredVisual(
      setting,
      imageSources,
      videoSource
        ? [videoSource]
        : []
    );

    if (!selected) {
      warn(
        "No available hero media for:",
        theme
      );

      return;
    }

    if (selected.type === "image") {
      applyHeroImage(imageSources);
      return;
    }

    if (selected.type === "video") {
      applyHeroVideo(selected);
    }
  }

  // ==========================================
  // 16. CONTINUATION VIDEO CREATION
  // ==========================================

  function createContinuationVideo() {
    if (!gallery) return null;

    let video = gallery.querySelector(
      ".continuation-media-video"
    );

    if (video) return video;

    video = document.createElement("video");

    video.className = "continuation-media-video";

    video.autoplay = true;
    video.loop = true;
    video.muted = true;
    video.playsInline = true;

    video.setAttribute(
      "aria-hidden",
      "true"
    );

    Object.assign(
      video.style,
      {
        position: "absolute",
        inset: "0",
        width: "100%",
        height: "100%",
        objectFit: "cover",
        zIndex: "0"
      }
    );

    gallery.style.position = "relative";

    gallery.prepend(video);

    return video;
  }

  // ==========================================
  // 17. UPDATE HOME CONTINUATION
  // ==========================================

  async function updateContinuationVisual(
    config,
    theme,
    requestId
  ) {
    if (!gallery) return;

    const item = getVisualBySlot(
      config,
      "home.continuation"
    );

    if (!item || !item[theme]) {
      return;
    }

    const setting = item[theme];

    const imageSources =
      await selectAvailableImageSources(setting);

    if (!isCurrentVisualRequest(requestId)) {
      return;
    }

    const videoSource =
      await selectMediaSource(
        setting,
        "video"
      );

    if (!isCurrentVisualRequest(requestId)) {
      return;
    }

    const selected = selectPreferredVisual(
      setting,
      imageSources,
      videoSource
        ? [videoSource]
        : []
    );

    if (!selected) {
      warn(
        "No continuation media available."
      );

      return;
    }

    if (selected.type === "image") {
      const video = gallery.querySelector(
        ".continuation-media-video"
      );

      if (video) {
        video.pause();
        video.style.display = "none";
      }

      gallery.style.backgroundImage = `
        linear-gradient(
          180deg,
          rgba(205,220,229,.12) 0%,
          rgba(218,231,237,.42) 35%,
          rgba(224,234,239,.72) 100%
        ),
        ${createCssUrl(selected.path)}
      `;

      gallery.dataset.mediaPath = selected.path;
      gallery.dataset.mediaType = "image";

      log(
        "Continuation image selected:",
        selected.path
      );

      return;
    }

    if (selected.type === "video") {
      const video = createContinuationVideo();

      if (!video) return;

      video.style.display = "block";

      if (
        video.dataset.mediaPath !== selected.path
      ) {
        video.src = selected.path;
        video.dataset.mediaPath = selected.path;

        video.load();

        video.play().catch(() => {
          log(
            "Continuation video requires browser permission."
          );
        });
      }

      gallery.style.backgroundImage = "none";

      gallery.dataset.mediaPath = selected.path;
      gallery.dataset.mediaType = "video";
    }
  }

  // ==========================================
  // 18. UNIVERSAL VIDEO CREATION
  // ==========================================

  function createUniversalVideo(target) {
    let video = target.querySelector(
      ":scope > .site-media-video"
    );

    if (video) return video;

    video = document.createElement("video");

    video.className = "site-media-video";

    video.autoplay = true;
    video.loop = true;
    video.muted = true;
    video.playsInline = true;

    video.setAttribute(
      "aria-hidden",
      "true"
    );

    Object.assign(
      video.style,
      {
        width: "100%",
        height: "100%",
        objectFit: "cover"
      }
    );

    target.prepend(video);

    return video;
  }

  // ==========================================
  // 19. UPDATE UNIVERSAL VISUAL SLOTS
  // ==========================================

  async function updateUniversalVisuals(
    config,
    theme,
    requestId
  ) {
    const registry = getVisualRegistry(config);

    for (const item of registry) {
      if (
        !isCurrentVisualRequest(requestId)
      ) {
        return;
      }

      if (!item || !item.slot) {
        continue;
      }

      if (
        item.slot === "home.hero" ||
        item.slot === "home.continuation"
      ) {
        continue;
      }

      const target = document.querySelector(
        `[data-media-slot="${item.slot}"]`
      );

      if (!target || !item[theme]) {
        continue;
      }

      const setting = item[theme];

      const imageSources =
        await selectAvailableImageSources(setting);

      if (!isCurrentVisualRequest(requestId)) {
        return;
      }

      const videoSource =
        await selectMediaSource(
          setting,
          "video"
        );

      if (!isCurrentVisualRequest(requestId)) {
        return;
      }

      const selected = selectPreferredVisual(
        setting,
        imageSources,
        videoSource
          ? [videoSource]
          : []
      );

      if (!selected) {
        continue;
      }

      if (selected.type === "image") {
        const video = target.querySelector(
          ":scope > .site-media-video"
        );

        if (video) {
          video.pause();
          video.style.display = "none";
        }

        target.style.backgroundImage =
          createCssUrl(selected.path);

        target.dataset.mediaPath = selected.path;
        target.dataset.mediaType = "image";

      } else if (selected.type === "video") {
        const video = createUniversalVideo(target);

        video.style.display = "block";

        if (
          video.dataset.mediaPath !== selected.path
        ) {
          video.src = selected.path;
          video.dataset.mediaPath = selected.path;

          video.load();

          video.play().catch(() => {
            log(
              "Section video requires browser permission."
            );
          });
        }

        target.style.backgroundImage = "none";

        target.dataset.mediaPath = selected.path;
        target.dataset.mediaType = "video";
      }
    }
  }

  // ==========================================
  // 20. UPDATE ALL VISUAL MEDIA
  // ==========================================

  async function updateVisualMedia(config, theme) {
    if (!config || !isValidTheme(theme)) {
      return;
    }

    const requestId = ++visualRequest;

    await updateHeroVisual(
      config,
      theme,
      requestId
    );

    if (!isCurrentVisualRequest(requestId)) {
      return;
    }

    await updateContinuationVisual(
      config,
      theme,
      requestId
    );

    if (!isCurrentVisualRequest(requestId)) {
      return;
    }

    await updateUniversalVisuals(
      config,
      theme,
      requestId
    );

    if (!isCurrentVisualRequest(requestId)) {
      return;
    }

    log(
      "Visual media updated:",
      config.season,
      theme
    );
  }

  // ==========================================
  // 21. ENVIRONMENT CHANGE HANDLER
  // ==========================================

  async function handleEnvironmentChange(event) {
    const state = event.detail;

    if (
      !state ||
      !isValidSeason(state.season) ||
      !isValidTheme(state.theme)
    ) {
      warn(
        "Invalid environment state received:",
        state
      );

      return;
    }

    const seasonChanged =
      currentSeason !== state.season;

    const themeChanged =
      currentTheme !== state.theme;

    if (
      !seasonChanged &&
      !themeChanged &&
      currentConfig
    ) {
      return;
    }

    const requestId = ++loadingRequest;

    try {
      let config = currentConfig;

      if (seasonChanged || !config) {
        config = await loadSeasonConfig(
          state.season
        );
      }

      if (
        !isCurrentEnvironmentRequest(requestId)
      ) {
        return;
      }

      // Commit the environment state only after
      // the correct configuration is available.

      currentConfig = config;
      currentSeason = state.season;
      currentTheme = state.theme;

      await updateVisualMedia(
        currentConfig,
        currentTheme
      );

      if (
        !isCurrentEnvironmentRequest(requestId)
      ) {
        return;
      }

      log(
        "Environment updated:",
        currentSeason,
        currentTheme
      );

    } catch (error) {
      if (
        !isCurrentEnvironmentRequest(requestId)
      ) {
        return;
      }

      console.error(
        "[Media] Could not update visual media:",
        error
      );
    }
  }

  // ==========================================
  // 22. REFRESH ENVIRONMENT
  // ==========================================

  async function refresh() {
    if (!window.SiteEnvironment) {
      throw new Error(
        "Environment engine is unavailable."
      );
    }

    const state =
      window.SiteEnvironment.getState();

    return handleEnvironmentChange({
      detail: state
    });
  }

  // ==========================================
  // 23. PUBLIC API
  // ==========================================

  window.SiteMedia = {

    // Current visual environment state

    getState() {
      return {
        season: currentSeason,
        theme: currentTheme,
        scene: currentScene,
        config: currentConfig
      };
    },

    // Refresh from SiteEnvironment

    refresh,

    // Change the current visual scene label.
    // Audio scene management belongs to MMehrdadAudio.

    setScene(scene) {
      if (
        !scene ||
        typeof scene !== "string"
      ) {
        return;
      }

      currentScene = scene;

      log(
        "Visual scene label updated:",
        currentScene
      );
    },

    // Force a visual refresh

    async refreshVisuals() {
      if (!currentConfig || !currentTheme) {
        return;
      }

      await updateVisualMedia(
        currentConfig,
        currentTheme
      );
    },

    // Clear cached file availability

    clearFileCache() {
      existenceCache.clear();

      log(
        "Media availability cache cleared."
      );
    },

    // Clear cached image format tests

    clearImageSupportCache() {
      imageSupportCache.clear();

      log(
        "Image support cache cleared."
      );
    }
  };

  // ==========================================
  // 24. INITIALIZATION
  // ==========================================

  window.addEventListener(
    "siteenvironmentchange",
    handleEnvironmentChange
  );

  log(
    "Universal Visual Media Engine initialized."
  );

  if (window.SiteEnvironment) {
    refresh().catch(error => {
      console.error(
        "[Media] Initial refresh failed:",
        error
      );
    });
  }

})();
