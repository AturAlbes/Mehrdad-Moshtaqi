
/*
 * Mehrdad Moshtaqi Website
 * Application Entry Point
 * Version: 1.0.0
 *
 * Starts the application and connects
 * the configuration to the home page.
 */

import { createAppConfig } from "../config/app-config.js";
import { renderHomePage } from "../pages/home/home-page.js";

const ROOT_SELECTOR = "#app";

const CONFIG_URL = new URL(
  "../../content/shared/site-config.json",
  import.meta.url
);

const loadSiteConfig = async () => {
  const response = await fetch(CONFIG_URL, {
    method: "GET",
    headers: {
      Accept: "application/json"
    },
    cache: "no-cache"
  });

  if (!response.ok) {
    throw new Error(
      `Could not load site configuration (${response.status}).`
    );
  }

  return response.json();
};

const showStartupError = (root, error) => {
  root.replaceChildren();

  const container = document.createElement("section");
  const heading = document.createElement("h1");
  const message = document.createElement("p");

  heading.textContent = "راه‌اندازی سایت با خطا مواجه شد.";
  message.textContent =
    error instanceof Error
      ? error.message
      : "خطای ناشناخته‌ای رخ داده است.";

  container.append(heading, message);
  root.append(container);

  console.error("[Application]", error);
};

const startApplication = async () => {
  const root = document.querySelector(ROOT_SELECTOR);

  if (!root) {
    throw new Error(
      `Application root "${ROOT_SELECTOR}" was not found.`
    );
  }

  root.setAttribute("aria-busy", "true");

  try {
    const siteConfig = await loadSiteConfig();
    const config = createAppConfig(siteConfig);

    const locale = config.localization.defaultLocale;

    document.documentElement.lang = locale;
    document.documentElement.dir =
      config.localization.direction[locale] || "rtl";

    document.title = config.site.name;

    renderHomePage(root, {
      config,
      locale
    });
  } catch (error) {
    showStartupError(root, error);
  } finally {
    root.setAttribute("aria-busy", "false");
  }
};

startApplication();

