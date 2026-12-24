/*
 * Mehrdad Moshtaqi Website
 * Environment Configuration
 * Version: 1.0.0
 *
 * Provides runtime environment detection and environment-specific settings.
 * Supports three environments: development, preview, and production.
 *
 * Features:
 * - Automatic environment detection from hostname and query parameters.
 * - Environment-specific API base URL configuration.
 * - Debug mode toggle with query parameter override in preview.
 * - Error reporting flag per environment.
 * - Analytics flag per environment.
 * - Helper functions for environment checks.
 * - Safe fallback to production when hostname is unknown.
 */

const PRODUCTION_HOSTNAME = "mehrdadmoshtaqi.pages.dev";
const PREVIEW_HOSTNAME_SUFFIX = ".pages.dev";
const DEBUG_QUERY_PARAM = "debug";

const ENVIRONMENTS = {
  DEVELOPMENT: "development",
  PREVIEW: "preview",
  PRODUCTION: "production",
};

function detectEnvironmentName() {
  if (typeof window === "undefined" || !window.location) {
    return ENVIRONMENTS.PRODUCTION;
  }

  const hostname = window.location.hostname;

  if (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "0.0.0.0"
  ) {
    return ENVIRONMENTS.DEVELOPMENT;
  }

  if (hostname === PRODUCTION_HOSTNAME) {
    return ENVIRONMENTS.PRODUCTION;
  }

  if (hostname.endsWith(PREVIEW_HOSTNAME_SUFFIX)) {
    return ENVIRONMENTS.PREVIEW;
  }

  return ENVIRONMENTS.PRODUCTION;
}

function hasDebugQueryParam() {
  if (typeof window === "undefined" || !window.location) {
    return false;
  }

  const params = new URLSearchParams(window.location.search);
  return params.get(DEBUG_QUERY_PARAM) === "1";
}

function buildEnvironmentConfig(name) {
  const isDevelopment = name === ENVIRONMENTS.DEVELOPMENT;
  const isPreview = name === ENVIRONMENTS.PREVIEW;
  const isProduction = name === ENVIRONMENTS.PRODUCTION;

  const debug = isDevelopment || (isPreview && hasDebugQueryParam());

  return {
    name,
    isDevelopment,
    isPreview,
    isProduction,
    apiBaseUrl: `https://${PRODUCTION_HOSTNAME}`,
    debug,
    analytics: isProduction,
    errorReporting: isProduction,
  };
}

const detectedName = detectEnvironmentName();

export const ENVIRONMENT_CONFIG = buildEnvironmentConfig(detectedName);

export function getEnvironmentName() {
  return ENVIRONMENT_CONFIG.name;
}

export function isDevelopment() {
  return ENVIRONMENT_CONFIG.isDevelopment;
}

export function isPreview() {
  return ENVIRONMENT_CONFIG.isPreview;
}

export function isProduction() {
  return ENVIRONMENT_CONFIG.isProduction;
}

export function isDebugEnabled() {
  return ENVIRONMENT_CONFIG.debug;
}

export function getApiBaseUrl() {
  return ENVIRONMENT_CONFIG.apiBaseUrl;
}

export function isAnalyticsEnabled() {
  return ENVIRONMENT_CONFIG.analytics;
}

export function isErrorReportingEnabled() {
  return ENVIRONMENT_CONFIG.errorReporting;
}

export function getEnvironmentConstants() {
  return { ...ENVIRONMENTS };
}
