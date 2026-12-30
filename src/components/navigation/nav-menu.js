/*
 * Mehrdad Moshtaqi Website
 * Navigation Menu Component
 * Version: 1.0.0
 *
 * Renders a navigation menu with links.
 * Navigation state and routing belong to internal router.
 *
 * Features:
 * - Creates a nav element with a list of links.
 * - Supports active state for current page.
 * - Supports optional icons.
 * - No routing logic, no state management.
 */

export function createNavMenu(options) {
  const opts = options && typeof options === "object" ? options : {};
  const items = Array.isArray(opts.items) ? opts.items : [];

  const nav = document.createElement("nav");
  nav.className = `nav-menu${opts.className ? " " + opts.className : ""}`;
  nav.setAttribute("aria-label", opts.ariaLabel || "منوی اصلی");

  const list = document.createElement("ul");
  list.className = "nav-menu-list";

  for (const item of items) {
    if (!item || !item.label) {
      continue;
    }

    const li = document.createElement("li");
    li.className = "nav-menu-item";

    const link = document.createElement("a");
    link.href = item.href || "#";
    link.textContent = item.label;
    link.className = "nav-menu-link";

    if (item.active) {
      link.classList.add("nav-menu-link-active");
      link.setAttribute("aria-current", "page");
    }

    if (item.icon) {
      link.prepend(item.icon);
    }

    if (typeof item.onClick === "function") {
      link.addEventListener("click", item.onClick);
    }

    li.appendChild(link);
    list.appendChild(li);
  }

  nav.appendChild(list);

  return nav;
}
