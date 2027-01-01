/*
 * Mehrdad Moshtaqi Website
 * Home Feature
 * Version: 1.0.0
 *
 * Coordinates the Home page feature. Loads content and calls
 * all section renderers from the Home Controller.
 *
 * Features:
 * - Entry point for the Home page.
 * - Reads active language and environment from state.
 * - Loads home content once.
 * - Renders hero, icons, carousel, and switchers.
 * - Tracks the rendered root element for cleanup.
 * - Safe handling when content or sections are missing.
 * - Clean destroy that removes the rendered DOM.
 */

import {
  loadContent,
  renderHero,
  renderIcons,
  renderCarousel,
  renderSwitchers,
  getActiveLanguage,
  getActiveEnv,
} from "./home-controller.js";

let renderedRoot = null;
let initialized = false;

export async function init(container) {
  if (initialized) {
    return renderedRoot;
  }

  if (!container || typeof container.appendChild !== "function") {
    return null;
  }

  const language = getActiveLanguage();
  const env = getActiveEnv();

  const data = await loadContent(language);
  if (!data) {
    return null;
  }

  const root = document.createElement("div");
  root.className = "home-page";

  await renderHero(root, data, env);
  renderIcons(root, data);
  await renderCarousel(root, data, env);
  renderSwitchers(root);

  container.appendChild(root);

  renderedRoot = root;
  initialized = true;

  return root;
}

export function destroy() {
  if (renderedRoot && renderedRoot.parentNode) {
    renderedRoot.parentNode.removeChild(renderedRoot);
  }
  renderedRoot = null;
  initialized = false;
}

export function isInitialized() {
  return initialized;
}
