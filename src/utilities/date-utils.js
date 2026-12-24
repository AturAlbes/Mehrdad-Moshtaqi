/*
 * Mehrdad Moshtaqi Website
 * Date Utilities
 * Version: 1.0.0
 *
 * Provides pure date and time utility functions for the application.
 * All functions are stateless and side-effect free.
 *
 * Features:
 * - Current time retrieval with mockability.
 * - Unix timestamp conversion (seconds and milliseconds).
 * - Date arithmetic (add/subtract seconds and milliseconds).
 * - Date difference calculation.
 * - Date validity checks.
 * - Past/future/same-day checks.
 * - UTC and local time conversion.
 * - Timezone offset retrieval.
 * - Intl-based date formatting for Persian and English.
 * - Relative time formatting.
 */

const MILLISECONDS_PER_SECOND = 1000;

export function now() {
  return new Date();
}

export function toUnixTimestamp(date) {
  if (!isValidDate(date)) {
    return null;
  }
  return Math.floor(date.getTime() / MILLISECONDS_PER_SECOND);
}

export function fromUnixTimestamp(seconds) {
  if (typeof seconds !== "number" || !Number.isFinite(seconds)) {
    return null;
  }
  return new Date(seconds * MILLISECONDS_PER_SECOND);
}

export function toMilliseconds(seconds) {
  if (typeof seconds !== "number" || !Number.isFinite(seconds)) {
    return null;
  }
  return seconds * MILLISECONDS_PER_SECOND;
}

export function toSeconds(milliseconds) {
  if (typeof milliseconds !== "number" || !Number.isFinite(milliseconds)) {
    return null;
  }
  return Math.floor(milliseconds / MILLISECONDS_PER_SECOND);
}

export function differenceInMilliseconds(dateA, dateB) {
  if (!isValidDate(dateA) || !isValidDate(dateB)) {
    return null;
  }
  return dateA.getTime() - dateB.getTime();
}

export function differenceInSeconds(dateA, dateB) {
  const ms = differenceInMilliseconds(dateA, dateB);
  if (ms === null) {
    return null;
  }
  return Math.floor(ms / MILLISECONDS_PER_SECOND);
}

export function addMilliseconds(date, milliseconds) {
  if (!isValidDate(date) || typeof milliseconds !== "number" || !Number.isFinite(milliseconds)) {
    return null;
  }
  return new Date(date.getTime() + milliseconds);
}

export function addSeconds(date, seconds) {
  if (!isValidDate(date) || typeof seconds !== "number" || !Number.isFinite(seconds)) {
    return null;
  }
  return addMilliseconds(date, seconds * MILLISECONDS_PER_SECOND);
}

export function isValidDate(value) {
  if (!(value instanceof Date)) {
    return false;
  }
  return !Number.isNaN(value.getTime());
}

export function isPast(date) {
  if (!isValidDate(date)) {
    return false;
  }
  return date.getTime() < Date.now();
}

export function isFuture(date) {
  if (!isValidDate(date)) {
    return false;
  }
  return date.getTime() > Date.now();
}

export function isSameDay(dateA, dateB) {
  if (!isValidDate(dateA) || !isValidDate(dateB)) {
    return false;
  }
  return (
    dateA.getFullYear() === dateB.getFullYear() &&
    dateA.getMonth() === dateB.getMonth() &&
    dateA.getDate() === dateB.getDate()
  );
}

export function toUTC(date) {
  if (!isValidDate(date)) {
    return null;
  }
  return new Date(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate(),
    date.getUTCHours(),
    date.getUTCMinutes(),
    date.getUTCSeconds(),
    date.getUTCMilliseconds()
  );
}

export function toLocal(date) {
  if (!isValidDate(date)) {
    return null;
  }
  return new Date(date.getTime());
}

export function getTimezoneOffsetMinutes() {
  return new Date().getTimezoneOffset();
}

function buildLocale(language) {
  if (language === "fa") {
    return "fa-IR";
  }
  if (language === "en") {
    return "en";
  }
  return "en";
}

export function formatDateShort(date, language) {
  if (!isValidDate(date)) {
    return null;
  }
  try {
    return new Intl.DateTimeFormat(buildLocale(language), {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(date);
  } catch (error) {
    return null;
  }
}

export function formatDateLong(date, language) {
  if (!isValidDate(date)) {
    return null;
  }
  try {
    return new Intl.DateTimeFormat(buildLocale(language), {
      year: "numeric",
      month: "long",
      day: "numeric",
    }).format(date);
  } catch (error) {
    return null;
  }
}

export function formatDateTime(date, language) {
  if (!isValidDate(date)) {
    return null;
  }
  try {
    return new Intl.DateTimeFormat(buildLocale(language), {
      year: "numeric",
      month: "long",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(date);
  } catch (error) {
    return null;
  }
}

export function formatDateISO(date) {
  if (!isValidDate(date)) {
    return null;
  }
  return date.toISOString();
}

export function formatRelative(date, language) {
  if (!isValidDate(date)) {
    return null;
  }
  try {
    const locale = buildLocale(language);
    const nowDate = new Date();
    const diffSeconds = Math.round((date.getTime() - nowDate.getTime()) / MILLISECONDS_PER_SECOND);
    const formatter = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });

    const absSeconds = Math.abs(diffSeconds);

    if (absSeconds < 60) {
      return formatter.format(diffSeconds, "second");
    }
    if (absSeconds < 3600) {
      return formatter.format(Math.round(diffSeconds / 60), "minute");
    }
    if (absSeconds < 86400) {
      return formatter.format(Math.round(diffSeconds / 3600), "hour");
    }
    if (absSeconds < 2592000) {
      return formatter.format(Math.round(diffSeconds / 86400), "day");
    }
    if (absSeconds < 31536000) {
      return formatter.format(Math.round(diffSeconds / 2592000), "month");
    }
    return formatter.format(Math.round(diffSeconds / 31536000), "year");
  } catch (error) {
    return null;
  }
}
