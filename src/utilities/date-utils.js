/*
 * Mehrdad Moshtaqi Website
 * Date Utilities
 * Version: 1.0.1
 *
 * Provides date and time calculation utilities.
 *
 * Features:
 * - Date validation and conversion.
 * - Date comparison.
 * - Date arithmetic.
 * - Start and end of day.
 * - Date boundaries.
 * - Time difference calculations.
 * - ISO date handling.
 * - Calendar helpers.
 * - Timezone-safe date parts.
 */

const isValidDate = (value) => {
  return (
    value instanceof Date &&
    !Number.isNaN(value.getTime())
  );
};

const toDate = (value) => {
  if (isValidDate(value)) {
    return new Date(value.getTime());
  }

  if (
    typeof value === "number" &&
    Number.isFinite(value)
  ) {
    const date = new Date(value);

    return isValidDate(date) ? date : null;
  }

  if (typeof value === "string" && value.trim()) {
    const date = new Date(value);

    return isValidDate(date) ? date : null;
  }

  return null;
};

const padNumber = (value, length = 2) => {
  return String(value).padStart(length, "0");
};

const getDateParts = (date, timeZone) => {
  const options = {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  };

  if (timeZone) {
    options.timeZone = timeZone;
  }

  const parts = new Intl.DateTimeFormat(
    "en-CA",
    options
  ).formatToParts(date);

  const result = {};

  for (const part of parts) {
    if (
      part.type === "year" ||
      part.type === "month" ||
      part.type === "day"
    ) {
      result[part.type] = Number(part.value);
    }
  }

  return result;
};

const getTimeParts = (date, timeZone) => {
  const options = {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  };

  if (timeZone) {
    options.timeZone = timeZone;
  }

  const parts = new Intl.DateTimeFormat(
    "en-GB",
    options
  ).formatToParts(date);

  const result = {};

  for (const part of parts) {
    if (
      part.type === "hour" ||
      part.type === "minute" ||
      part.type === "second"
    ) {
      result[part.type] = Number(part.value);
    }
  }

  return result;
};

const getTimezoneOffsetMinutes = (date, timeZone) => {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(date);

  const values = {};

  for (const part of parts) {
    if (part.type !== "literal") {
      values[part.type] = Number(part.value);
    }
  }

  const localAsUTC = Date.UTC(
    values.year,
    values.month - 1,
    values.day,
    values.hour,
    values.minute,
    values.second
  );

  return (localAsUTC - date.getTime()) / 60000;
};

export const isDate = (value) => {
  return isValidDate(value);
};

export const parseDate = (value) => {
  return toDate(value);
};

export const toTimestamp = (value) => {
  const date = toDate(value);

  return date ? date.getTime() : null;
};

export const toISOString = (value) => {
  const date = toDate(value);

  return date ? date.toISOString() : null;
};

export const toISODate = (value, timeZone) => {
  const date = toDate(value);

  if (!date) {
    return null;
  }

  try {
    const parts = getDateParts(date, timeZone);

    if (
      !parts.year ||
      !parts.month ||
      !parts.day
    ) {
      return null;
    }

    return [
      padNumber(parts.year, 4),
      padNumber(parts.month),
      padNumber(parts.day),
    ].join("-");
  } catch {
    return null;
  }
};

export const compareDates = (first, second) => {
  const firstDate = toDate(first);
  const secondDate = toDate(second);

  if (!firstDate || !secondDate) {
    return null;
  }

  const difference =
    firstDate.getTime() - secondDate.getTime();

  if (difference < 0) {
    return -1;
  }

  if (difference > 0) {
    return 1;
  }

  return 0;
};

export const isSameDate = (
  first,
  second,
  timeZone
) => {
  const firstDate = toDate(first);
  const secondDate = toDate(second);

  if (!firstDate || !secondDate) {
    return false;
  }

  try {
    const firstParts = getDateParts(
      firstDate,
      timeZone
    );

    const secondParts = getDateParts(
      secondDate,
      timeZone
    );

    return (
      firstParts.year === secondParts.year &&
      firstParts.month === secondParts.month &&
      firstParts.day === secondParts.day
    );
  } catch {
    return false;
  }
};

export const isBefore = (first, second) => {
  return compareDates(first, second) === -1;
};

export const isAfter = (first, second) => {
  return compareDates(first, second) === 1;
};

export const isBetween = (
  value,
  start,
  end,
  inclusive = true
) => {
  const date = toDate(value);
  const startDate = toDate(start);
  const endDate = toDate(end);

  if (!date || !startDate || !endDate) {
    return false;
  }

  if (startDate.getTime() > endDate.getTime()) {
    return false;
  }

  const timestamp = date.getTime();

  if (inclusive) {
    return (
      timestamp >= startDate.getTime() &&
      timestamp <= endDate.getTime()
    );
  }

  return (
    timestamp > startDate.getTime() &&
    timestamp < endDate.getTime()
  );
};

/**
 * Returns the first moment of the day in the given time zone.
 *
 * If timeZone is not provided, uses the local time zone.
 * If timeZone is provided, returns the UTC instant that
 * corresponds to 00:00:00 in that time zone.
 */
export const startOfDay = (
  value,
  timeZone
) => {
  const date = toDate(value);

  if (!date) {
    return null;
  }

  if (!timeZone) {
    const result = new Date(date.getTime());
    result.setHours(0, 0, 0, 0);
    return result;
  }

  try {
    const parts = getDateParts(date, timeZone);

    const localMidnightAsUTC = Date.UTC(
      parts.year,
      parts.month - 1,
      parts.day,
      0,
      0,
      0,
      0
    );

    const offsetMinutes = getTimezoneOffsetMinutes(
      date,
      timeZone
    );

    return new Date(
      localMidnightAsUTC - offsetMinutes * 60000
    );
  } catch {
    return null;
  }
};

/**
 * Returns the last moment of the day in the given time zone.
 *
 * If timeZone is not provided, uses the local time zone.
 * If timeZone is provided, returns the UTC instant that
 * corresponds to 23:59:59.999 in that time zone.
 */
export const endOfDay = (
  value,
  timeZone
) => {
  const start = startOfDay(value, timeZone);

  if (!start) {
    return null;
  }

  if (!timeZone) {
    start.setHours(23, 59, 59, 999);
    return start;
  }

  const parts = getDateParts(start, timeZone);

  const localEndAsUTC = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    23,
    59,
    59,
    999
  );

  const offsetMinutes = getTimezoneOffsetMinutes(
    start,
    timeZone
  );

  return new Date(
    localEndAsUTC - offsetMinutes * 60000
  );
};

export const addMilliseconds = (value, amount) => {
  const date = toDate(value);

  if (
    !date ||
    typeof amount !== "number" ||
    !Number.isFinite(amount)
  ) {
    return null;
  }

  const result = new Date(
    date.getTime() + amount
  );

  return isValidDate(result) ? result : null;
};

export const addSeconds = (value, amount) => {
  if (
    typeof amount !== "number" ||
    !Number.isFinite(amount)
  ) {
    return null;
  }

  return addMilliseconds(value, amount * 1000);
};

export const addMinutes = (value, amount) => {
  if (
    typeof amount !== "number" ||
    !Number.isFinite(amount)
  ) {
    return null;
  }

  return addMilliseconds(value, amount * 60000);
};

export const addHours = (value, amount) => {
  if (
    typeof amount !== "number" ||
    !Number.isFinite(amount)
  ) {
    return null;
  }

  return addMilliseconds(value, amount * 3600000);
};

export const addDays = (value, amount) => {
  const date = toDate(value);

  if (
    !date ||
    !Number.isInteger(amount)
  ) {
    return null;
  }

  date.setDate(date.getDate() + amount);

  return isValidDate(date) ? date : null;
};

export const addWeeks = (value, amount) => {
  if (!Number.isInteger(amount)) {
    return null;
  }

  return addDays(value, amount * 7);
};

export const addMonths = (value, amount) => {
  const date = toDate(value);

  if (
    !date ||
    !Number.isInteger(amount)
  ) {
    return null;
  }

  const originalDay = date.getDate();

  date.setDate(1);
  date.setMonth(date.getMonth() + amount);

  const lastDay = new Date(
    date.getFullYear(),
    date.getMonth() + 1,
    0
  ).getDate();

  date.setDate(Math.min(originalDay, lastDay));

  return isValidDate(date) ? date : null;
};

export const addYears = (value, amount) => {
  const date = toDate(value);

  if (
    !date ||
    !Number.isInteger(amount)
  ) {
    return null;
  }

  const originalMonth = date.getMonth();
  const originalDay = date.getDate();

  date.setDate(1);
  date.setFullYear(date.getFullYear() + amount);
  date.setMonth(originalMonth);

  const lastDay = new Date(
    date.getFullYear(),
    originalMonth + 1,
    0
  ).getDate();

  date.setDate(Math.min(originalDay, lastDay));

  return isValidDate(date) ? date : null;
};

export const differenceInMilliseconds = (
  first,
  second
) => {
  const firstDate = toDate(first);
  const secondDate = toDate(second);

  if (!firstDate || !secondDate) {
    return null;
  }

  return firstDate.getTime() - secondDate.getTime();
};

export const differenceInSeconds = (
  first,
  second
) => {
  const difference = differenceInMilliseconds(
    first,
    second
  );

  return difference === null
    ? null
    : Math.trunc(difference / 1000);
};

export const differenceInMinutes = (
  first,
  second
) => {
  const difference = differenceInMilliseconds(
    first,
    second
  );

  return difference === null
    ? null
    : Math.trunc(difference / 60000);
};

export const differenceInHours = (
  first,
  second
) => {
  const difference = differenceInMilliseconds(
    first,
    second
  );

  return difference === null
    ? null
    : Math.trunc(difference / 3600000);
};

export const differenceInDays = (
  first,
  second
) => {
  const difference = differenceInMilliseconds(
    first,
    second
  );

  if (difference === null) {
    return null;
  }

  return Math.round(difference / 86400000);
};

export const getDayOfWeek = (
  value,
  timeZone
) => {
  const date = toDate(value);

  if (!date) {
    return null;
  }

  try {
    const weekday = new Intl.DateTimeFormat(
      "en-US",
      {
        weekday: "short",
        timeZone,
      }
    ).format(date);

    const days = {
      Sun: 0,
      Mon: 1,
      Tue: 2,
      Wed: 3,
      Thu: 4,
      Fri: 5,
      Sat: 6,
    };

    return days[weekday] ?? null;
  } catch {
    return null;
  }
};

export const getDayOfMonth = (value, timeZone) => {
  const date = toDate(value);

  if (!date) {
    return null;
  }

  try {
    return getDateParts(date, timeZone).day ?? null;
  } catch {
    return null;
  }
};

export const getMonth = (value, timeZone) => {
  const date = toDate(value);

  if (!date) {
    return null;
  }

  try {
    return getDateParts(date, timeZone).month ?? null;
  } catch {
    return null;
  }
};

export const getYear = (value, timeZone) => {
  const date = toDate(value);

  if (!date) {
    return null;
  }

  try {
    return getDateParts(date, timeZone).year ?? null;
  } catch {
    return null;
  }
};

export const getDaysInMonth = (
  year,
  month
) => {
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    month < 1 ||
    month > 12
  ) {
    return null;
  }

  return new Date(
    year,
    month,
    0
  ).getDate();
};

export const isLeapYear = (year) => {
  if (!Number.isInteger(year)) {
    return false;
  }

  return (
    year % 4 === 0 &&
    (year % 100 !== 0 || year % 400 === 0)
  );
};

export const getQuarter = (value, timeZone) => {
  const month = getMonth(value, timeZone);

  if (month === null) {
    return null;
  }

  return Math.ceil(month / 3);
};

export const getWeekOfYear = (
  value,
  timeZone
) => {
  const date = toDate(value);

  if (!date) {
    return null;
  }

  try {
    const parts = getDateParts(date, timeZone);

    const target = new Date(
      Date.UTC(
        parts.year,
        parts.month - 1,
        parts.day
      )
    );

    const dayNumber = target.getUTCDay() || 7;

    target.setUTCDate(
      target.getUTCDate() + 4 - dayNumber
    );

    const yearStart = new Date(
      Date.UTC(target.getUTCFullYear(), 0, 1)
    );

    return Math.ceil(
      (
        (target.getTime() - yearStart.getTime()) /
        86400000 +
        1
      ) / 7
    );
  } catch {
    return null;
  }
};

export const getDateRange = (
  start,
  end,
  options = {}
) => {
  const startDate = toDate(start);
  const endDate = toDate(end);

  if (
    !startDate ||
    !endDate ||
    startDate.getTime() > endDate.getTime()
  ) {
    return [];
  }

  const {
    step = 1,
    unit = "day",
    includeEnd = true,
    maximumItems = 10000,
  } = options;

  if (
    !Number.isInteger(step) ||
    step <= 0 ||
    !Number.isInteger(maximumItems) ||
    maximumItems < 1
  ) {
    return [];
  }

  const addFunctions = {
    day: addDays,
    week: addWeeks,
    month: addMonths,
    year: addYears,
  };

  const add = addFunctions[unit];

  if (!add) {
    return [];
  }

  const result = [];
  let current = startDate;

  while (
    current.getTime() < endDate.getTime() ||
    (
      includeEnd &&
      current.getTime() === endDate.getTime()
    )
  ) {
    if (result.length >= maximumItems) {
      return [];
    }

    result.push(new Date(current.getTime()));

    const next = add(current, step);

    if (
      !next ||
      next.getTime() <= current.getTime()
    ) {
      return [];
    }

    current = next;
  }

  return result;
};

export const getUTCDateParts = (value) => {
  const date = toDate(value);

  if (!date) {
    return null;
  }

  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
    hours: date.getUTCHours(),
    minutes: date.getUTCMinutes(),
    seconds: date.getUTCSeconds(),
    milliseconds: date.getUTCMilliseconds(),
  };
};

export const getDatePartsLocal = (value) => {
  const date = toDate(value);

  if (!date) {
    return null;
  }

  return {
    year: date.getFullYear(),
    month: date.getMonth() + 1,
    day: date.getDate(),
    hours: date.getHours(),
    minutes: date.getMinutes(),
    seconds: date.getSeconds(),
    milliseconds: date.getMilliseconds(),
  };
};

export const getTimezoneOffset = (value = new Date()) => {
  const date = toDate(value);

  return date
    ? date.getTimezoneOffset()
    : null;
};

export const isToday = (value, timeZone) => {
  return isSameDate(
    value,
    new Date(),
    timeZone
  );
};

export const isYesterday = (value, timeZone) => {
  const now = timeZone
    ? startOfDay(new Date(), timeZone)
    : new Date();

  if (!now) {
    return false;
  }

  const yesterday = addDays(now, -1);

  return yesterday
    ? isSameDate(value, yesterday, timeZone)
    : false;
};

export const isTomorrow = (value, timeZone) => {
  const now = timeZone
    ? startOfDay(new Date(), timeZone)
    : new Date();

  if (!now) {
    return false;
  }

  const tomorrow = addDays(now, 1);

  return tomorrow
    ? isSameDate(value, tomorrow, timeZone)
    : false;
};

export const getAge = (birthDate, referenceDate = new Date()) => {
  const birth = toDate(birthDate);
  const reference = toDate(referenceDate);

  if (
    !birth ||
    !reference ||
    birth.getTime() > reference.getTime()
  ) {
    return null;
  }

  let age =
    reference.getFullYear() -
    birth.getFullYear();

  const monthDifference =
    reference.getMonth() -
    birth.getMonth();

  if (
    monthDifference < 0 ||
    (
      monthDifference === 0 &&
      reference.getDate() < birth.getDate()
    )
  ) {
    age -= 1;
  }

  return age;
};

export const getUnixTimestamp = (value) => {
  const timestamp = toTimestamp(value);

  return timestamp === null
    ? null
    : Math.floor(timestamp / 1000);
};

export const fromUnixTimestamp = (seconds) => {
  if (
    typeof seconds !== "number" ||
    !Number.isFinite(seconds)
  ) {
    return null;
  }

  return toDate(seconds * 1000);
};

export const getDateKey = (value, timeZone) => {
  return toISODate(value, timeZone);
};

export default Object.freeze({
  isDate,
  parseDate,
  toTimestamp,
  toISOString,
  toISODate,
  compareDates,
  isSameDate,
  isBefore,
  isAfter,
  isBetween,
  startOfDay,
  endOfDay,
  addMilliseconds,
  addSeconds,
  addMinutes,
  addHours,
  addDays,
  addWeeks,
  addMonths,
  addYears,
  differenceInMilliseconds,
  differenceInSeconds,
  differenceInMinutes,
  differenceInHours,
  differenceInDays,
  getDayOfWeek,
  getDayOfMonth,
  getMonth,
  getYear,
  getDaysInMonth,
  isLeapYear,
  getQuarter,
  getWeekOfYear,
  getDateRange,
  getTimeParts: (value) => {
    const date = toDate(value);

    if (!date) {
      return null;
    }

    return {
      hours: date.getHours(),
      minutes: date.getMinutes(),
      seconds: date.getSeconds(),
      milliseconds: date.getMilliseconds(),
    };
  },
  getUTCDateParts,
  getDatePartsLocal,
  getTimezoneOffset,
  isToday,
  isYesterday,
  isTomorrow,
  getAge,
  getUnixTimestamp,
  fromUnixTimestamp,
  getDateKey,
});
