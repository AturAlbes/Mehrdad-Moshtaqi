/*
 * Mehrdad Moshtaqi Website
 * Image Component
 * Version: 1.0.0
 *
 * Renders a picture element from prepared image data.
 * Responsible for DOM creation and DOM-related attributes only.
 * Loading logic and format selection belong to Image Engine.
 *
 * Features:
 * - Creates <picture> with <source> elements per supported format.
 * - Creates <img> fallback with loading, decoding, fetchpriority.
 * - Applies eager or lazy loading based on prepared data.
 * - Supports optional alt text and custom class name.
 * - Registers onload and onerror callbacks via Image Engine.
 * - No format selection, no state management, no image loading.
 */

export function createImageElement(prepared, options) {
  if (!prepared || typeof prepared !== "object") {
    return null;
  }

  const opts = options && typeof options === "object" ? options : {};

  const picture = document.createElement("picture");
  picture.className = `image-component${opts.className ? " " + opts.className : ""}`;

  if (Array.isArray(prepared.supported)) {
    for (const entry of prepared.supported) {
      if (!entry || !entry.url || !entry.format) {
        continue;
      }
      const sourceEl = document.createElement("source");
      sourceEl.srcset = entry.url;
      sourceEl.type = `image/${entry.format}`;
      picture.appendChild(sourceEl);
    }
  }

  const img = document.createElement("img");

  if (prepared.fallback && prepared.fallback.url) {
    img.src = prepared.fallback.url;
  } else if (prepared.best && prepared.best.url) {
    img.src = prepared.best.url;
  }

  if (typeof opts.alt === "string") {
    img.alt = opts.alt;
  } else {
    img.alt = "";
  }

  if (prepared.loading === "eager") {
    img.loading = "eager";
  } else {
    img.loading = "lazy";
  }

  img.decoding = "async";

  if (prepared.fetchPriority && prepared.fetchPriority !== "auto") {
    img.setAttribute("fetchpriority", prepared.fetchPriority);
  }

  if (prepared.naturalWidth > 0 && prepared.naturalHeight > 0) {
    img.width = prepared.naturalWidth;
    img.height = prepared.naturalHeight;
  }

  if (typeof opts.onLoad === "function") {
    img.addEventListener("load", opts.onLoad);
  }

  if (typeof opts.onError === "function") {
    img.addEventListener("error", opts.onError);
  }

  picture.appendChild(img);

  return picture;
}
