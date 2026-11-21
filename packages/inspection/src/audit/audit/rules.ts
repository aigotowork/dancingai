import { elementLocator, type LocatorOptions, pageAnchor } from "../evidence/locator.js";
import type { AuditCategory, AuditFinding, AuditSeverity } from "../types.js";

export interface RuleResult {
  readonly category: AuditCategory;
  readonly id: string;
  readonly severity: AuditSeverity;
  readonly weight: number;
  readonly passed: boolean;
  readonly message: string;
  readonly help: string;
  readonly locator?: AuditFinding["locator"];
}

interface RuleDefinition {
  readonly category: AuditCategory;
  readonly id: string;
  readonly severity: AuditSeverity;
  readonly weight: number;
  readonly passed: boolean;
  readonly message: string;
  readonly help: string;
  readonly locator?: AuditFinding["locator"];
}

function all(root: Document, selector: string): Element[] {
  return Array.from(root.querySelectorAll(selector));
}

function first(root: Document, selector: string): Element | null {
  return root.querySelector(selector);
}

function labelledBy(root: Document, value: string | null): boolean {
  if (!value || typeof root.getElementById !== "function") return false;
  return value.split(/\s+/).some((id) => Boolean(root.getElementById(id)?.textContent?.trim()));
}

function hasButtonLabel(root: Document, button: Element): boolean {
  return Boolean(
    button.textContent?.trim() ||
      button.getAttribute("aria-label")?.trim() ||
      labelledBy(root, button.getAttribute("aria-labelledby")),
  );
}

function hasControlLabel(root: Document, control: Element): boolean {
  if (control.getAttribute("aria-label")?.trim()) return true;
  if (labelledBy(root, control.getAttribute("aria-labelledby"))) return true;
  const id = control.getAttribute("id");
  if (id && all(root, "label").some((label) => label.getAttribute("for") === id)) return true;
  let parent = control.parentElement;
  while (parent) {
    if (parent.tagName.toLowerCase() === "label") return true;
    parent = parent.parentElement;
  }
  return false;
}

function secureUrl(value: string): boolean {
  if (!value) return true;
  try {
    const parsed = new URL(value);
    return (
      parsed.protocol === "https:" ||
      ["localhost", "127.0.0.1", "::1", "[::1]"].includes(parsed.hostname)
    );
  } catch {
    return value.startsWith("https://");
  }
}

export function collectRules(root: Document, locatorOptions: LocatorOptions): RuleResult[] {
  const rules: RuleDefinition[] = [];
  const add = (rule: RuleDefinition): void => {
    rules.push(rule);
  };
  const title = first(root, "title")?.textContent?.trim() ?? "";
  const description =
    first(root, 'meta[name="description"]')?.getAttribute("content")?.trim() ?? "";
  const canonical = first(root, 'link[rel="canonical"]')?.getAttribute("href")?.trim() ?? "";
  const images = all(root, "img");
  const imagesWithoutAlt = images.filter((image) => !image.hasAttribute("alt"));
  const h1s = all(root, "h1");
  const headings = all(root, "h1,h2,h3,h4,h5,h6");
  const skippedHeading = headings.some((heading, index) => {
    if (index === 0) return false;
    const previous = Number.parseInt(headings[index - 1]?.tagName.slice(1) ?? "0", 10);
    const current = Number.parseInt(heading.tagName.slice(1), 10);
    return current - previous > 1;
  });
  const navs = all(root, "nav");
  const unlabeledNavs = navs.filter(
    (nav) =>
      !nav.getAttribute("aria-label")?.trim() && !nav.getAttribute("aria-labelledby")?.trim(),
  );
  const tables = all(root, "table");
  const unlabeledTables = tables.filter(
    (table) => !table.querySelector("caption") && !table.getAttribute("aria-label")?.trim(),
  );
  const buttons = all(root, "button");
  const unlabeledButtons = buttons.filter((button) => !hasButtonLabel(root, button));
  const controls = all(
    root,
    'input:not([type="hidden"]):not([type="submit"]):not([type="button"]), textarea, select',
  );
  const unlabeledControls = controls.filter((control) => !hasControlLabel(root, control));
  const robots = first(root, 'meta[name="robots"]')?.getAttribute("content") ?? "";
  const openGraphReady = Boolean(
    first(root, 'meta[property="og:title"]') &&
      first(root, 'meta[property="og:description"]') &&
      first(root, 'meta[property="og:image"]'),
  );
  const htmlLanguage = root.documentElement?.getAttribute("lang")?.trim() ?? "";
  const viewport = first(root, 'meta[name="viewport"]')?.getAttribute("content") ?? "";
  const deprecated = ["font", "center", "marquee", "blink", "strike", "tt", "big", "basefont"];
  const deprecatedElements = deprecated.flatMap((tag) => all(root, tag));
  const inlineStyles = all(root, "[style]");
  const emptyLinks = all(root, 'a[href="#"]');
  const pageUrl = root.location?.href ?? root.URL ?? "";
  const page = (anchor: string) => pageAnchor(anchor);
  const elements = (items: Element[]) => elementLocator(items, locatorOptions);

  const seo = (
    id: string,
    severity: AuditSeverity,
    weight: number,
    passed: boolean,
    message: string,
    help: string,
    locator: AuditFinding["locator"],
  ): void => add({ category: "seo", id, severity, weight, passed, message, help, locator });
  seo(
    "seo-title-exists",
    "critical",
    10,
    Boolean(title),
    "Page must have a title",
    "Add a non-empty <title>.",
    page("head > title"),
  );
  if (title)
    seo(
      "seo-title-length",
      "moderate",
      5,
      title.length >= 10 && title.length <= 60,
      `Title length is ${title.length}; expected 10-60`,
      "Keep the title between 10 and 60 characters.",
      page("head > title"),
    );
  seo(
    "seo-description-exists",
    "serious",
    8,
    Boolean(description),
    "Page must have a meta description",
    "Add a non-empty meta description.",
    page('meta[name="description"]'),
  );
  if (description)
    seo(
      "seo-description-length",
      "moderate",
      4,
      description.length >= 50 && description.length <= 160,
      `Meta description length is ${description.length}; expected 50-160`,
      "Keep the description between 50 and 160 characters.",
      page('meta[name="description"]'),
    );
  seo(
    "seo-canonical",
    "moderate",
    6,
    Boolean(canonical),
    "Page should have a canonical link",
    "Add a canonical link with an href.",
    page('link[rel="canonical"]'),
  );
  seo(
    "seo-image-alt",
    "serious",
    7,
    imagesWithoutAlt.length === 0,
    `${imagesWithoutAlt.length} image(s) are missing alt`,
    "Add alt to every informative image.",
    elements(imagesWithoutAlt),
  );
  seo(
    "seo-h1-exists",
    "serious",
    8,
    h1s.length > 0,
    "Page must have at least one h1",
    "Add a page heading.",
    page("h1"),
  );
  seo(
    "seo-noindex",
    "critical",
    9,
    !/\bnoindex\b/i.test(robots),
    "Page is set to noindex",
    "Remove noindex when the page should be discoverable.",
    page('meta[name="robots"]'),
  );
  seo(
    "seo-open-graph",
    "minor",
    3,
    openGraphReady,
    "Open Graph metadata is incomplete",
    "Provide og:title, og:description, and og:image.",
    page("head open-graph metadata"),
  );

  const structure = (
    id: string,
    severity: AuditSeverity,
    weight: number,
    passed: boolean,
    message: string,
    help: string,
    locator: AuditFinding["locator"],
  ): void => add({ category: "structure", id, severity, weight, passed, message, help, locator });
  structure(
    "structure-h1-unique",
    "serious",
    8,
    h1s.length === 1,
    `Found ${h1s.length} h1 elements; expected exactly one`,
    "Keep one h1 per page.",
    elements(h1s) ?? page("h1"),
  );
  structure(
    "structure-heading-order",
    "moderate",
    7,
    !skippedHeading,
    "Heading levels are skipped",
    "Do not skip heading levels.",
    page("heading order"),
  );
  const mains = all(root, "main");
  structure(
    "structure-main",
    "moderate",
    6,
    mains.length === 1,
    `Found ${mains.length} main landmarks; expected one`,
    "Use one main landmark.",
    elements(mains) ?? page("main"),
  );
  structure(
    "structure-nav-label",
    "minor",
    4,
    unlabeledNavs.length === 0,
    `${unlabeledNavs.length} nav landmark(s) lack a label`,
    "Label repeated navigation landmarks.",
    elements(unlabeledNavs),
  );
  structure(
    "structure-table-label",
    "moderate",
    4,
    unlabeledTables.length === 0,
    `${unlabeledTables.length} table(s) lack a caption or label`,
    "Add a caption or aria-label to data tables.",
    elements(unlabeledTables),
  );
  structure(
    "structure-button-label",
    "serious",
    7,
    unlabeledButtons.length === 0,
    `${unlabeledButtons.length} button(s) lack accessible text`,
    "Add text, aria-label, or aria-labelledby.",
    elements(unlabeledButtons),
  );
  structure(
    "structure-control-label",
    "serious",
    8,
    unlabeledControls.length === 0,
    `${unlabeledControls.length} form control(s) lack an associated label`,
    "Associate controls with a label.",
    elements(unlabeledControls),
  );

  const best = (
    id: string,
    severity: AuditSeverity,
    weight: number,
    passed: boolean,
    message: string,
    help: string,
    locator: AuditFinding["locator"],
  ): void =>
    add({ category: "best-practice", id, severity, weight, passed, message, help, locator });
  best(
    "best-practice-secure-url",
    "critical",
    10,
    secureUrl(pageUrl),
    "Page is not served over HTTPS",
    "Use HTTPS outside local development.",
    page("document"),
  );
  best(
    "best-practice-viewport-scaling",
    "serious",
    7,
    !/(?:^|,)\s*user-scalable\s*=\s*no\s*(?:,|$)/i.test(viewport),
    "Viewport disables user scaling",
    "Do not disable user scaling.",
    page('meta[name="viewport"]'),
  );
  best(
    "best-practice-deprecated-tags",
    "moderate",
    4,
    deprecatedElements.length === 0,
    `Found ${deprecatedElements.length} deprecated element(s)`,
    "Replace deprecated HTML tags with modern elements and CSS.",
    elements(deprecatedElements),
  );
  best(
    "best-practice-inline-style",
    "minor",
    3,
    inlineStyles.length <= 20,
    `${inlineStyles.length} element(s) use inline styles`,
    "Prefer reusable stylesheets or classes.",
    elements(inlineStyles),
  );
  best(
    "best-practice-html-lang",
    "serious",
    8,
    htmlLanguage.length >= 2,
    "html is missing a valid lang attribute",
    "Set html[lang].",
    page("html"),
  );
  best(
    "best-practice-favicon",
    "minor",
    3,
    Boolean(first(root, 'link[rel~="icon"]')?.getAttribute("href")?.trim()),
    "Page has no favicon",
    "Add a favicon link.",
    page('link[rel~="icon"]'),
  );
  best(
    "best-practice-empty-links",
    "moderate",
    5,
    emptyLinks.length === 0,
    `${emptyLinks.length} link(s) use href=#`,
    "Use a real URL or a button.",
    elements(emptyLinks),
  );

  return rules;
}
