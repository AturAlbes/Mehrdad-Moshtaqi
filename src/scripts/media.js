

/*
  Mehrdad Moshtaqi Website
  Universal Media Engine
  Seasonal + Day/Night + Visual + Audio

  Updated:
  - Real image format detection
  - Picture-based hero media
  - Smart audio preloading
  - Improved audio/video MIME types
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

  const THEMES = ["day", "night"];

  const DEFAULT_AUDIO_SETTINGS = {
    enabled: false,
    musicVolume: 0.65,
    ambienceVolume: 0.75,
    fadeDuration: 5000
  };

  let currentConfig = null;
  let currentSeason = null;
  let currentTheme = null;
  let currentScene = "home";

  let loadingRequest = 0;
  let audioUnlocked = false;

  let audioPreloadEnabled = false;

  const audioSettings = {
    ...DEFAULT_AUDIO_SETTINGS
  };

  const existenceCache = new Map();
  const imageSupportCache = new Map();

  const activeAudio = {
    music: new Map(),
    ambience: new Map()
  };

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
    if (version === undefined || version === null) {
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

    const cleanPath = path.split("?")[0];

    const match = cleanPath.match(/\.([a-zA-Z0-9]+)$/);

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

  function isAudioFormat(format) {
    return [
      "mp3",
      "ogg",
      "oga",
      "opus",
      "wav",
      "m4a",
      "aac",
      "flac",
      "webm"
    ].includes(String(format).toLowerCase());
  }

  function getMediaType(format) {
    if (isImageFormat(format)) return "image";
    if (isVideoFormat(format)) return "video";
    if (isAudioFormat(format)) return "audio";

    return "unknown";
  }

  // ==========================================
  // 3. IMAGE FORMAT TEST DATA
  // ==========================================

  const IMAGE_TEST_DATA = {
    avif:
      "data:image/avif;base64,AAAAHGZ0eXBhdmlmAAAAAGF2aWZtaWYxbWlhZgAAAOptZXRhAAAAAAAAACFoZGxyAAAAAAAAAABwaWN0AAAAAAAAAAAAAAAAAAAAAA5waXRtAAAAAAABAAAAImlsb2MAAAAAREAAAQABAAAAAAEOAAEAAAAAAAAAEgAAACNpaW5mAAAAAAABAAAAFWluZmUCAAAAAAEAAGF2MDEAAAAAamlwcnAAAABLaXBjbwAAABNjb2xybmNseAABAA0ABoAAAAAMYXYxQ4EgAgAAAAAUaXNwZQAAAAAAAAABAAAAAQAAABBwaXhpAAAAAAMICAgAAAAXaXBtYQAAAAAAAAABAAEEAYIDBAAAABptZGF0EgAKBzgABhAQ0GkyBRAAAAtA",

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
  // 4. REAL IMAGE FORMAT SUPPORT
  // ==========================================

  function testImageFormat(format) {
    format = String(format).toLowerCase();

    if (imageSupportCache.has(format)) {
      return imageSupportCache.get(format);
    }

    const testData = IMAGE_TEST_DATA[format];

    if (!testData) {
      // No valid test fixture available.
      // Keep legacy format recognition for
      // formats without a dedicated test image.

      return Promise.resolve(isImageFormat(format));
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
  // 5. BROWSER FORMAT SUPPORT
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

  function getAudioMimeType(format) {
    const mimeTypes = {
      mp3: "audio/mpeg",
      ogg: 'audio/ogg; codecs="opus"',
      oga: 'audio/ogg; codecs="opus"',
      opus: 'audio/ogg; codecs="opus"',
      wav: "audio/wav",
      m4a: "audio/mp4",
      aac: "audio/aac",
      flac: "audio/flac",
      webm: 'audio/webm; codecs="opus"'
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
      return await testImageFormat(format);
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

    if (type === "audio") {
      const audio = document.createElement("audio");

      const mimeType =
        source.mimeType ||
        getAudioMimeType(format);

      if (!mimeType) {
        return isAudioFormat(format);
      }

      return audio.canPlayType(mimeType) !== "";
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

    try {
      const response = await fetch(path, {
        method: "HEAD",
        cache: "no-cache"
      });

      const exists = response.ok;

      existenceCache.set(path, exists);

      return exists;

    } catch (error) {
      warn("Could not check media file:", path);

      existenceCache.set(path, false);

      return false;
    }
  }

  // ==========================================
  // 7. SELECT BEST AVAILABLE MEDIA SOURCE
  // ==========================================

  async function selectMediaSource(setting, type) {
    if (!setting || !Array.isArray(setting.sources)) {
      return null;
    }

    const version = normalizeVersion(
      setting.activeVersion
    );

    if (!version) return null;

    for (const source of setting.sources) {
      if (!source || !source.filePattern) {
        continue;
      }

      const path = getVersionPath(
        source.filePattern,
        version
      );

      if (!path) continue;

      const sourceType = getMediaType(
        source.format || getFileExtension(path)
      );

      if (sourceType !== type) {
        continue;
      }

      if (!await getBrowserMediaSupport(source, type)) {
        continue;
      }

      const exists = await fileExists(path);

      if (!exists) {
        continue;
      }

      const format = String(
        source.format || getFileExtension(path)
      ).toLowerCase();

      return {
        path,
        type,
        format,
        mimeType:
          source.mimeType ||
          (type === "audio"
            ? getAudioMimeType(format)
            : type === "video"
              ? getVideoMimeType(format)
              : "")
      };
    }

    return null;
  }

  // ==========================================
  // 8. SELECT ALL AVAILABLE IMAGE SOURCES
  // ==========================================

  async function selectAvailableImageSources(setting) {
    if (!setting || !Array.isArray(setting.sources)) {
      return [];
    }

    const version = normalizeVersion(
      setting.activeVersion
    );

    if (!version) return [];

    const results = [];

    for (const source of setting.sources) {
      if (!source || !source.filePattern) continue;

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

      if (!await getBrowserMediaSupport(source, "image")) {
        continue;
      }

      if (!await fileExists(path)) {
        continue;
      }

      results.push({
        path,
        type: "image",
        format,
        mimeType: "image/" + (
          format === "jpg" ? "jpeg" : format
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
        "Could not load configuration for " + season
      );
    }

    const config = await response.json();

    if (
      config.season !== season ||
      (!config.home && !config.visuals)
    ) {
      throw new Error(
        "Invalid season configuration: " + season
      );
    }

    return config;
  }

  // ==========================================
  // 10. GET VISUAL MEDIA REGISTRY
  // ==========================================

  function getVisualRegistry(config) {
    const registry = [];

    if (Array.isArray(config.visuals)) {
      registry.push(...config.visuals);
    }

    if (
      config.home &&
      Array.isArray(config.home.visuals)
    ) {
      for (const item of config.home.visuals) {
        if (
          !registry.some(
            existing => existing.id === item.id
          )
        ) {
          registry.push(item);
        }
      }
    }

    return registry;
  }

  function getVisualBySlot(config, slot) {
    const registry = getVisualRegistry(config);

    return registry.find(
      item => item.slot === slot
    ) || null;
  }

  // ==========================================
  // 11. HERO PICTURE CREATION
  // ==========================================

  function createHeroImage() {
    if (heroPicture) return heroPicture;

    if (!heroVideo || !heroVideo.parentElement) {
      return null;
    }

    heroPicture = document.createElement("picture");

    heroPicture.className = "hero-picture";

    heroPicture.style.width = "100%";
    heroPicture.style.height = "100%";
    heroPicture.style.position = "absolute";
    heroPicture.style.inset = "0";
    heroPicture.style.display = "none";

    heroImage = document.createElement("img");

    heroImage.className = "hero-image";

    heroImage.alt = "";

    heroImage.setAttribute(
      "aria-hidden",
      "true"
    );

    heroImage.style.width = "100%";
    heroImage.style.height = "100%";
    heroImage.style.objectFit = "cover";

    heroPicture.appendChild(heroImage);

    heroVideo.parentElement.insertBefore(
      heroPicture,
      heroVideo
    );

    return heroPicture;
  }

  // ==========================================
  // 12. UPDATE HERO VISUAL
  // ==========================================

  async function updateHeroVisual(config, theme) {
    const item = getVisualBySlot(
      config,
      "home.hero"
    );

    if (!item) {
      warn("No home.hero visual is configured.");
      return;
    }

    const setting = item[theme];

    if (!setting) return;

    const imageSources = await selectAvailableImageSources(
      setting
    );

    const videoSource = await selectMediaSource(
      setting,
      "video"
    );

    const imageSource = imageSources[0] || null;

    const selected = await selectPreferredVisual(
      setting,
      imageSource,
      videoSource
    );

    if (!selected) {
      warn("No available hero media for:", theme);
      return;
    }

    if (selected.type === "image") {
      const picture = createHeroImage();

      if (!picture || !heroImage) return;

      // Remove old source elements.
      // The final img remains as fallback.

      picture.querySelectorAll("source").forEach(
        source => source.remove()
      );

      const fallback =
        imageSources.find(source =>
          ["jpg", "jpeg", "png"].includes(source.format)
        ) || imageSources[imageSources.length - 1];

      if (!fallback) return;

      // Build picture sources in manifest order.
      // Browser chooses the first supported source.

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

      // Final fallback image
      heroImage.src = fallback.path;

      picture.style.display = "block";

      if (heroVideo) {
        heroVideo.pause();
        heroVideo.style.display = "none";
      }

      log(
        "Hero picture selected:",
        preferredSources.map(source => source.path),
        "Fallback:",
        fallback.path
      );

      return;
    }

    if (selected.type === "video" && heroVideo) {
      const source = heroVideo.querySelector("source");

      if (!source) {
        warn("Hero video source element was not found.");
        return;
      }

      if (heroPicture) {
        heroPicture.style.display = "none";
      }

      heroVideo.style.display = "";

      if (
        source.getAttribute("src") !== selected.path
      ) {
        source.setAttribute("src", selected.path);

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
          log("Hero video playback requires browser permission.");
        });
      }

      log("Hero video selected:", selected.path);
    }
  }

  async function selectPreferredVisual(
    setting,
    imageSource,
    videoSource
  ) {
    if (!Array.isArray(setting.sources)) {
      return null;
    }

    for (const source of setting.sources) {
      const format = source.format ||
        getFileExtension(source.filePattern);

      const type = getMediaType(format);

      if (type === "image" && imageSource) {
        return imageSource;
      }

      if (type === "video" && videoSource) {
        return videoSource;
      }
    }

    return imageSource || videoSource || null;
  }

  // ==========================================
  // 13. UPDATE HOME CONTINUATION
  // ==========================================

  async function updateContinuationVisual(config, theme) {
    if (!gallery) return;

    const item = getVisualBySlot(
      config,
      "home.continuation"
    );

    if (!item || !item[theme]) return;

    const setting = item[theme];

    const imageSource = await selectMediaSource(
      setting,
      "image"
    );

    const videoSource = await selectMediaSource(
      setting,
      "video"
    );

    const selected = await selectPreferredVisual(
      setting,
      imageSource,
      videoSource
    );

    if (!selected) {
      warn("No continuation media available.");
      return;
    }

    if (selected.type === "image") {
      gallery.style.backgroundImage = `
        linear-gradient(
          180deg,
          rgba(205,220,229,.12) 0%,
          rgba(218,231,237,.42) 35%,
          rgba(224,234,239,.72) 100%
        ),
        url("${selected.path}")
      `;

      log("Continuation image selected:", selected.path);

      return;
    }

    if (selected.type === "video") {
      let video = gallery.querySelector(
        ".continuation-media-video"
      );

      if (!video) {
        video = document.createElement("video");

        video.className = "continuation-media-video";

        video.autoplay = true;
        video.loop = true;
        video.muted = true;
        video.playsInline = true;

        video.style.position = "absolute";
        video.style.inset = "0";
        video.style.width = "100%";
        video.style.height = "100%";
        video.style.objectFit = "cover";
        video.style.zIndex = "0";

        gallery.style.position = "relative";

        gallery.prepend(video);
      }

      if (video.dataset.mediaPath !== selected.path) {
        video.src = selected.path;
        video.dataset.mediaPath = selected.path;

        video.load();

        video.play().catch(() => {
          log("Continuation video requires browser permission.");
        });
      }

      gallery.style.backgroundImage = "none";
    }
  }

  // ==========================================
  // 14. UNIVERSAL VISUAL SLOTS
  // ==========================================

  async function updateUniversalVisuals(config, theme) {
    const registry = getVisualRegistry(config);

    for (const item of registry) {
      if (!item || !item.slot) continue;

      if (
        item.slot === "home.hero" ||
        item.slot === "home.continuation"
      ) {
        continue;
      }

      const target = document.querySelector(
        `[data-media-slot="${item.slot}"]`
      );

      if (!target || !item[theme]) continue;

      const setting = item[theme];

      const imageSource = await selectMediaSource(
        setting,
        "image"
      );

      const videoSource = await selectMediaSource(
        setting,
        "video"
      );

      const selected = await selectPreferredVisual(
        setting,
        imageSource,
        videoSource
      );

      if (!selected) continue;

      if (selected.type === "image") {
        target.style.backgroundImage =
          `url("${selected.path}")`;

        target.dataset.mediaPath = selected.path;

        target.dataset.mediaType = "image";

      } else if (selected.type === "video") {
        let video = target.querySelector(
          ":scope > .site-media-video"
        );

        if (!video) {
          video = document.createElement("video");

          video.className = "site-media-video";

          video.autoplay = true;
          video.loop = true;
          video.muted = true;
          video.playsInline = true;

          video.style.width = "100%";
          video.style.height = "100%";
          video.style.objectFit = "cover";

          target.prepend(video);
        }

        if (video.dataset.mediaPath !== selected.path) {
          video.src = selected.path;
          video.dataset.mediaPath = selected.path;

          video.load();

          video.play().catch(() => {
            log("Section video requires browser permission.");
          });
        }

        target.dataset.mediaPath = selected.path;
        target.dataset.mediaType = "video";
      }
    }
  }

  // ==========================================
  // 15. UPDATE ALL VISUAL MEDIA
  // ==========================================

  async function updateVisualMedia(config, theme) {
    await updateHeroVisual(config, theme);

    await updateContinuationVisual(config, theme);

    await updateUniversalVisuals(config, theme);

    log(
      "Visual media updated:",
      config.season,
      theme
    );
  }

  // ==========================================
  // 16. AUDIO SOURCE SELECTION
  // ==========================================

  async function selectAudioSource(setting) {
    if (!setting) return null;

    return selectMediaSource(
      setting,
      "audio"
    );
  }

  function getAudioRegistry(config, type) {
    if (!config || !config.audio) return [];

    const registry = config.audio[type];

    return Array.isArray(registry)
      ? registry
      : [];
  }

  // ==========================================
  // 17. AUDIO VOLUME MANAGEMENT
  // ==========================================

  function getAudioVolume(type, trackGain = 1) {
    const masterVolume = type === "music"
      ? audioSettings.musicVolume
      : audioSettings.ambienceVolume;

    return Math.max(
      0,
      Math.min(1, masterVolume * trackGain)
    );
  }

  function setAudioElementVolume(
    audio,
    type,
    trackGain = 1
  ) {
    audio.volume = getAudioVolume(
      type,
      trackGain
    );
  }

  // ==========================================
  // 18. AUDIO FADE
  // ==========================================

  function fadeAudio(
    audio,
    targetVolume,
    duration,
    onComplete
  ) {
    const startVolume = audio.volume;

    const startTime = performance.now();

    const difference = targetVolume - startVolume;

    if (duration <= 0) {
      audio.volume = targetVolume;

      if (onComplete) onComplete();

      return;
    }

    function step(now) {
      const progress = Math.min(
        1,
        (now - startTime) / duration
      );

      audio.volume =
        startVolume + difference * progress;

      if (progress < 1) {
        requestAnimationFrame(step);
      } else if (onComplete) {
        onComplete();
      }
    }

    requestAnimationFrame(step);
  }

  // ==========================================
  // 19. STOP AUDIO TRACK
  // ==========================================

  function stopAudioTrack(type, id) {
    const collection = activeAudio[type];

    if (!collection || !collection.has(id)) {
      return;
    }

    const audio = collection.get(id);

    fadeAudio(
      audio,
      0,
      audioSettings.fadeDuration,
      () => {
        audio.pause();
        audio.removeAttribute("src");
        audio.load();

        collection.delete(id);
      }
    );
  }

  // ==========================================
  // 20. PLAY AUDIO TRACK
  // ==========================================

  async function playAudioTrack(
    item,
    type,
    theme
  ) {
    if (!audioUnlocked || !audioSettings.enabled) {
      return;
    }

    if (!item || !item.id) return;

    const setting = item[theme];

    if (!setting) return;

    const selected = await selectAudioSource(setting);

    if (!selected) {
      warn("No available audio source:", item.id);
      return;
    }

    const collection = activeAudio[type];

    const existing = collection.get(item.id);

    if (
      existing &&
      existing.dataset.mediaPath === selected.path
    ) {
      return;
    }

    if (existing) {
      stopAudioTrack(type, item.id);
    }

    const audio = new Audio();

    audio.src = selected.path;

    // Smart preload:
    // No automatic download by default.
    // PresenceDirector can enable it later.

    audio.preload = audioPreloadEnabled
      ? "auto"
      : "none";

    const playback = item.playback || {};

    audio.loop = playback.loop !== false;

    const mix = item.mix || {};

    const trackGain =
      typeof mix.defaultGain === "number"
        ? Math.max(0, Math.min(1, mix.defaultGain))
        : 1;

    audio.dataset.mediaPath = selected.path;

    audio.dataset.trackId = item.id;

    audio.volume = 0;

    collection.set(item.id, audio);

    try {
      await audio.play();

      const targetVolume = getAudioVolume(
        type,
        trackGain
      );

      fadeAudio(
        audio,
        targetVolume,
        playback.fadeInMs || audioSettings.fadeDuration
      );

      log("Audio started:", item.id, selected.path);

    } catch (error) {
      collection.delete(item.id);

      warn(
        "Audio playback could not start:",
        item.id,
        error
      );
    }
  }

  // ==========================================
  // 21. SMART AUDIO PRELOADING
  // ==========================================

  async function preloadAudio() {
    if (!currentConfig || !currentTheme) {
      return false;
    }

    audioPreloadEnabled = true;

    const types = ["music", "ambience"];

    const preloadTasks = [];

    for (const type of types) {
      const items = getAudioRegistry(
        currentConfig,
        type
      );

      for (const item of items) {
        if (
          item.scene &&
          item.scene !== currentScene
        ) {
          continue;
        }

        const setting = item[currentTheme];

        if (!setting) continue;

        preloadTasks.push(
          (async () => {
            const selected = await selectAudioSource(setting);

            if (!selected) return;

            let audio = activeAudio[type].get(item.id);

            if (!audio) {
              audio = new Audio();

              audio.src = selected.path;

              audio.preload = "auto";

              audio.dataset.mediaPath = selected.path;

              audio.dataset.trackId = item.id;

              audio.loop =
                (item.playback || {}).loop !== false;

              audio.volume = 0;

              activeAudio[type].set(item.id, audio);

            } else {
              audio.preload = "auto";
            }

            // Explicitly request browser preloading.
            audio.load();

          })()
        );
      }
    }

    await Promise.all(preloadTasks);

    log("Audio preloading prepared.");

    return true;
  }

  // ==========================================
  // 22. RESET SMART AUDIO PRELOADING
  // ==========================================

  function disableAudioPreloading() {
    audioPreloadEnabled = false;

    for (const type of ["music", "ambience"]) {
      for (const audio of activeAudio[type].values()) {
        if (audio.paused) {
          audio.preload = "none";
        }
      }
    }

    log("Audio preloading disabled.");
  }

  // ==========================================
  // 23. UPDATE AUDIO COLLECTION
  // ==========================================

  async function updateAudioCollection(
    config,
    type,
    theme,
    scene
  ) {
    const items = getAudioRegistry(config, type);

    const relevantItems = items.filter(item => {
      return !item.scene || item.scene === scene;
    });

    const activeIds = new Set(
      relevantItems.map(item => item.id)
    );

    // Stop tracks that no longer belong
    // to the current scene.

    for (const id of activeAudio[type].keys()) {
      if (!activeIds.has(id)) {
        stopAudioTrack(type, id);
      }
    }

    if (!audioUnlocked || !audioSettings.enabled) {
      return;
    }

    for (const item of relevantItems) {
      await playAudioTrack(
        item,
        type,
        theme
      );
    }
  }

  // ==========================================
  // 24. UPDATE ALL AUDIO
  // ==========================================

  async function updateAudio(config, theme) {
    if (!audioUnlocked || !audioSettings.enabled) {
      return;
    }

    await updateAudioCollection(
      config,
      "music",
      theme,
      currentScene
    );

    await updateAudioCollection(
      config,
      "ambience",
      theme,
      currentScene
    );
  }

  // ==========================================
  // 25. ACTIVATE SOUND
  // ==========================================

  async function activateSound() {
    audioUnlocked = true;

    audioSettings.enabled = true;

    if (!currentConfig || !currentTheme) {
      return;
    }

    await updateAudio(
      currentConfig,
      currentTheme
    );

    log("Sound activated by user.");
  }

  // ==========================================
  // 26. DISABLE SOUND
  // ==========================================

  function disableSound() {
    audioSettings.enabled = false;

    for (const type of ["music", "ambience"]) {
      for (const id of activeAudio[type].keys()) {
        stopAudioTrack(type, id);
      }
    }

    log("Sound disabled.");
  }

  // ==========================================
  // 27. UPDATE MASTER VOLUMES
  // ==========================================

  function updateMasterVolumes() {
    for (const type of ["music", "ambience"]) {
      for (const [id, audio] of activeAudio[type]) {
        const item = getAudioRegistry(
          currentConfig,
          type
        ).find(track => track.id === id);

        const trackGain =
          item &&
          item.mix &&
          typeof item.mix.defaultGain === "number"
            ? item.mix.defaultGain
            : 1;

        setAudioElementVolume(
          audio,
          type,
          trackGain
        );
      }
    }
  }

  function setMusicVolume(value) {
    audioSettings.musicVolume = Math.max(
      0,
      Math.min(1, Number(value))
    );

    updateMasterVolumes();

    return audioSettings.musicVolume;
  }

  function setAmbienceVolume(value) {
    audioSettings.ambienceVolume = Math.max(
      0,
      Math.min(1, Number(value))
    );

    updateMasterVolumes();

    return audioSettings.ambienceVolume;
  }

  // ==========================================
  // 28. CHANGE AUDIO SCENE
  // ==========================================

  async function setScene(scene) {
    if (!scene || typeof scene !== "string") {
      return;
    }

    if (currentScene === scene) return;

    currentScene = scene;

    if (
      currentConfig &&
      currentTheme &&
      audioUnlocked &&
      audioSettings.enabled
    ) {
      await updateAudio(
        currentConfig,
        currentTheme
      );
    }

    log("Current scene:", currentScene);
  }

  // ==========================================
  // 29. ENVIRONMENT CHANGE HANDLER
  // ==========================================

  async function handleEnvironmentChange(event) {
    const state = event.detail;

    if (
      !state ||
      !isValidSeason(state.season) ||
      !isValidTheme(state.theme)
    ) {
      return;
    }

    const seasonChanged =
      currentSeason !== state.season;

    const themeChanged =
      currentTheme !== state.theme;

    if (!seasonChanged && !themeChanged) {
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

      if (requestId !== loadingRequest) {
        return;
      }

      currentConfig = config;

      currentSeason = state.season;

      currentTheme = state.theme;

      await updateVisualMedia(
        currentConfig,
        currentTheme
      );

      if (requestId !== loadingRequest) {
        return;
      }

      await updateAudio(
        currentConfig,
        currentTheme
      );

      log(
        "Environment updated:",
        currentSeason,
        currentTheme
      );

    } catch (error) {
      console.error(
        "[Media] Could not update media:",
        error
      );
    }
  }

  // ==========================================
  // 30. PUBLIC API
  // ==========================================

  window.SiteMedia = {

    getState() {
      return {
        season: currentSeason,
        theme: currentTheme,
        scene: currentScene,
        config: currentConfig,

        audio: {
          enabled: audioSettings.enabled,
          unlocked: audioUnlocked,

          preloadEnabled: audioPreloadEnabled,

          musicVolume: audioSettings.musicVolume,
          ambienceVolume: audioSettings.ambienceVolume
        }
      };
    },

    refresh() {
      if (!window.SiteEnvironment) {
        return Promise.reject(
          new Error(
            "Environment engine is unavailable."
          )
        );
      }

      const state = window.SiteEnvironment.getState();

      return handleEnvironmentChange({
        detail: state
      });
    },

    // Audio controls

    activateSound,

    disableSound,

    setMusicVolume,

    setAmbienceVolume,

    // Smart audio preload

    preloadAudio,

    disableAudioPreloading,

    // Scene control

    setScene,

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

    // Force an audio refresh

    async refreshAudio() {
      if (!currentConfig || !currentTheme) {
        return;
      }

      await updateAudio(
        currentConfig,
        currentTheme
      );
    },

    // Clear cached file availability

    clearFileCache() {
      existenceCache.clear();

      log("Media availability cache cleared.");
    },

    // Clear cached image format tests

    clearImageSupportCache() {
      imageSupportCache.clear();

      log("Image support cache cleared.");
    }
  };

  // ==========================================
  // 31. INITIALIZATION
  // ==========================================

  window.addEventListener(
    "siteenvironmentchange",
    handleEnvironmentChange
  );

  log("Universal Media Engine initialized.");

  if (window.SiteEnvironment) {
    window.SiteMedia.refresh();
  }

})();
