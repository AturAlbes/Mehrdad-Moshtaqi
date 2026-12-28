/*
 * Mehrdad Moshtaqi Website
 * Paths Configuration
 * Version: 1.1.0
 *
 * Provides centralized path definitions and path builders for the application.
 * Independent of hosting platform - uses /public/ prefix directly.
 *
 * Features:
 * - Root directory constants for content, media, fonts, brand, icons.
 * - Content path definitions for shared, fa, en, and seasons.
 * - API endpoint path definitions.
 * - Format-agnostic media path builder.
 * - Content path builder for language-specific content.
 * - Brand asset path builder.
 * - Icon path builder.
 * - Font path builder.
 * - Root-relative paths for consistent routing across pages.
 * - Platform-independent (no host-specific redirects required).
 */

export const ROOT = {
  content: "/content",
  media: "/public/media",
  fonts: "/public/fonts",
  brand: "/public/brand",
  icons: "/public/icons",
};

export const CONTENT = {
  shared: "/content/shared",
  siteConfig: "/content/shared/site-config.json",
  mediaManifest: "/content/shared/media-manifest.json",
  fa: "/content/fa",
  en: "/content/en",
  faSeasons: "/content/fa/seasons",
  enSeasons: "/content/en/seasons",
};

export const API = {
  base: "/api",
  media: "/api/media",
  seasons: "/api/seasons",
  settings: "/api/settings",
};

export const MEDIA_TYPES = {
  images: "images",
  videos: "videos",
  music: "music",
  sounds: "sounds",
};

export const SEASONS = {
  winter: "winter",
  spring: "spring",
  summer: "summer",
  autumn: "autumn",
};

export const THEMES = {
  day: "day",
  night: "night",
};

export const LANGUAGES = {
  fa: "fa",
  en: "en",
};

export const FONT_SCRIPTS = {
  persian: "persian",
  latin: "latin",
};

export const FONT_CATEGORIES = {
  primary: "primary",
  secondary: "secondary",
  decorative: "decorative",
};

export const BRAND_CATEGORIES = {
  logos: "logos",
  identity: "identity",
  guidelines: "guidelines",
};

export const ICON_CATEGORIES = {
  interface: "interface",
  categories: "categories",
  media: "media",
  social: "social",
  system: "system",
};

export function mediaPath(type, season, theme, name) {
  return `${ROOT.media}/${type}/${season}/${theme}/${name}`;
}

export function contentPath(language, category, name) {
  return `${ROOT.content}/${language}/${category}/${name}`;
}

export function seasonContentPath(language, season) {
  return `${ROOT.content}/${language}/seasons/${season}.json`;
}

export function brandPath(category, name) {
  return `${ROOT.brand}/${category}/${name}`;
}

export function iconPath(category, name) {
  return `${ROOT.icons}/${category}/${name}`;
}

export function fontPath(script, category, name) {
  return `${ROOT.fonts}/${script}/${category}/${name}`;
}

export function apiPath(endpoint) {
  return `${API.base}/${endpoint}`;
}
