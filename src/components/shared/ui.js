/*
 * Mehrdad Moshtaqi Website
 * Shared UI Components
 * Version: 1.0.0
 *
 * Provides reusable UI primitives used across the application.
 * All components return DOM elements and do not manipulate the DOM directly.
 *
 * Features:
 * - Button component with variants and sizes.
 * - Card component with optional header and footer.
 * - Icon component with SVG rendering.
 * - Spinner component with size and color options.
 * - Overlay component for modals and dialogs.
 * - Portal component for rendering outside the main DOM tree.
 * - Consistent DOM creation via helper functions.
 * - No global state and no direct DOM insertion.
 */

function el(tag, attrs, children) {
  const element = document.createElement(tag);
  if (attrs) {
    for (const key of Object.keys(attrs)) {
      const value = attrs[key];
      if (value === null || value === undefined || value === false) {
        continue;
      }
      if (key === "className") {
        element.className = value;
      } else if (key === "textContent") {
        element.textContent = value;
      } else if (key === "innerHTML") {
        element.innerHTML = value;
      } else if (key.startsWith("on") && typeof value === "function") {
        element.addEventListener(key.slice(2).toLowerCase(), value);
      } else if (key === "dataset" && typeof value === "object") {
        for (const dataKey of Object.keys(value)) {
          element.dataset[dataKey] = value[dataKey];
        }
      } else {
        element.setAttribute(key, value);
      }
    }
  }
  if (Array.isArray(children)) {
    for (const child of children) {
      if (child === null || child === undefined) {
        continue;
      }
      if (typeof child === "string") {
        element.appendChild(document.createTextNode(child));
      } else {
        element.appendChild(child);
      }
    }
  } else if (typeof children === "string") {
    element.appendChild(document.createTextNode(children));
  } else if (children instanceof Node) {
    element.appendChild(children);
  }
  return element;
}

export function createButton(options) {
  const opts = options && typeof options === "object" ? options : {};
  const variant = opts.variant || "primary";
  const size = opts.size || "md";
  const type = opts.type || "button";

  const button = el(
    "button",
    {
      type,
      className: `btn btn-${variant} btn-${size}`,
      disabled: opts.disabled === true ? "disabled" : null,
      onClick: opts.onClick,
      "aria-label": opts.ariaLabel || null,
    },
    opts.label || ""
  );

  if (opts.icon) {
    button.prepend(opts.icon);
  }

  return button;
}

export function createCard(options) {
  const opts = options && typeof options === "object" ? options : {};

  const card = el("div", {
    className: `card${opts.className ? " " + opts.className : ""}`,
  });

  if (opts.header) {
    const header = el("div", { className: "card-header" });
    if (typeof opts.header === "string") {
      header.appendChild(document.createTextNode(opts.header));
    } else if (opts.header instanceof Node) {
      header.appendChild(opts.header);
    }
    card.appendChild(header);
  }

  const body = el("div", { className: "card-body" });
  if (opts.body) {
    if (typeof opts.body === "string") {
      body.appendChild(document.createTextNode(opts.body));
    } else if (Array.isArray(opts.body)) {
      for (const item of opts.body) {
        if (item instanceof Node) {
          body.appendChild(item);
        } else if (typeof item === "string") {
          body.appendChild(document.createTextNode(item));
        }
      }
    } else if (opts.body instanceof Node) {
      body.appendChild(opts.body);
    }
  }
  card.appendChild(body);

  if (opts.footer) {
    const footer = el("div", { className: "card-footer" });
    if (typeof opts.footer === "string") {
      footer.appendChild(document.createTextNode(opts.footer));
    } else if (opts.footer instanceof Node) {
      footer.appendChild(opts.footer);
    }
    card.appendChild(footer);
  }

  return card;
}

export function createIcon(options) {
  const opts = options && typeof options === "object" ? options : {};
  const size = opts.size || "md";
  const name = opts.name || "";

  const wrapper = el("span", {
    className: `icon icon-${size}`,
    "aria-hidden": opts.ariaHidden === false ? null : "true",
  });

  if (opts.svg) {
    wrapper.innerHTML = opts.svg;
  } else if (name) {
    wrapper.dataset.icon = name;
  }

  return wrapper;
}

export function createSpinner(options) {
  const opts = options && typeof options === "object" ? options : {};
  const size = opts.size || "md";
  const label = opts.label || "در حال بارگذاری";

  return el("span", {
    className: `spinner spinner-${size}`,
    role: "status",
    "aria-label": label,
  });
}

export function createOverlay(options) {
  const opts = options && typeof options === "object" ? options : {};

  const overlay = el("div", {
    className: `overlay${opts.className ? " " + opts.className : ""}`,
    onClick: opts.onClick,
  });

  if (opts.content) {
    if (opts.content instanceof Node) {
      overlay.appendChild(opts.content);
    } else if (typeof opts.content === "string") {
      overlay.appendChild(document.createTextNode(opts.content));
    }
  }

  return overlay;
}

export function createPortal(options) {
  const opts = options && typeof options === "object" ? options : {};
  const target = opts.target || document.body;

  const portal = el("div", {
    className: `portal${opts.className ? " " + opts.className : ""}`,
  });

  if (opts.content) {
    if (opts.content instanceof Node) {
      portal.appendChild(opts.content);
    } else if (typeof opts.content === "string") {
      portal.appendChild(document.createTextNode(opts.content));
    }
  }

  if (target && typeof target.appendChild === "function") {
    target.appendChild(portal);
  }

  return portal;
}
