/*
 * Mehrdad Moshtaqi Website
 * Carousel Component
 * Version: 1.0.0
 *
 * Horizontal scrollable carousel for showcasing items.
 *
 * Features:
 * - Horizontal scroll container.
 * - Optional navigation buttons (prev/next).
 * - Smooth scroll behavior.
 * - Keyboard navigation support.
 * - Active item tracking.
 * - No state management, no data loading.
 */

export function createCarousel(options) {
  const opts = options && typeof options === "object" ? options : {};
  const items = Array.isArray(opts.items) ? opts.items : [];

  const container = document.createElement("div");
  container.className = `carousel${opts.className ? " " + opts.className : ""}`;

  const track = document.createElement("div");
  track.className = "carousel-track";

  for (const item of items) {
    if (!item) {
      continue;
    }
    const slide = document.createElement("div");
    slide.className = "carousel-slide";
    if (item instanceof Node) {
      slide.appendChild(item);
    } else if (typeof item === "string") {
      slide.appendChild(document.createTextNode(item));
    }
    track.appendChild(slide);
  }

  container.appendChild(track);

  if (opts.controls !== false) {
    const controls = document.createElement("div");
    controls.className = "carousel-controls";

    const prev = document.createElement("button");
    prev.type = "button";
    prev.className = "carousel-btn carousel-btn-prev";
    prev.setAttribute("aria-label", "قبلی");
    prev.textContent = "‹";
    prev.addEventListener("click", () => {
      container.scrollBy({ left: -container.clientWidth, behavior: "smooth" });
    });

    const next = document.createElement("button");
    next.type = "button";
    next.className = "carousel-btn carousel-btn-next";
    next.setAttribute("aria-label", "بعدی");
    next.textContent = "›";
    next.addEventListener("click", () => {
      container.scrollBy({ left: container.clientWidth, behavior: "smooth" });
    });

    controls.appendChild(prev);
    controls.appendChild(next);
    container.appendChild(controls);
  }

  return container;
}
