
/*
 * Mehrdad Moshtaqi Website
 * Validation Utilities
 * Version: 1.0.0
 *
 * Shared validation helpers.
 *
 * Responsibilities:
 * - Validate primitive values.
 * - Validate plain objects and arrays.
 * - Validate JSON-compatible data.
 * - Validate identifiers, paths and URLs.
 * - Validate numeric ranges.
 * - Validate common application values.
 */

const DANGEROUS_KEYS = new Set([
  "__proto__",
  "prototype",
  "constructor"
]);

const IDENTIFIER_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9_-]*$/;

const LOCALE_PATTERN = /^[a-z]{2}(?:-[a-z]{2})?$/i;

const isDefined = (value) => {
  return value !== undefined && value !== null;
};

const isString = (value) => {
  return typeof value === "string";
};

const isNonEmptyString = (value) => {
  return (
    isString(value) &&
    value.trim().length > 0
  );
};

const isBoolean = (value) => {
  return typeof value === "boolean";
};

const isNumber = (value) => {
  return (
    typeof value === "number" &&
    Number.isFinite(value)
  );
};

const isInteger = (value) => {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    Number.isFinite(value)
  );
};

const isPositiveNumber = (value) => {
  return isNumber(value) && value > 0;
};

const isNonNegativeNumber = (value) => {
  return isNumber(value) && value >= 0;
};

const isPlainObject = (value) => {
  if (
    value === null ||
    typeof value !== "object"
  ) {
    return false;
  }

  const prototype = Object.getPrototypeOf(value);

  return (
    prototype === Object.prototype ||
    prototype === null
  );
};

const isArray = (value) => {
  return Array.isArray(value);
};

const isNonEmptyArray = (value) => {
  return (
    Array.isArray(value) &&
    value.length > 0
  );
};

const isValidIdentifier = (value) => {
  return (
    typeof value === "string" &&
    IDENTIFIER_PATTERN.test(value)
  );
};

const isValidLocale = (value) => {
  return (
    typeof value === "string" &&
    LOCALE_PATTERN.test(value)
  );
};

const isValidDirection = (value) => {
  return value === "ltr" || value === "rtl";
};

const isValidSeason = (value) => {
  return [
    "spring",
    "summer",
    "autumn",
    "winter"
  ].includes(value);
};

const isValidDayNight = (value) => {
  return [
    "day",
    "night",
    "unknown"
  ].includes(value);
};

const isValidThemePreference = (value) => {
  return [
    "auto",
    "light",
    "dark"
  ].includes(value);
};

const isValidMediaType = (value) => {
  return [
    "image",
    "audio",
    "video"
  ].includes(value);
};

/**
 * Checks whether a value is within a numeric range.
 *
 * @param {number} value
 * @param {number} minimum
 * @param {number} maximum
 * @returns {boolean}
 */
const isInRange = (value, minimum, maximum) => {
  return (
    isNumber(value) &&
    isNumber(minimum) &&
    isNumber(maximum) &&
    minimum <= maximum &&
    value >= minimum &&
    value <= maximum
  );
};

/**
 * Checks whether a value is a valid percentage.
 *
 * @param {number} value
 * @returns {boolean}
 */
const isPercentage = (value) => {
  return isInRange(value, 0, 100);
};

/**
 * Checks whether a string is a safe relative path.
 *
 * Rejects traversal segments, query strings,
 * fragments, backslashes and control characters.
 *
 * @param {string} value
 * @returns {boolean}
 */
const isSafeRelativePath = (value) => {
  if (
    typeof value !== "string" ||
    value.length === 0
  ) {
    return false;
  }

  if (
    value.startsWith("/") ||
    value.startsWith("\\") ||
    value.includes("\\") ||
    value.includes("?") ||
    value.includes("#") ||
    /[\u0000-\u001F\u007F]/.test(value)
  ) {
    return false;
  }

  const segments = value.split("/");

  return segments.every((segment) => {
    return (
      segment.length > 0 &&
      segment !== "." &&
      segment !== ".."
    );
  });
};

/**
 * Checks whether a URL is a valid HTTP(S) URL.
 *
 * @param {string} value
 * @returns {boolean}
 */
const isHttpUrl = (value) => {
  if (typeof value !== "string") {
    return false;
  }

  try {
    const url = new URL(value);

    return (
      url.protocol === "http:" ||
      url.protocol === "https:"
    );
  } catch {
    return false;
  }
};

/**
 * Checks whether a value is a valid MIME type.
 *
 * @param {string} value
 * @returns {boolean}
 */
const isMimeType = (value) => {
  return (
    typeof value === "string" &&
    /^[a-zA-Z0-9!#$&^_.+-]+\/[a-zA-Z0-9!#$&^_.+-]+$/.test(
      value
    )
  );
};

/**
 * Validates JSON-compatible data.
 *
 * Rejects:
 * - undefined
 * - functions
 * - symbols
 * - BigInt
 * - non-finite numbers
 * - circular references
 * - accessors
 * - symbol properties
 * - non-plain objects
 * - dangerous property names
 *
 * @param {*} value
 * @returns {boolean}
 */
const isJsonCompatible = (value) => {
  const ancestors = new WeakSet();

  const validate = (current) => {
    if (
      current === null ||
      typeof current === "string" ||
      typeof current === "boolean"
    ) {
      return true;
    }

    if (typeof current === "number") {
      return Number.isFinite(current);
    }

    if (
      typeof current !== "object" ||
      current === null
    ) {
      return false;
    }

    if (ancestors.has(current)) {
      return false;
    }

    const array = Array.isArray(current);

    if (!array && !isPlainObject(current)) {
      return false;
    }

    ancestors.add(current);

    try {
      const keys = Reflect.ownKeys(current);

      if (array) {
        for (const key of keys) {
          if (key === "length") {
            continue;
          }

          if (
            typeof key !== "string" ||
            !/^(0|[1-9]\d*)$/.test(key)
          ) {
            return false;
          }

          const descriptor =
            Object.getOwnPropertyDescriptor(current, key);

          if (
            !descriptor ||
            !Object.prototype.hasOwnProperty.call(
              descriptor,
              "value"
            )
          ) {
            return false;
          }

          if (!validate(descriptor.value)) {
            return false;
          }
        }

        return true;
      }

      for (const key of keys) {
        if (
          typeof key !== "string" ||
          DANGEROUS_KEYS.has(key)
        ) {
          return false;
        }

        const descriptor =
          Object.getOwnPropertyDescriptor(current, key);

        if (
          !descriptor ||
          !Object.prototype.hasOwnProperty.call(
            descriptor,
            "value"
          )
        ) {
          return false;
        }

        if (!validate(descriptor.value)) {
          return false;
        }
      }

      return true;
    } finally {
      ancestors.delete(current);
    }
  };

  try {
    return validate(value);
  } catch {
    return false;
  }
};

/**
 * Checks whether an object contains all required keys.
 *
 * @param {Object} object
 * @param {string[]} requiredKeys
 * @returns {boolean}
 */
const hasRequiredKeys = (object, requiredKeys) => {
  if (
    !isPlainObject(object) ||
    !Array.isArray(requiredKeys)
  ) {
    return false;
  }

  return requiredKeys.every((key) => {
    return (
      typeof key === "string" &&
      Object.prototype.hasOwnProperty.call(object, key)
    );
  });
};

/**
 * Checks whether an object contains only allowed keys.
 *
 * @param {Object} object
 * @param {string[]} allowedKeys
 * @returns {boolean}
 */
const hasOnlyAllowedKeys = (object, allowedKeys) => {
  if (
    !isPlainObject(object) ||
    !Array.isArray(allowedKeys)
  ) {
    return false;
  }

  const allowed = new Set(allowedKeys);

  return Object.keys(object).every((key) => {
    return allowed.has(key);
  });
};

/**
 * Checks whether a value is a valid date.
 *
 * @param {*} value
 * @returns {boolean}
 */
const isValidDate = (value) => {
  return (
    value instanceof Date &&
    Number.isFinite(value.getTime())
  );
};

/**
 * Checks whether a value is a valid timestamp in milliseconds.
 *
 * @param {*} value
 * @returns {boolean}
 */
const isValidTimestamp = (value) => {
  return (
    isNumber(value) &&
    Number.isFinite(new Date(value).getTime())
  );
};

/**
 * Checks whether a value is a valid ISO date string.
 *
 * @param {*} value
 * @returns {boolean}
 */
const isIsoDateString = (value) => {
  if (typeof value !== "string") {
    return false;
  }

  const date = new Date(value);

  return (
    Number.isFinite(date.getTime()) &&
    /^\d{4}-\d{2}-\d{2}(?:T.*)?$/.test(value) &&
    date.toISOString().startsWith(value.slice(0, 10))
  );
};

/**
 * Safely checks an array using a predicate.
 *
 * @param {*} value
 * @param {Function} predicate
 * @returns {boolean}
 */
const every = (value, predicate) => {
  if (
    !Array.isArray(value) ||
    typeof predicate !== "function"
  ) {
    return false;
  }

  try {
    return value.every(predicate);
  } catch {
    return false;
  }
};

/**
 * Safely checks whether at least one array item matches.
 *
 * @param {*} value
 * @param {Function} predicate
 * @returns {boolean}
 */
const some = (value, predicate) => {
  if (
    !Array.isArray(value) ||
    typeof predicate !== "function"
  ) {
    return false;
  }

  try {
    return value.some(predicate);
  } catch {
    return false;
  }
};

export {
  isDefined,
  isString,
  isNonEmptyString,
  isBoolean,
  isNumber,
  isInteger,
  isPositiveNumber,
  isNonNegativeNumber,
  isPlainObject,
  isArray,
  isNonEmptyArray,
  isValidIdentifier,
  isValidLocale,
  isValidDirection,
  isValidSeason,
  isValidDayNight,
  isValidThemePreference,
  isValidMediaType,
  isInRange,
  isPercentage,
  isSafeRelativePath,
  isHttpUrl,
  isMimeType,
  isJsonCompatible,
  hasRequiredKeys,
  hasOnlyAllowedKeys,
  isValidDate,
  isValidTimestamp,
  isIsoDateString,
  every,
  some
};

export default {
  isDefined,
  isString,
  isNonEmptyString,
  isBoolean,
  isNumber,
  isInteger,
  isPositiveNumber,
  isNonNegativeNumber,
  isPlainObject,
  isArray,
  isNonEmptyArray,
  isValidIdentifier,
  isValidLocale,
  isValidDirection,
  isValidSeason,
  isValidDayNight,
  isValidThemePreference,
  isValidMediaType,
  isInRange,
  isPercentage,
  isSafeRelativePath,
  isHttpUrl,
  isMimeType,
  isJsonCompatible,
  hasRequiredKeys,
  hasOnlyAllowedKeys,
  isValidDate,
  isValidTimestamp,
  isIsoDateString,
  every,
  some
};
