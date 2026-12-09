


/*
  Mehrdad Moshtaqi Website
  Media Engine
  Seasonal + Day/Night Media Selection
*/

(() => {
  "use strict";

  const CONFIG_PATH = "content/seasons/";

  let currentConfig = null;
  let currentSeason = null;
  let currentTheme = null;
  let loadingRequest = 0;

  const heroVideo = document.querySelector(".hero-video");
  const gallery = document.querySelector(".gallery-section");

  // ==========================================
  // 1. BUILD MEDIA PATH
  // ==========================================

  function getMediaPath(mediaConfig, theme) {
    if (!mediaConfig || !mediaConfig[theme]) {
      return null;
    }

    const setting = mediaConfig[theme];

    if (!setting.filePattern || !setting.activeVersion) {
      return null;
    }

    return setting.filePattern.replace(
      "{version}",
      setting.activeVersion
    );
  }

  // ==========================================
  // 2. LOAD SEASON CONFIGURATION
  // ==========================================

  async function loadSeasonConfig(season) {
    const allowedSeasons = [
      "winter",
      "spring",
      "summer",
      "autumn"
    ];

    if (!allowedSeasons.includes(season)) {
      throw new Error("Invalid season: " + season);
    }

    const response = await fetch(
      CONFIG_PATH + season + ".json",
      { cache: "no-cache" }
    );

    if (!response.ok) {
      throw new Error(
        "Could not load configuration for " + season
      );
    }

    const config = await response.json();

    if (config.season !== season || !config.home) {
      throw new Error(
        "Invalid season configuration: " + season
      );
    }

    return config;
  }

  // ==========================================
  // 3. UPDATE HOME VIDEO
  // ==========================================

  function updateHeroVideo(config, theme) {
    if (!heroVideo) return;

    const path = getMediaPath(
      config.home.heroVideo,
      theme
    );

    if (!path) return;

    const source = heroVideo.querySelector("source");

    if (!source) return;

    if (source.getAttribute("src") === path) {
      return;
    }

    source.setAttribute("src", path);

    heroVideo.load();

    const playRequest = heroVideo.play();

    if (playRequest && typeof playRequest.catch === "function") {
      playRequest.catch(() => {
        console.info(
          "[Media] Video playback requires browser permission."
        );
      });
    }
  }

  // ==========================================
  // 4. UPDATE GALLERY BACKGROUND
  // ==========================================

  function updateGalleryImage(config, theme) {
    if (!gallery) return;

    const path = getMediaPath(
      config.home.continuationImage,
      theme
    );

    if (!path) return;

    gallery.style.backgroundImage = `
      linear-gradient(
        180deg,
        rgba(205,220,229,.12) 0%,
        rgba(218,231,237,.42) 35%,
        rgba(224,234,239,.72) 100%
      ),
      url("${path}")
    `;
  }

  // ==========================================
  // 5. UPDATE ALL HOME MEDIA
  // ==========================================

  function updateHomeMedia(config, theme) {
    updateHeroVideo(config, theme);
    updateGalleryImage(config, theme);

    console.info(
      "[Media] Home media updated:",
      config.season,
      theme
    );
  }

  // ==========================================
  // 6. ENVIRONMENT CHANGE HANDLER
  // ==========================================

  async function handleEnvironmentChange(event) {
    const state = event.detail;

    if (!state || !state.season || !state.theme) {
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
        config = await loadSeasonConfig(state.season);
      }

      // Ignore outdated requests.
      if (requestId !== loadingRequest) {
        return;
      }

      currentConfig = config;
      currentSeason = state.season;
      currentTheme = state.theme;

      updateHomeMedia(
        currentConfig,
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
  // 7. PUBLIC API
  // ==========================================

  window.SiteMedia = {
    getState() {
      return {
        season: currentSeason,
        theme: currentTheme,
        config: currentConfig
      };
    },

    refresh() {
      if (!window.SiteEnvironment) {
        return Promise.reject(
          new Error("Environment engine is unavailable.")
        );
      }

      const state = window.SiteEnvironment.getState();

      return handleEnvironmentChange({
        detail: state
      });
    }
  };

  // ==========================================
  // 8. INITIALIZATION
  // ==========================================

  window.addEventListener(
    "siteenvironmentchange",
    handleEnvironmentChange
  );

  console.info("[Media] Engine initialized.");

  // Read the current state if the environment
  // engine has already initialized.

  if (window.SiteEnvironment) {
    window.SiteMedia.refresh();
  }

})();
