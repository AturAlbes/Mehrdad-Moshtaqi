

/*
  Mehrdad Moshtaqi Website
  Universal Media Engine
  Seasonal + Day/Night + Visual + Audio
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

  const audioSettings = {
    ...DEFAULT_AUDIO_SETTINGS
  };

  const existenceCache = new Map();

  const activeAudio = {
    music: new Map(),
    ambience: new Map()
  };

  const heroVideo = document.querySelector(".hero-video");
  const gallery = document.querySelector(".gallery-section");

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
  // 3. BROWSER FORMAT SUPPORT
  // ==========================================

  function getBrowserMediaSupport(source, type) {
    if (!source) return false;

    const format = String(
      source.format || getFileExtension(source.filePattern)
    ).toLowerCase();

    if (type === "image") {
      return isImageFormat(format);
    }

    if (type === "video") {
      const video = document.createElement("video");

      const mimeType = source.mimeType || "";

      if (!mimeType) {
        return isVideoFormat(format);
      }

      return video.canPlayType(mimeType) !== "";
    }

    if (type === "audio") {
      const audio = document.createElement("audio");

      const mimeType = source.mimeType || "";

      if (!mimeType) {
        return isAudioFormat(format);
      }

      return audio.canPlayType(mimeType) !== "";
    }

    return false;
  }

  // ==========================================
  // 4. CHECK FILE AVAILABILITY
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
  // 5. SELECT BEST AVAILABLE MEDIA SOURCE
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

      if (!getBrowserMediaSupport(source, type)) {
        continue;
      }

      const exists = await fileExists(path);

      if (!exists) {
        continue;
      }

      return {
        path,
        type,
        format: source.format,
        mimeType: source.mimeType || ""
      };
    }

    return null;
  }

  // ==========================================
  // 6. LOAD SEASON CONFIGURATION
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
  // 7. GET VISUAL MEDIA REGISTRY
  // ==========================================

  function getVisualRegistry(config) {
    const registry = [];

    // Preferred structure:
    // config.visuals

    if (Array.isArray(config.visuals)) {
      registry.push(...config.visuals);
    }

    // Compatibility with the earlier structure:
    // config.home.visuals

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
  // 8. HERO IMAGE CREATION
  // ==========================================

  function createHeroImage() {
    if (heroImage) return heroImage;

    if (!heroVideo || !heroVideo.parentElement) {
      return null;
    }

    heroImage = document.createElement("img");

    heroImage.className = "hero-image";

    heroImage.alt = "";

    heroImage.setAttribute(
      "aria-hidden",
      "true"
    );

    // Keep the image aligned with the existing
    // hero video element.

    heroImage.style.width = "100%";
    heroImage.style.height = "100%";
    heroImage.style.objectFit = "cover";
    heroImage.style.position = "absolute";
    heroImage.style.inset = "0";
    heroImage.style.display = "none";

    heroVideo.parentElement.insertBefore(
      heroImage,
      heroVideo
    );

    return heroImage;
  }

  // ==========================================
  // 9. UPDATE HERO VISUAL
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

    const imageSource = await selectMediaSource(
      setting,
      "image"
    );

    const videoSource = await selectMediaSource(
      setting,
      "video"
    );

    // Prefer the first supported and available
    // source in the manifest's source order.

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
      const image = createHeroImage();

      if (!image) return;

      image.src = selected.path;
      image.style.display = "block";

      if (heroVideo) {
        heroVideo.pause();
        heroVideo.style.display = "none";
      }

      log("Hero image selected:", selected.path);

      return;
    }

    if (selected.type === "video" && heroVideo) {
      const source = heroVideo.querySelector("source");

      if (!source) {
        warn("Hero video source element was not found.");
        return;
      }

      if (heroImage) {
        heroImage.style.display = "none";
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
        if (
          getVersionPath(
            source.filePattern,
            setting.activeVersion
          ) === imageSource.path
        ) {
          return imageSource;
        }
      }

      if (type === "video" && videoSource) {
        if (
          getVersionPath(
            source.filePattern,
            setting.activeVersion
          ) === videoSource.path
        ) {
          return videoSource;
        }
      }
    }

    return imageSource || videoSource || null;
  }

  // ==========================================
  // 10. UPDATE HOME CONTINUATION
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
  // 11. UNIVERSAL VISUAL SLOTS
  // ==========================================

  async function updateUniversalVisuals(config, theme) {
    const registry = getVisualRegistry(config);

    for (const item of registry) {
      if (!item || !item.slot) continue;

      // Home visuals are handled separately.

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
  // 12. UPDATE ALL VISUAL MEDIA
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
  // 13. AUDIO SOURCE SELECTION
  // ==========================================

  async function selectAudioSource(setting) {
    if (!setting) return null;

    return selectMediaSource(
      setting,
      "audio"
    );
  }

  function getAudioRegistry(config, type) {
    if (!config.audio) return [];

    const registry = config.audio[type];

    return Array.isArray(registry)
      ? registry
      : [];
  }

  // ==========================================
  // 14. AUDIO VOLUME MANAGEMENT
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
  // 15. AUDIO FADE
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
  // 16. STOP AUDIO TRACK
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
  // 17. PLAY AUDIO TRACK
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

    audio.preload = "auto";

    const playback = item.playback || {};

    audio.loop = playback.loop !== false;

    const mix = item.mix || {};

    const trackGain =
      typeof mix.defaultGain === "number"
        ? Math.max(0, Math.min(1, mix.defaultGain))
        : 1;

    audio.dataset.mediaPath = selected.path;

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
  // 18. UPDATE AUDIO COLLECTION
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
  // 19. UPDATE ALL AUDIO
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
  // 20. ACTIVATE SOUND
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
  // 21. DISABLE SOUND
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
  // 22. UPDATE MASTER VOLUMES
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
  // 23. CHANGE AUDIO SCENE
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
  // 24. ENVIRONMENT CHANGE HANDLER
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

      // Ignore old requests if a newer
      // environment update has started.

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
  // 25. PUBLIC API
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

    // Clear cached file availability.
    // Useful after uploading new media.

    clearFileCache() {
      existenceCache.clear();

      log("Media availability cache cleared.");
    }
  };

  // ==========================================
  // 26. INITIALIZATION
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
