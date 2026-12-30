/*
 * Mehrdad Moshtaqi Website
 * Language and Theme Switchers
 * Version: 1.0.0
 *
 * Provides controls for switching between languages and themes.
 *
 * Features:
 * - Language switcher (fa / en).
 * - Theme switcher (day / night / auto).
 * - Reads current values from State Manager.
 * - Writes changes via Theme Engine and Storage Service.
 * - No global state, no direct state mutation.
 */

import { getState } from "../../core/state-manager.js";
import * as themeEngine from "../../engines/environment/theme-engine.js";
import { set as storageSet } from "../../services/storage-service.js";

export function createLanguageSwitcher(options) {
  const opts = options && typeof options === "object" ? options : {};

  const container = document.createElement("div");
  container.className = `language-switcher${opts.className ? " " + opts.className : ""}`;

  const current = getState("language.current") || "fa";

  const faButton = document.createElement("button");
  faButton.type = "button";
  faButton.textContent = "فارسی";
  faButton.className = "language-btn";
  if (current === "fa") {
    faButton.classList.add("language-btn-active");
  }
  faButton.addEventListener("click", () => {
    storageSet("language", "fa");
    document.documentElement.lang = "fa";
    document.documentElement.dir = "rtl";
  });

  const enButton = document.createElement("button");
  enButton.type = "button";
  enButton.textContent = "English";
  enButton.className = "language-btn";
  if (current === "en") {
    enButton.classList.add("language-btn-active");
  }
  enButton.addEventListener("click", () => {
    storageSet("language", "en");
    document.documentElement.lang = "en";
    document.documentElement.dir = "ltr";
  });

  container.appendChild(faButton);
  container.appendChild(enButton);

  return container;
}

export function createThemeSwitcher(options) {
  const opts = options && typeof options === "object" ? options : {};

  const container = document.createElement("div");
  container.className = `theme-switcher${opts.className ? " " + opts.className : ""}`;

  const autoButton = document.createElement("button");
  autoButton.type = "button";
  autoButton.textContent = "خودکار";
  autoButton.className = "theme-btn";
  if (themeEngine.isAuto()) {
    autoButton.classList.add("theme-btn-active");
  }
  autoButton.addEventListener("click", () => {
    themeEngine.setAuto();
  });

  const dayButton = document.createElement("button");
  dayButton.type = "button";
  dayButton.textContent = "روز";
  dayButton.className = "theme-btn";
  if (themeEngine.getTheme() === "day" && themeEngine.isManual()) {
    dayButton.classList.add("theme-btn-active");
  }
  dayButton.addEventListener("click", () => {
    themeEngine.setTheme("day");
  });

  const nightButton = document.createElement("button");
  nightButton.type = "button";
  nightButton.textContent = "شب";
  nightButton.className = "theme-btn";
  if (themeEngine.getTheme() === "night" && themeEngine.isManual()) {
    nightButton.classList.add("theme-btn-active");
  }
  nightButton.addEventListener("click", () => {
    themeEngine.setTheme("night");
  });

  container.appendChild(autoButton);
  container.appendChild(dayButton);
  container.appendChild(nightButton);

  return container;
}
