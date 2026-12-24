
/*
 * Mehrdad Moshtaqi Website
 * Astronomical Clock
 * Version: 1.0.0
 *
 * Provides pure astronomical season calculation utilities based on
 * USNO astronomical event data. No API access, no caching, no side effects.
 *
 * Features:
 * - Season determination for any given date based on astronomical events.
 * - Next season change time calculation.
 * - Astronomical events sorting.
 * - Nearest astronomical event lookup.
 * - Season event extraction from USNO data.
 * - Event normalization from USNO API format to internal format.
 * - Validation of USNO event data structure.
 * - Hemisphere-aware event interpretation (northern hemisphere).
 */

const SEASON_ORDER = ["winter", "spring", "summer", "autumn"];

const EVENT_NAME_TO_SEASON = {
  "Vernal Equinox": "spring",
  "Summer Solstice": "summer",
  "Autumnal Equinox": "autumn",
  "Winter Solstice": "winter",
};

const MILLISECONDS_PER_SECOND = 1000;

function isValidEvent(event) {
  return (
    event &&
    typeof event === "object" &&
    typeof event.season === "string" &&
    SEASON_ORDER.includes(event.season) &&
    typeof event.timestamp === "number" &&
    Number.isFinite(event.timestamp)
  );
}

function parseUsnoTime(timeString) {
  if (typeof timeString !== "string") {
    return null;
  }
  const parts = timeString.split(":");
  if (parts.length < 2) {
    return null;
  }
  const hours = parseInt(parts[0], 10);
  const minutes = parseInt(parts[1], 10);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) {
    return null;
  }
  return { hours, minutes };
}

export function normalizeUsnoEvent(usnoEvent) {
  if (!usnoEvent || typeof usnoEvent !== "object") {
    return null;
  }

  const phenom = usnoEvent.phenom;
  if (typeof phenom !== "string") {
    return null;
  }

  const season = EVENT_NAME_TO_SEASON[phenom];
  if (!season) {
    return null;
  }

  const year = usnoEvent.year;
  const month = usnoEvent.month;
  const day = usnoEvent.day;

  if (
    typeof year !== "number" ||
    typeof month !== "number" ||
    typeof day !== "number"
  ) {
    return null;
  }

  const timeParts = parseUsnoTime(usnoEvent.time);
  if (!timeParts) {
    return null;
  }

  const utcDate = new Date(
    Date.UTC(year, month - 1, day, timeParts.hours, timeParts.minutes, 0, 0)
  );

  if (Number.isNaN(utcDate.getTime())) {
    return null;
  }

  return {
    season,
    timestamp: Math.floor(utcDate.getTime() / MILLISECONDS_PER_SECOND),
    year,
    month,
    day,
    hours: timeParts.hours,
    minutes: timeParts.minutes,
    source: phenom,
  };
}

export function normalizeUsnoResponse(usnoResponse) {
  if (!usnoResponse || typeof usnoResponse !== "object") {
    return [];
  }

  const data = usnoResponse.data;
  if (!Array.isArray(data)) {
    return [];
  }

  const normalized = [];
  for (const rawEvent of data) {
    const event = normalizeUsnoEvent(rawEvent);
    if (event) {
      normalized.push(event);
    }
  }

  normalized.sort((a, b) => a.timestamp - b.timestamp);
  return normalized;
}

export function getSeasonEvents(normalizedEvents) {
  if (!Array.isArray(normalizedEvents)) {
    return [];
  }
  return normalizedEvents.filter(isValidEvent);
}

export function getSeasonForTimestamp(timestampSeconds, normalizedEvents) {
  if (typeof timestampSeconds !== "number" || !Number.isFinite(timestampSeconds)) {
    return null;
  }

  const events = getSeasonEvents(normalizedEvents);
  if (events.length === 0) {
    return null;
  }

  let currentSeason = null;
  for (const event of events) {
    if (event.timestamp <= timestampSeconds) {
      currentSeason = event.season;
    } else {
      break;
    }
  }

  return currentSeason;
}

export function getSeasonForDate(date, normalizedEvents) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
    return null;
  }
  const timestampSeconds = Math.floor(date.getTime() / MILLISECONDS_PER_SECOND);
  return getSeasonForTimestamp(timestampSeconds, normalizedEvents);
}

export function getNextSeasonChange(timestampSeconds, normalizedEvents) {
  if (typeof timestampSeconds !== "number" || !Number.isFinite(timestampSeconds)) {
    return null;
  }

  const events = getSeasonEvents(normalizedEvents);
  if (events.length === 0) {
    return null;
  }

  for (const event of events) {
    if (event.timestamp > timestampSeconds) {
      return event;
    }
  }

  return null;
}

export function getNextSeasonChangeForDate(date, normalizedEvents) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
    return null;
  }
  const timestampSeconds = Math.floor(date.getTime() / MILLISECONDS_PER_SECOND);
  return getNextSeasonChange(timestampSeconds, normalizedEvents);
}

export function findNearestEvent(timestampSeconds, normalizedEvents) {
  if (typeof timestampSeconds !== "number" || !Number.isFinite(timestampSeconds)) {
    return null;
  }

  const events = getSeasonEvents(normalizedEvents);
  if (events.length === 0) {
    return null;
  }

  let nearest = null;
  let smallestDifference = Infinity;

  for (const event of events) {
    const difference = Math.abs(event.timestamp - timestampSeconds);
    if (difference < smallestDifference) {
      smallestDifference = difference;
      nearest = event;
    }
  }

  return nearest;
}

export function getEventsForYear(year, normalizedEvents) {
  if (typeof year !== "number" || !Number.isFinite(year)) {
    return [];
  }

  const events = getSeasonEvents(normalizedEvents);
  return events.filter((event) => event.year === year);
}

export function hasCompleteYearData(year, normalizedEvents) {
  if (typeof year !== "number" || !Number.isFinite(year)) {
    return false;
  }

  const yearEvents = getEventsForYear(year, normalizedEvents);
  if (yearEvents.length < 4) {
    return false;
  }

  const foundSeasons = new Set(yearEvents.map((event) => event.season));
  return SEASON_ORDER.every((season) => foundSeasons.has(season));
}

export function getSeasonOrder() {
  return SEASON_ORDER.slice();
}

export function getSeasonFromEventName(phenom) {
  if (typeof phenom !== "string") {
    return null;
  }
  return EVENT_NAME_TO_SEASON[phenom] || null;
}
