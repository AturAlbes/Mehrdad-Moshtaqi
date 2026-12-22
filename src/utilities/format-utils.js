/*
 * Mehrdad Moshtaqi Website
 * Format Utilities
 * Version: 1.0.0
 *
 * Provides safe and consistent formatting utilities.
 *
 * Features:
 * - Number formatting.
 * - Decimal formatting.
 * - Percentage formatting.
 * - Currency formatting.
 * - Date and time formatting.
 * - Relative time formatting.
 * - File size formatting.
 * - Duration formatting.
 * - Text normalization.
 * - Safe string formatting.
 */

const DEFAULT_LOCALE = "fa-IR";

const DEFAULT_NUMBER_OPTIONS = Object.freeze({
  maximumFractionDigits: 2,
});

const getLocale = (locale = DEFAULT_LOCALE) => {
  if (typeof locale !== "string" || !locale.trim()) {
    return DEFAULT_LOCALE;
  }

  return locale.trim();
};

const getValidNumber = (value) => {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value)
  ) {
    return null;
  }

  return value;
};

const getValidDate = (value) => {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime())
      ? null
      : value;
  }

  if (
    typeof value === "number" &&
    Number.isFinite(value)
  ) {
    const date = new Date(value);

    return Number.isNaN(date.getTime())
      ? null
      : date;
  }

  if (typeof value === "string" && value.trim()) {
    const date = new Date(value);

    return Number.isNaN(date.getTime())
      ? null
      : date;
  }

  return null;
};

const createNumberFormatter = (
  locale = DEFAULT_LOCALE,
  options = {}
) => {
  try {
    return new Intl.NumberFormat(
      getLocale(locale),
      {
        ...DEFAULT_NUMBER_OPTIONS,
        ...options,
      }
    );
  } catch {
    return new Intl.NumberFormat(
      DEFAULT_LOCALE,
      DEFAULT_NUMBER_OPTIONS
    );
  }
};

export const formatNumber = (
  value,
  options = {},
  locale = DEFAULT_LOCALE
) => {
  const number = getValidNumber(value);

  if (number === null) {
    return "";
  }

  return createNumberFormatter(
    locale,
    options
  ).format(number);
};

export const formatInteger = (
  value,
  locale = DEFAULT_LOCALE
) => {
  const number = getValidNumber(value);

  if (number === null) {
    return "";
  }

  return createNumberFormatter(
    locale,
    {
      maximumFractionDigits: 0,
    }
  ).format(Math.round(number));
};

export const formatDecimal = (
  value,
  maximumFractionDigits = 2,
  locale = DEFAULT_LOCALE
) => {
  const number = getValidNumber(value);

  if (
    number === null ||
    !Number.isInteger(maximumFractionDigits) ||
    maximumFractionDigits < 0 ||
    maximumFractionDigits > 20
  ) {
    return "";
  }

  return createNumberFormatter(
    locale,
    {
      minimumFractionDigits: 0,
      maximumFractionDigits,
    }
  ).format(number);
};

export const formatPercentage = (
  value,
  maximumFractionDigits = 0,
  locale = DEFAULT_LOCALE
) => {
  const number = getValidNumber(value);

  if (
    number === null ||
    !Number.isInteger(maximumFractionDigits) ||
    maximumFractionDigits < 0 ||
    maximumFractionDigits > 20
  ) {
    return "";
  }

  return createNumberFormatter(
    locale,
    {
      style: "percent",
      maximumFractionDigits,
    }
  ).format(number);
};

export const formatCurrency = (
  value,
  currency = "IRR",
  locale = DEFAULT_LOCALE,
  options = {}
) => {
  const number = getValidNumber(value);

  if (
    number === null ||
    typeof currency !== "string" ||
    !/^[A-Z]{3}$/.test(currency)
  ) {
    return "";
  }

  try {
    return new Intl.NumberFormat(
      getLocale(locale),
      {
        style: "currency",
        currency,
        ...options,
      }
    ).format(number);
  } catch {
    return "";
  }
};

export const formatDate = (
  value,
  options = {},
  locale = DEFAULT_LOCALE
) => {
  const date = getValidDate(value);

  if (!date) {
    return "";
  }

  try {
    return new Intl.DateTimeFormat(
      getLocale(locale),
      options
    ).format(date);
  } catch {
    return "";
  }
};

export const formatTime = (
  value,
  options = {},
  locale = DEFAULT_LOCALE
) => {
  const date = getValidDate(value);

  if (!date) {
    return "";
  }

  try {
    return new Intl.DateTimeFormat(
      getLocale(locale),
      {
        hour: "2-digit",
        minute: "2-digit",
        ...options,
      }
    ).format(date);
  } catch {
    return "";
  }
};

export const formatDateTime = (
  value,
  options = {},
  locale = DEFAULT_LOCALE
) => {
  const date = getValidDate(value);

  if (!date) {
    return "";
  }

  try {
    return new Intl.DateTimeFormat(
      getLocale(locale),
      {
        year: "numeric",
        month: "long",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        ...options,
      }
    ).format(date);
  } catch {
    return "";
  }
};

export const formatRelativeTime = (
  value,
  baseDate = new Date(),
  locale = DEFAULT_LOCALE,
  options = {}
) => {
  const date = getValidDate(value);
  const base = getValidDate(baseDate);

  if (!date || !base) {
    return "";
  }

  const differenceInSeconds = Math.round(
    (date.getTime() - base.getTime()) / 1000
  );

  const units = [
    ["year", 31536000],
    ["month", 2592000],
    ["week", 604800],
    ["day", 86400],
    ["hour", 3600],
    ["minute", 60],
    ["second", 1],
  ];

  let selectedUnit = "second";
  let selectedValue = differenceInSeconds;

  for (const [unit, seconds] of units) {
    if (Math.abs(differenceInSeconds) >= seconds) {
      selectedUnit = unit;
      selectedValue = Math.round(
        differenceInSeconds / seconds
      );
      break;
    }
  }

  try {
    return new Intl.RelativeTimeFormat(
      getLocale(locale),
      {
        numeric: "auto",
        ...options,
      }
    ).format(selectedValue, selectedUnit);
  } catch {
    return "";
  }
};

export const formatFileSize = (
  bytes,
  maximumFractionDigits = 2,
  locale = DEFAULT_LOCALE
) => {
  const value = getValidNumber(bytes);

  if (
    value === null ||
    value < 0 ||
    !Number.isInteger(maximumFractionDigits) ||
    maximumFractionDigits < 0 ||
    maximumFractionDigits > 10
  ) {
    return "";
  }

  if (value === 0) {
    return `0 B`;
  }

  const units = [
    "B",
    "KB",
    "MB",
    "GB",
    "TB",
    "PB",
  ];

  const exponent = Math.min(
    Math.floor(Math.log(value) / Math.log(1024)),
    units.length - 1
  );

  const formattedValue =
    value / Math.pow(1024, exponent);

  return `${formatDecimal(
    formattedValue,
    maximumFractionDigits,
    locale
  )} ${units[exponent]}`;
};

export const formatDuration = (
  seconds,
  options = {}
) => {
  const value = getValidNumber(seconds);

  if (value === null || value < 0) {
    return "";
  }

  const {
    showHours = true,
    padMinutes = true,
    padSeconds = true,
  } = options;

  const totalSeconds = Math.floor(value);

  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor(
    (totalSeconds % 3600) / 60
  );
  const remainingSeconds = totalSeconds % 60;

  const formattedHours = String(hours);
  const formattedMinutes = padMinutes
    ? String(minutes).padStart(2, "0")
    : String(minutes);

  const formattedSeconds = padSeconds
    ? String(remainingSeconds).padStart(2, "0")
    : String(remainingSeconds);

  if (showHours && hours > 0) {
    return [
      formattedHours,
      formattedMinutes,
      formattedSeconds,
    ].join(":");
  }

  return [
    formattedMinutes,
    formattedSeconds,
  ].join(":");
};

export const normalizeWhitespace = (value) => {
  if (typeof value !== "string") {
    return "";
  }

  return value
    .replace(/\s+/g, " ")
    .trim();
};

export const normalizeText = (
  value,
  options = {}
) => {
  if (typeof value !== "string") {
    return "";
  }

  const {
    trim = true,
    collapseWhitespace = true,
    normalizeUnicode = true,
  } = options;

  let result = value;

  if (normalizeUnicode) {
    result = result.normalize("NFC");
  }

  if (collapseWhitespace) {
    result = result.replace(/\s+/g, " ");
  }

  if (trim) {
    result = result.trim();
  }

  return result;
};

export const truncateText = (
  value,
  maxLength,
  suffix = "…"
) => {
  if (
    typeof value !== "string" ||
    !Number.isInteger(maxLength) ||
    maxLength < 0 ||
    typeof suffix !== "string"
  ) {
    return "";
  }

  if (value.length <= maxLength) {
    return value;
  }

  if (maxLength <= suffix.length) {
    return suffix.slice(0, maxLength);
  }

  return (
    value.slice(0, maxLength - suffix.length) +
    suffix
  );
};

export const capitalizeFirst = (value) => {
  if (typeof value !== "string" || !value) {
    return "";
  }

  return value.charAt(0).toUpperCase() +
    value.slice(1);
};

export const toTitleCase = (value, locale = DEFAULT_LOCALE) => {
  if (typeof value !== "string") {
    return "";
  }

  const normalized = normalizeWhitespace(value);

  if (!normalized) {
    return "";
  }

  return normalized.replace(
    /(^|[\s-])(\p{L})/gu,
    (match, separator, letter) =>
      separator + letter.toLocaleUpperCase(
        getLocale(locale)
      )
  );
};

export const escapeHtml = (value) => {
  if (typeof value !== "string") {
    return "";
  }

  const replacements = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  };

  return value.replace(
    /[&<>"']/g,
    (character) => replacements[character]
  );
};

export const formatPhoneNumber = (
  value,
  options = {}
) => {
  if (typeof value !== "string") {
    return "";
  }

  const {
    countryCode = "",
    separator = " ",
  } = options;

  const digits = value.replace(/\D/g, "");

  if (!digits) {
    return "";
  }

  if (
    countryCode &&
    typeof countryCode === "string"
  ) {
    const normalizedCode = countryCode.replace(
      /\D/g,
      ""
    );

    if (
      normalizedCode &&
      !digits.startsWith(normalizedCode)
    ) {
      return `+${normalizedCode}${separator}${digits}`;
    }
  }

  return digits;
};

export const formatList = (
  values,
  locale = DEFAULT_LOCALE,
  options = {}
) => {
  if (!Array.isArray(values)) {
    return "";
  }

  try {
    return new Intl.ListFormat(
      getLocale(locale),
      {
        style: "long",
        type: "conjunction",
        ...options,
      }
    ).format(values);
  } catch {
    return "";
  }
};

export const formatCompactNumber = (
  value,
  maximumFractionDigits = 1,
  locale = DEFAULT_LOCALE
) => {
  const number = getValidNumber(value);

  if (
    number === null ||
    !Number.isInteger(maximumFractionDigits) ||
    maximumFractionDigits < 0 ||
    maximumFractionDigits > 20
  ) {
    return "";
  }

  return createNumberFormatter(
    locale,
    {
      notation: "compact",
      maximumFractionDigits,
    }
  ).format(number);
};

export const formatOrdinal = (
  value,
  locale = DEFAULT_LOCALE
) => {
  const number = getValidNumber(value);

  if (number === null) {
    return "";
  }

  try {
    return new Intl.NumberFormat(
      getLocale(locale),
      {
        style: "ordinal",
      }
    ).format(number);
  } catch {
    return formatInteger(number, locale);
  }
};

export const formatBoolean = (
  value,
  locale = DEFAULT_LOCALE
) => {
  if (typeof value !== "boolean") {
    return "";
  }

  const normalizedLocale = getLocale(locale);

  const translations = {
    "fa": {
      true: "بله",
      false: "خیر",
    },
    "fa-IR": {
      true: "بله",
      false: "خیر",
    },
    "en": {
      true: "Yes",
      false: "No",
    },
    "en-US": {
      true: "Yes",
      false: "No",
    },
  };

  const translation =
    translations[normalizedLocale] ||
    translations[
      normalizedLocale.split("-")[0]
    ];

  if (!translation) {
    return value ? "Yes" : "No";
  }

  return value
    ? translation.true
    : translation.false;
};

export const formatInitials = (
  value,
  maximumCharacters = 2
) => {
  if (
    typeof value !== "string" ||
    !Number.isInteger(maximumCharacters) ||
    maximumCharacters < 1
  ) {
    return "";
  }

  const words = normalizeWhitespace(value)
    .split(" ")
    .filter(Boolean);

  return words
    .slice(0, maximumCharacters)
    .map((word) => Array.from(word)[0] || "")
    .join("")
    .toLocaleUpperCase();
};

export const formatSlug = (value) => {
  if (typeof value !== "string") {
    return "";
  }

  return value
    .normalize("NFKC")
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "");
};

export const formatBytes = formatFileSize;

export const formatTimeDuration = formatDuration;

export default Object.freeze({
  formatNumber,
  formatInteger,
  formatDecimal,
  formatPercentage,
  formatCurrency,
  formatDate,
  formatTime,
  formatDateTime,
  formatRelativeTime,
  formatFileSize,
  formatDuration,
  normalizeWhitespace,
  normalizeText,
  truncateText,
  capitalizeFirst,
  toTitleCase,
  escapeHtml,
  formatPhoneNumber,
  formatList,
  formatCompactNumber,
  formatOrdinal,
  formatBoolean,
  formatInitials,
  formatSlug,
  formatBytes,
  formatTimeDuration,
});
