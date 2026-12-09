




/*
  Mehrdad Moshtaqi Website
  Environment Engine
  Astronomical Seasons + Day/Night
  Northern Hemisphere
  Time reference: UTC
*/

(() => {
  "use strict";

  // ==========================================
  // 1. SETTINGS
  // ==========================================

  const API_URL =
    "https://aa.usno.navy.mil/api/seasons?year=";

  const THEME_STORAGE_KEY =
    "mehrdad-site-theme";

  const SEASON_EVENTS = {
    "3": "spring",
    "6": "summer",
    "9": "autumn",
    "12": "winter"
  };

  const VALID_THEMES = ["day", "night"];

  let astronomicalEvents = [];
  let currentSeason = null;
  let currentTheme = null;

  let seasonTimer = null;
  let isChecking = false;

  let systemThemeQuery = null;
  let manualTheme = null;

  // ==========================================
  // 2. EVENT SYSTEM
  // ==========================================

  function announceEnvironmentChange() {
    window.dispatchEvent(
      new CustomEvent("siteenvironmentchange", {
        detail: {
          season: currentSeason,
          theme: currentTheme,
          isManualTheme: manualTheme !== null,
          timestamp: new Date().toISOString()
        }
      })
    );
  }

  // ==========================================
  // 3. DAY AND NIGHT DETECTION
  // ==========================================

  function detectSystemTheme() {
    if (!window.matchMedia) {
      return "day";
    }

    return window.matchMedia(
      "(prefers-color-scheme: dark)"
    ).matches ? "night" : "day";
  }

  function loadManualTheme() {
    try {
      const saved = localStorage.getItem(
        THEME_STORAGE_KEY
      );

      return VALID_THEMES.includes(saved)
        ? saved
        : null;

    } catch (error) {
      return null;
    }
  }

  function applyTheme(theme, manual = false) {
    if (!VALID_THEMES.includes(theme)) {
      return;
    }

    const changed = currentTheme !== theme;

    currentTheme = theme;

    if (manual) {
      manualTheme = theme;

      try {
        localStorage.setItem(
          THEME_STORAGE_KEY,
          theme
        );
      } catch (error) {
        console.warn(
          "[Environment] Theme storage unavailable."
        );
      }
    }

    document.documentElement.dataset.theme = theme;

    document.documentElement.classList.toggle(
      "theme-day",
      theme === "day"
    );

    document.documentElement.classList.toggle(
      "theme-night",
      theme === "night"
    );

    if (changed) {
      announceEnvironmentChange();
    }
  }

  function initializeTheme() {
    manualTheme = loadManualTheme();

    const initialTheme =
      manualTheme || detectSystemTheme();

    applyTheme(initialTheme);
  }

  function handleSystemThemeChange(event) {
    if (manualTheme !== null) {
      return;
    }

    applyTheme(
      event.matches ? "night" : "day"
    );
  }

  function initializeSystemThemeListener() {
    if (!window.matchMedia) {
      return;
    }

    systemThemeQuery = window.matchMedia(
      "(prefers-color-scheme: dark)"
    );

    if (systemThemeQuery.addEventListener) {
      systemThemeQuery.addEventListener(
        "change",
        handleSystemThemeChange
      );
    } else {
      systemThemeQuery.addListener(
        handleSystemThemeChange
      );
    }
  }

  function setManualTheme(theme) {
    if (!VALID_THEMES.includes(theme)) {
      return;
    }

    applyTheme(theme, true);
  }

  function resetThemeToSystem() {
    manualTheme = null;

    try {
      localStorage.removeItem(
        THEME_STORAGE_KEY
      );
    } catch (error) {
      console.warn(
        "[Environment] Could not clear saved theme."
      );
    }

    applyTheme(detectSystemTheme());
  }

  // ==========================================
  // 4. ASTRONOMICAL DATA
  // ==========================================

  async function loadAstronomicalYear(year) {
    const response = await fetch(
      API_URL + year + "&tz=0",
      { cache: "no-cache" }
    );

    if (!response.ok) {
      throw new Error(
        "Could not load astronomical data for " + year
      );
    }

    const result = await response.json();

    if (
      result.error ||
      !Array.isArray(result.data)
    ) {
      throw new Error(
        "Invalid astronomical response for " + year
      );
    }

    return result.data
      .filter(item => {
        return (
          (
            item.phenom === "Equinox" ||
            item.phenom === "Solstice"
          ) &&
          SEASON_EVENTS[String(item.month)]
        );
      })
      .map(item => {
        const match = String(item.time).match(
          /^(\d{1,2}):(\d{2})(?::(\d{2}(?:\.\d+)?))?/
        );

        if (!match) {
          throw new Error(
            "Invalid astronomical time."
          );
        }

        const hour = Number(match[1]);
        const minute = Number(match[2]);
        const second = Number(match[3] || 0);

        return {
          season:
            SEASON_EVENTS[String(item.month)],

          year: Number(item.year),
          month: Number(item.month),
          day: Number(item.day),

          timestamp: Date.UTC(
            Number(item.year),
            Number(item.month) - 1,
            Number(item.day),
            hour,
            minute,
            second
          )
        };
      });
  }

  async function refreshAstronomicalEvents() {
    const year = new Date().getUTCFullYear();

    const results = await Promise.all([
      loadAstronomicalYear(year - 1),
      loadAstronomicalYear(year),
      loadAstronomicalYear(year + 1)
    ]);

    const newEvents = results
      .flat()
      .sort((a, b) => a.timestamp - b.timestamp);

    if (newEvents.length < 8) {
      throw new Error(
        "Not enough astronomical events."
      );
    }

    astronomicalEvents = newEvents;

    console.info(
      "[Environment] Astronomical data updated:",
      year - 1,
      year,
      year + 1
    );
  }

  // ==========================================
  // 5. CURRENT SEASON
  // ==========================================

  function findCurrentSeason(now = Date.now()) {
    const previousEvents = astronomicalEvents.filter(
      event => event.timestamp <= now
    );

    if (previousEvents.length === 0) {
      return null;
    }

    return previousEvents[
      previousEvents.length - 1
    ].season;
  }

  function findNextSeasonEvent(now = Date.now()) {
    return astronomicalEvents.find(
      event => event.timestamp > now
    ) || null;
  }

  function updateCurrentSeason(season) {
    if (!season || season === currentSeason) {
      return;
    }

    const previousSeason = currentSeason;

    currentSeason = season;

    console.info(
      "[Environment] Season changed:",
      previousSeason,
      "→",
      currentSeason
    );

    announceEnvironmentChange();
  }

  // ==========================================
  // 6. AUTOMATIC SEASON CHECKING
  // ==========================================

  function scheduleNextSeasonCheck() {
    clearTimeout(seasonTimer);

    const nextEvent = findNextSeasonEvent();

    if (!nextEvent) {
      seasonTimer = setTimeout(
        checkEnvironment,
        60000
      );

      return;
    }

    const delay = Math.max(
      1000,
      nextEvent.timestamp - Date.now() + 1000
    );

    seasonTimer = setTimeout(
      checkEnvironment,
      delay
    );
  }

  async function checkEnvironment() {
    if (isChecking) {
      return;
    }

    isChecking = true;

    try {
      const year = new Date().getUTCFullYear();

      const hasCurrentYearData =
        astronomicalEvents.some(
          event => event.year === year
        );

      const hasNextYearData =
        astronomicalEvents.some(
          event => event.year === year + 1
        );

      // Check both current and next year.
      // Refresh when either year is missing.

      if (
        !hasCurrentYearData ||
        !hasNextYearData
      ) {
        await refreshAstronomicalEvents();
      }

      updateCurrentSeason(
        findCurrentSeason()
      );

      scheduleNextSeasonCheck();

    } catch (error) {
      console.error(
        "[Environment] Season error:",
        error
      );

      clearTimeout(seasonTimer);

      seasonTimer = setTimeout(
        checkEnvironment,
        60000
      );

    } finally {
      isChecking = false;
    }
  }

  // ==========================================
  // 7. RECOVERY AFTER SLEEP OR TAB SWITCH
  // ==========================================

  function recoverEnvironment() {
    if (document.visibilityState === "visible") {
      checkEnvironment();

      if (manualTheme === null) {
        applyTheme(detectSystemTheme());
      }
    }
  }

  document.addEventListener(
    "visibilitychange",
    recoverEnvironment
  );

  window.addEventListener(
    "focus",
    recoverEnvironment
  );

  // ==========================================
  // 8. PUBLIC API
  // ==========================================

  window.SiteEnvironment = {
    getState() {
      return {
        season: currentSeason,
        theme: currentTheme,
        isManualTheme: manualTheme !== null
      };
    },

    setTheme(theme) {
      setManualTheme(theme);
    },

    resetTheme() {
      resetThemeToSystem();
    },

    refresh() {
      return checkEnvironment();
    },

    getNextSeasonEvent() {
      return findNextSeasonEvent();
    }
  };

  // ==========================================
  // 9. INITIALIZATION
  // ==========================================

  initializeTheme();

  initializeSystemThemeListener();

  checkEnvironment();

  console.info(
    "[Environment] Engine initialized."
  );

})();
