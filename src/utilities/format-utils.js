/*
 * Mehrdad Moshtaqi Website
 * Format Utilities
 * Version: 1.0.0
 *
 * Provides pure formatting and transformation utilities for the application.
 * All functions are stateless and side-effect free.
 *
 * Features:
 * - URL query parameter encoding and decoding.
 * - Path joining without duplicate slashes.
 * - URL normalization.
 * - Text truncation with customizable suffix.
 * - Whitespace normalization preserving Persian half-spaces.
 * - Text capitalization.
 * - Empty text detection.
 * - HTML escaping and stripping for XSS safety.
 * - Log sanitization for safe debugging output.
 * - Number formatting for Persian and English.
 * - Byte size formatting (KB, MB, GB).
 * - Percentage formatting.
 * - Case conversion (camel, kebab, snake, pascal).
 */

const HTML_ESCAPE_MAP = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

const BYTE_UNITS = ["B", "KB", "MB", "GB", "TB"];

const PERSIAN_HALF_SPACE = "\u200C";
const ZERO_WIDTH_NON_JOINER = "\u200C";
const ZERO_WIDTH_JOINER = "\u200D";
const BYTE_UNIT_BASE = 1024;

export function encodeQueryParams(params) {
  if (!params || typeof params !== "object") {
    return "";
  }
  const parts = [];
  for (const key of Object.keys(params)) {
    const value = params[key];
    if (value === null || value === undefined) {
      continue;
    }
    parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`);
  }
  return parts.join("&");
}

export function decodeQueryParams(queryString) {
  if (typeof queryString !== "string" || queryString.length === 0) {
    return {};
  }
  const cleaned = queryString.startsWith("?") ? queryString.slice(1) : queryString;
  if (cleaned.length === 0) {
    return {};
  }
  const result = {};
  const pairs = cleaned.split("&");
  for (const pair of pairs) {
    if (pair.length === 0) {
      continue;
    }
    const [rawKey, rawValue] = pair.split("=");
    if (!rawKey) {
      continue;
    }
    const key = decodeURIComponent(rawKey);
    const value = rawValue === undefined ? "" : decodeURIComponent(rawValue);
    result[key] = value;
  }
  return result;
}

export function joinPaths(...parts) {
  const validParts = parts.filter((part) => typeof part === "string" && part.length > 0);
  if (validParts.length === 0) {
    return "";
  }
  const joined = validParts
    .map((part, index) => {
      if (index === 0) {
        return part.replace(/\/+$/, "");
      }
      return part.replace(/^\/+/, "").replace(/\/+$/, "");
    })
    .filter((part) => part.length > 0)
    .join("/");
  return joined;
}

export function normalizeUrl(url) {
  if (typeof url !== "string" || url.length === 0) {
    return "";
  }
  const trimmed = url.trim();
  const withoutDuplicateSlashes = trimmed.replace(/([^:]\/)\/+/g, "$1");
  return withoutDuplicateSlashes;
}

export function truncate(text, maxLength, suffix) {
  if (typeof text !== "string") {
    return "";
  }
  if (typeof maxLength !== "number" || maxLength <= 0) {
    return "";
  }
  const finalSuffix = typeof suffix === "string" ? suffix : "...";
  if (text.length <= maxLength) {
    return text;
  }
  const cutLength = Math.max(0, maxLength - finalSuffix.length);
  return text.slice(0, cutLength) + finalSuffix;
}

export function normalizeWhitespace(text) {
  if (typeof text !== "string") {
    return "";
  }
  let result = text.replace(/[\t\n\r]+/g, " ");
  result = result.replace(/ {2,}/g, " ");
  result = result.trim();
  return result;
}

export function capitalize(text) {
  if (typeof text !== "string" || text.length === 0) {
    return "";
  }
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function isEmpty(text) {
  if (typeof text !== "string") {
    return true;
  }
  return text.trim().length === 0;
}

export function escapeHtml(text) {
  if (typeof text !== "string") {
    return "";
  }
  return text.replace(/[&<>"']/g, (char) => HTML_ESCAPE_MAP[char] || char);
}

export function stripHtml(html) {
  if (typeof html !== "string") {
    return "";
  }
  return html.replace(/<[^>]*>/g, "");
}

export function sanitizeForLog(value) {
  if (value === null || value === undefined) {
    return value;
  }
  if (typeof value === "string") {
    return escapeHtml(value);
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return value;
  }
  if (value instanceof Error) {
    return {
      name: value.name,
      message: escapeHtml(value.message),
    };
  }
  if (Array.isArray(value)) {
    return value.map(sanitizeForLog);
  }
  if (typeof value === "object") {
    const result = {};
    for (const key of Object.keys(value)) {
      result[key] = sanitizeForLog(value[key]);
    }
    return result;
  }
  return String(value);
}

export function formatNumber(number, language) {
  if (typeof number !== "number" || !Number.isFinite(number)) {
    return "";
  }
  try {
    const locale = language === "fa" ? "fa-IR" : "en";
    return new Intl.NumberFormat(locale).format(number);
  } catch (error) {
    return String(number);
  }
}

export function formatBytes(bytes) {
  if (typeof bytes !== "number" || !Number.isFinite(bytes) || bytes < 0) {
    return "";
  }
  if (bytes === 0) {
    return "0 B";
  }
  let unitIndex = 0;
  let value = bytes;
  while (value >= BYTE_UNIT_BASE && unitIndex < BYTE_UNITS.length - 1) {
    value /= BYTE_UNIT_BASE;
    unitIndex += 1;
  }
  const rounded = unitIndex === 0 ? Math.round(value) : Math.round(value * 100) / 100;
  return `${rounded} ${BYTE_UNITS[unitIndex]}`;
}

export function formatPercentage(value, decimals) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return "";
  }
  const places = typeof decimals === "number" && decimals >= 0 ? decimals : 0;
  return `${value.toFixed(places)}%`;
}

function splitWords(text) {
  return text
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[_\-\s]+/g, " ")
    .trim()
    .split(" ")
    .filter((word) => word.length > 0);
}

export function toCamelCase(text) {
  if (typeof text !== "string" || text.length === 0) {
    return "";
  }
  const words = splitWords(text);
  if (words.length === 0) {
    return "";
  }
  return words
    .map((word, index) => {
      const lower = word.toLowerCase();
      if (index === 0) {
        return lower;
      }
      return capitalize(lower);
    })
    .join("");
}

export function toKebabCase(text) {
  if (typeof text !== "string" || text.length === 0) {
    return "";
  }
  return splitWords(text)
    .map((word) => word.toLowerCase())
    .join("-");
}

export function toSnakeCase(text) {
  if (typeof text !== "string" || text.length === 0) {
    return "";
  }
  return splitWords(text)
    .map((word) => word.toLowerCase())
    .join("_");
}

export function toPascalCase(text) {
  if (typeof text !== "string" || text.length === 0) {
    return "";
  }
  return splitWords(text)
    .map((word) => capitalize(word.toLowerCase()))
    .join("");
}
