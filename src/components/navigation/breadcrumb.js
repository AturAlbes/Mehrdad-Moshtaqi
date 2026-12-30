/*
 * Mehrdad Moshtaqi Website
 * Breadcrumb Component
 * Version: 1.0.0
 *
 * Renders a breadcrumb trail for internal pages.
 *
 * Features:
 * - Creates a nav element with a list of breadcrumb items.
 * - Supports current item (non-clickable).
 * - Supports optional separators.
 * - No routing logic.
 */

export function createBreadcrumb(options) {
  const opts = options && typeof options === "object" ? options : {};
  const items = Array.isArray(opts.items) ? opts.items : [];
  const separator = opts.separator || "/";

  const nav = document.createElement("nav");
  nav.className = `breadcrumb${opts.className ? " " + opts.className : ""}`;
  nav.setAttribute("aria-label", "مسیر راهنما");

  const list = document.createElement("ol");
  list.className = "breadcrumb-list";

  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    if (!item || !item.label) {
      continue;
    }

    const li = document.createElement("li");
    li.className = "breadcrumb-item";

    const isLast = i === items.length - 1;

    if (isLast || !item.href) {
      const span = document.createElement("span");
      span.textContent = item.label;
      span.className = "breadcrumb-current";
      span.setAttribute("aria-current", "page");
      li.appendChild(span);
    } else {
      const link = document.createElement("a");
      link.href = item.href;
      link.textContent = item.label;
      link.className = "breadcrumb-link";
      if (typeof item.onClick === "function") {
        link.addEventListener("click", item.onClick);
      }
      li.appendChild(link);
    }

    if (!isLast && separator) {
      const sep = document.createElement("span");
      sep.className = "breadcrumb-separator";
      sep.setAttribute("aria-hidden", "true");
      sep.textContent = separator;
      li.appendChild(sep);
    }

    list.appendChild(li);
  }

  nav.appendChild(list);

  return nav;
}
