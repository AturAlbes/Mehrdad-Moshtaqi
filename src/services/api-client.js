/*
 * Mehrdad Moshtaqi Website
 * API Client
 * Version: 1.0.0
 *
 * Provides centralized HTTP communication with the backend.
 * Handles timeouts, exponential backoff retries, JSON parsing, and caching.
 *
 * Features:
 * - Automatic API base URL resolution from environment config.
 * - GET requests with optional query parameters.
 * - JSON response parsing with validation.
 * - Configurable timeout per request.
 * - Exponential backoff retry strategy for network failures.
 * - Request cancellation via AbortSignal.
 * - Integration with Cache Service via getCached.
 * - Structured error reporting to Error Handler.
 * - Safe null returns instead of thrown exceptions.
 */

import { APP_CONFIG } from "../config/app-config.js";
import { getApiBaseUrl } from "../config/environment-config.js";
import { reportError } from "../core/error-handler.js";
import { joinPaths, encodeQueryParams } from "../utilities/format-utils.js";
import { getOrFetch } from "./cache-service.js";

const ERROR_SOURCE = "api-client";

function isAbsoluteUrl(url) {
  return typeof url === "string" && (url.startsWith("http://") || url.startsWith("https://"));
}

function buildFullUrl(url, params) {
  let fullUrl;
  if (isAbsoluteUrl(url)) {
    fullUrl = url;
  } else {
    fullUrl = joinPaths(getApiBaseUrl(), url);
  }

  if (params && typeof params === "object") {
    const queryString = encodeQueryParams(params);
    if (queryString) {
      const separator = fullUrl.includes("?") ? "&" : "?";
      fullUrl = `${fullUrl}${separator}${queryString}`;
    }
  }

  return fullUrl;
}

function delay(milliseconds) {
  return new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });
}

function computeRetryDelay(attempt) {
  const baseDelay = APP_CONFIG.api.retryDelay;
  return baseDelay * Math.pow(2, attempt);
}

function buildHeaders(extraHeaders) {
  const headers = {
    "Content-Type": "application/json",
  };
  if (extraHeaders && typeof extraHeaders === "object") {
    Object.assign(headers, extraHeaders);
  }
  return headers;
}

function reportApiError(message, code, details, error) {
  reportError({
    level: "network",
    source: ERROR_SOURCE,
    message,
    code,
    details,
    error,
  });
}

async function performRequest(url, options) {
  const timeout = options.timeout || APP_CONFIG.api.timeout;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeout);

  const externalSignal = options.signal;
  if (externalSignal) {
    externalSignal.addEventListener("abort", () => controller.abort(), { once: true });
  }

  try {
    const response = await fetch(url, {
      method: options.method || "GET",
      headers: buildHeaders(options.headers),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      const error = new Error(`HTTP ${response.status}`);
      error.name = "HttpError";
      error.status = response.status;
      throw error;
    }

    return response;
  } catch (error) {
    clearTimeout(timeoutId);
    throw error;
  }
}

async function requestWithRetry(url, options) {
  const maxAttempts = APP_CONFIG.api.retryAttempts + 1;
  let lastError = null;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      return await performRequest(url, options);
    } catch (error) {
      lastError = error;

      if (error.name === "AbortError") {
        break;
      }

      if (attempt < maxAttempts - 1) {
        const waitTime = computeRetryDelay(attempt);
        await delay(waitTime);
      }
    }
  }

  throw lastError;
}

function classifyError(error) {
  if (!error) {
    return "API_UNKNOWN_ERROR";
  }
  if (error.name === "AbortError") {
    return "API_TIMEOUT";
  }
  if (error.name === "HttpError") {
    if (error.status >= 400 && error.status < 500) {
      return "API_CLIENT_ERROR";
    }
    if (error.status >= 500) {
      return "API_SERVER_ERROR";
    }
    return "API_HTTP_ERROR";
  }
  if (error.name === "TypeError") {
    return "API_NETWORK_ERROR";
  }
  return "API_UNKNOWN_ERROR";
}

export async function get(url, options) {
  const opts = options || {};
  const fullUrl = buildFullUrl(url, opts.params);

  try {
    const response = await requestWithRetry(fullUrl, {
      method: "GET",
      headers: opts.headers,
      timeout: opts.timeout,
      signal: opts.signal,
    });
    return response;
  } catch (error) {
    const code = classifyError(error);
    reportApiError(
      `GET request failed: ${fullUrl}`,
      code,
      { url: fullUrl, code },
      error
    );
    return null;
  }
}

export async function getJson(url, options) {
  const response = await get(url, options);

  if (!response) {
    return null;
  }

  try {
    const data = await response.json();
    return data;
  } catch (error) {
    reportApiError(
      `Invalid JSON response from: ${url}`,
      "API_INVALID_JSON",
      { url },
      error
    );
    return null;
  }
}

export async function getCached(url, cacheKey, ttlSeconds, options) {
  return getOrFetch(
    cacheKey,
    () => getJson(url, options),
    ttlSeconds
  );
}
