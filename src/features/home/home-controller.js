/*
 * Mehrdad Moshtaqi Website
 * Home Controller
 * Version: 1.1.0
 *
 * Provides rendering helpers for the Home page sections.
 * All data is loaded from content files and engines. No hardcoded content.
 *
 * Features:
 * - Loads home content from language-specific JSON files via cache.
 * - Renders the hero section with image and video from Image/Video Engine.
 * - Renders the icons section if icons exist.
 * - Renders the carousel with category image and video slides.
 * - Renders theme and language switchers.
 * - Uses cached content requests to avoid duplicate fetches.
 * - Safe null handling when content is unavailable.
 */

import { getCached } from "../../services/api-client.js";
import { getState } from "../../core/state-manager.js";
import { prepareImage } from "../../engines/image/image-engine.js";
import { load as loadVideo } from "../../engines/video/video-engine.js";
import { createImageElement } from "../../components/media/image.js";
import { createVideoElement } from "../../components/media/video.js";
import { createIcon } from "../../components/shared/ui.js";
import { createCarousel } from "../../components/carousel/carousel.js";
import {
  createLanguageSwitcher,
  createThemeSwitcher,
} from "../../components/navigation/switchers.js";

const CONTENT_TTL_SECONDS = 3600;

export function getActiveLanguage() {
  return getState("language.current") || "fa";
}

export function getActiveEnv() {
  return {
    season: getState("environment.season") || "winter",
    theme: getState("environment.theme") || "day",
  };
}

export async function loadContent(language) {
  const lang = language || getActiveLanguage();
  const url = `/content/${lang}/pages/home.json`;
  const cacheKey = `home-content-${lang}`;

  const data = await getCached(url, cacheKey, CONTENT_TTL_SECONDS);
  if (!data || typeof data !== "object") {
    return null;
  }
  return data;
}

export async function renderHero(container, data, env) {
  if (!container || !data || !data.hero) {
    return null;
  }

  const section = document.createElement("section");
  section.className = "home-hero";

  const preparedImage = await prepareImage("hero", env);
  if (preparedImage) {
    const picture = createImageElement(preparedImage, {
      alt: data.hero.title || "",
    });
    if (picture) {
      section.appendChild(picture);
    }
  }

  const preparedVideo = await loadVideo("hero-video", env);
  if (preparedVideo) {
    const videoEl = createVideoElement(preparedVideo);
    if (videoEl) {
      videoEl.classList.add("home-hero-video");
      section.appendChild(videoEl);
    }
  }

  const overlay = document.createElement("div");
  overlay.className = "home-hero-overlay";

  const title = document.createElement("h1");
  title.className = "home-hero-title";
  title.textContent = data.hero.title || "";
  overlay.appendChild(title);

  if (data.hero.subtitle) {
    const subtitle = document.createElement("p");
    subtitle.className = "home-hero-subtitle";
    subtitle.textContent = data.hero.subtitle;
    overlay.appendChild(subtitle);
  }

  section.appendChild(overlay);
  container.appendChild(section);

  return section;
}

export function renderIcons(container, data) {
  if (!container || !data) {
    return null;
  }

  const icons = Array.isArray(data.icons) ? data.icons : [];
  if (icons.length === 0) {
    return null;
  }

  const section = document.createElement("section");
  section.className = "home-icons";

  for (const icon of icons) {
    if (!icon || !icon.name) {
      continue;
    }
    const iconEl = createIcon({ name: icon.name, size: "md" });
    if (icon.label) {
      iconEl.setAttribute("aria-label", icon.label);
    }
    if (icon.href) {
      const link = document.createElement("a");
      link.href = icon.href;
      link.appendChild(iconEl);
      section.appendChild(link);
    } else {
      section.appendChild(iconEl);
    }
  }

  container.appendChild(section);
  return section;
}

export async function renderCarousel(container, data, env) {
  if (!container || !data || !data.carousel) {
    return null;
  }

  const categories = Array.isArray(data.carousel.categories)
    ? data.carousel.categories
    : [];

  if (categories.length === 0) {
    return null;
  }

  const items = [];

  for (const category of categories) {
    if (!category || !category.id) {
      continue;
    }

    const slide = document.createElement("div");
    slide.className = `home-category-slide home-category-${category.id}`;

    const preparedImage = await prepareImage(`home-${category.id}`, env);
    if (preparedImage) {
      const picture = createImageElement(preparedImage, {
        alt: category.title || "",
      });
      if (picture) {
        slide.appendChild(picture);
      }
    }

    const preparedVideo = await loadVideo(`home-${category.id}-video`, env);
    if (preparedVideo) {
      const videoEl = createVideoElement(preparedVideo);
      if (videoEl) {
        videoEl.classList.add("home-category-video");
        slide.appendChild(videoEl);
      }
    }

    const titleOverlay = document.createElement("div");
    titleOverlay.className = "home-category-overlay";

    const title = document.createElement("h3");
    title.className = "home-category-title";
    title.textContent = category.title || "";
    titleOverlay.appendChild(title);

    if (category.href) {
      const link = document.createElement("a");
      link.className = "home-category-link";
      link.href = category.href;
      link.textContent = category.title || "مشاهده";
      titleOverlay.appendChild(link);
    }

    slide.appendChild(titleOverlay);
    items.push(slide);
  }

  if (items.length === 0) {
    return null;
  }

  const carousel = createCarousel({ items });
  carousel.classList.add("home-carousel");

  container.appendChild(carousel);
  return carousel;
}

export function renderSwitchers(container) {
  if (!container) {
    return null;
  }

  const wrapper = document.createElement("div");
  wrapper.className = "home-switchers";

  wrapper.appendChild(createLanguageSwitcher());
  wrapper.appendChild(createThemeSwitcher());

  container.appendChild(wrapper);
  return wrapper;
}
