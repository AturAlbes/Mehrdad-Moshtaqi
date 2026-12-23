
/*
 * Mehrdad Moshtaqi Website
 * Home Page
 * Version: 1.0.0
 *
 * Renders the initial home page.
 */

const CATEGORY_LABELS = {
  fa: {
    memorial: "یادبود",
    arts: "هنرها",
    aturpat: "آتورپات",
    extensions: "گسترش‌ها"
  },

  en: {
    memorial: "Memorial",
    arts: "Arts",
    aturpat: "Aturpāt",
    extensions: "Extensions"
  }
};

const createElement = (
  tagName,
  className,
  text
) => {
  const element = document.createElement(tagName);

  if (className) {
    element.className = className;
  }

  if (text !== undefined) {
    element.textContent = text;
  }

  return element;
};

const renderCategories = (
  categories,
  locale
) => {
  const labels =
    CATEGORY_LABELS[locale] || CATEGORY_LABELS.fa;

  const section = createElement(
    "section",
    "home-categories"
  );

  section.setAttribute(
    "aria-label",
    locale === "fa"
      ? "بخش‌های اصلی سایت"
      : "Main website sections"
  );

  const heading = createElement(
    "h2",
    "home-section-title",
    locale === "fa"
      ? "بخش‌های اصلی"
      : "Main Sections"
  );

  const list = createElement(
    "div",
    "category-list"
  );

  for (const category of categories) {
    if (
      !category ||
      category.enabled === false
    ) {
      continue;
    }

    const label =
      labels[category.id] || category.id;

    const item = createElement(
      "article",
      "category-item"
    );

    item.dataset.category = category.id;

    const title = createElement(
      "h3",
      "category-title",
      label
    );

    item.append(title);
    list.append(item);
  }

  section.append(heading, list);

  return section;
};

export const renderHomePage = (
  root,
  options = {}
) => {
  if (!(root instanceof HTMLElement)) {
    throw new TypeError(
      "A valid root HTML element is required."
    );
  }

  const { config, locale = "fa" } = options;

  if (
    !config ||
    !config.site ||
    !config.structure ||
    !Array.isArray(config.structure.categories)
  ) {
    throw new TypeError(
      "Invalid home page configuration."
    );
  }

  const page = createElement(
    "main",
    "home-page"
  );

  const header = createElement(
    "header",
    "home-header"
  );

  const title = createElement(
    "h1",
    "home-title",
    config.site.name
  );

  header.append(title);

  const content = createElement(
    "div",
    "home-content"
  );

  content.append(
    renderCategories(
      config.structure.categories,
      locale
    )
  );

  page.append(header, content);

  root.replaceChildren(page);
};

export default renderHomePage;

