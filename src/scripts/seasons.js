



/*
  Mehrdad Moshtaqi Website
  Astronomical Season Engine
  Northern Hemisphere
  Time reference: UTC
*/

(() => {
  "use strict";

  const API_URL = "https://aa.usno.navy.mil/api/seasons?year=";

  const SEASON_BY_EVENT = {
    "3": "spring",
    "6": "summer",
    "9": "autumn",
    "12": "winter"
  };

  let events = [];
  let currentSeason = null;
  let timer = null;
  let checking = false;

  async function loadYear(year) {
    const response = await fetch(API_URL + year);

    if (!response.ok) {
      throw new Error("Astronomical data unavailable");
    }

    const result = await response.json();

    if (result.error || !Array.isArray(result.data)) {
      throw new Error("Invalid astronomical data");
    }

    return result.data
      .filter(item =>
        (item.phenom === "Equinox" ||
         item.phenom === "Solstice") &&
        SEASON_BY_EVENT[String(item.month)]
      )
      .map(item => {
        const [hour, minute] = item.time.split(":").map(Number);

        return {
          season: SEASON_BY_EVENT[String(item.month)],
          year: Number(item.year),
          month: Number(item.month),
          day: Number(item.day),
          timestamp: Date.UTC(
            Number(item.year),
            Number(item.month) - 1,
            Number(item.day),
            hour,
            minute
          )
        };
      });
  }

  async function refreshEvents() {
    const year = new Date().getUTCFullYear();

    const results = await Promise.all([
      loadYear(year - 1),
      loadYear(year),
      loadYear(year + 1)
    ]);

    events = results.flat().sort(
      (a, b) => a.timestamp - b.timestamp
    );

    if (events.length < 8) {
      throw new Error("Insufficient seasonal events");
    }
  }

  function findCurrentSeason(now = Date.now()) {
    const previousEvents = events.filter(
      event => event.timestamp <= now
    );

    if (!previousEvents.length) {
      return null;
    }

    return previousEvents[previousEvents.length - 1].season;
  }

  function findNextEvent(now = Date.now()) {
    return events.find(event => event.timestamp > now) || null;
  }

  function announceSeason(season) {
    if (!season || season === currentSeason) {
      return;
    }

    const previousSeason = currentSeason;
    currentSeason = season;

    window.dispatchEvent(
      new CustomEvent("seasonchange", {
        detail: {
          season,
          previousSeason,
          changedAt: new Date().toISOString()
        }
      })
    );

    console.info(
      "[Season Engine] Current season:",
      season
    );
  }

  function scheduleNextCheck() {
    clearTimeout(timer);

    const nextEvent = findNextEvent();

    if (!nextEvent) {
      timer = setTimeout(checkSeason, 60000);
      return;
    }

    const delay = Math.max(
      1000,
      nextEvent.timestamp - Date.now() + 1000
    );

    timer = setTimeout(checkSeason, delay);
  }

  async function checkSeason() {
    if (checking) return;

    checking = true;

    try {
      const now = new Date();
      const year = now.getUTCFullYear();

      const hasCurrentYear = events.some(
        event => event.year === year
      );

      if (!hasCurrentYear || !events.length) {
        await refreshEvents();
      }

      announceSeason(findCurrentSeason());

      scheduleNextCheck();

    } catch (error) {
      console.error(
        "[Season Engine] Error:",
        error
      );

      timer = setTimeout(checkSeason, 60000);

    } finally {
      checking = false;
    }
  }

  function recoverFromSleep() {
    if (document.visibilityState === "visible") {
      checkSeason();
    }
  }

  document.addEventListener(
    "visibilitychange",
    recoverFromSleep
  );

  window.addEventListener(
    "focus",
    recoverFromSleep
  );

  window.SeasonEngine = {
    start: checkSeason,

    getCurrentSeason: () => currentSeason,

    getNextEvent: () => findNextEvent(),

    refresh: refreshEvents
  };

  checkSeason();

})();
