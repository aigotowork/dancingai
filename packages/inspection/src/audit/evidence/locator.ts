import { boundedText } from "../limits.js";
import type { AuditElementLocator, AuditLocator, AuditPageLocator } from "../types.js";

export interface LocatorOptions {
  readonly maxSelectorsPerFinding: number;
  readonly maxSelectorDepth: number;
  readonly maxSelectorLength: number;
  readonly maxTextLength: number;
}

export interface LocatorBuildResult {
  readonly locator?: AuditElementLocator;
  readonly selectorTruncated: boolean;
  readonly depthTruncated: boolean;
  readonly textTruncated: boolean;
}

function escapeCssIdentifier(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]/g, (character) => `\\${character}`);
}

function selectorSegment(element: Element): string {
  const tagName = element.tagName.toLowerCase();
  const id = element.getAttribute("id")?.trim();
  if (id) {
    return `#${escapeCssIdentifier(id)}`;
  }

  let index = 1;
  let sibling = element.previousElementSibling;
  while (sibling) {
    if (sibling.tagName === element.tagName) {
      index += 1;
    }
    sibling = sibling.previousElementSibling;
  }
  return `${tagName}:nth-of-type(${index})`;
}

function buildSelectorResult(
  element: Element,
  options: Pick<LocatorOptions, "maxSelectorDepth" | "maxSelectorLength">,
): { value: string; selectorTruncated: boolean; depthTruncated: boolean } {
  const segments: string[] = [];
  let current: Element | null = element;
  let depth = 0;
  let depthTruncated = false;

  while (current && current.tagName.toLowerCase() !== "html") {
    if (depth >= options.maxSelectorDepth) {
      depthTruncated = true;
      break;
    }
    const segment = selectorSegment(current);
    segments.unshift(segment);
    depth += 1;
    if (segment.startsWith("#")) {
      break;
    }
    current = current.parentElement;
  }

  const raw = segments.join(" > ");
  const bounded = boundedText(raw, options.maxSelectorLength);
  return { value: bounded.value, selectorTruncated: bounded.truncated, depthTruncated };
}

export function buildElementSelector(
  element: Element,
  options: Pick<LocatorOptions, "maxSelectorDepth" | "maxSelectorLength"> = {
    maxSelectorDepth: 8,
    maxSelectorLength: 180,
  },
): string {
  return buildSelectorResult(element, options).value;
}

export function pageAnchor(anchor: string): AuditPageLocator {
  return { scope: "page", anchor: boundedText(anchor, 180).value };
}

export function buildElementLocator(
  elements: Iterable<Element>,
  options: LocatorOptions,
): LocatorBuildResult {
  const unique: Element[] = [];
  for (const element of elements) {
    if (unique.includes(element)) {
      continue;
    }
    unique.push(element);
    if (unique.length >= options.maxSelectorsPerFinding) {
      break;
    }
  }

  if (unique.length === 0) {
    return { selectorTruncated: false, depthTruncated: false, textTruncated: false };
  }

  let selectorTruncated = false;
  let depthTruncated = false;
  const selectors = unique.map((element) => {
    const result = buildSelectorResult(element, options);
    selectorTruncated ||= result.selectorTruncated;
    depthTruncated ||= result.depthTruncated;
    return result.value;
  });
  const primary = unique[0];
  const text = boundedText(primary?.textContent ?? "", options.maxTextLength);
  return {
    locator: {
      scope: "element",
      selectors,
      primarySelector: selectors[0] ?? "",
      tagName: primary?.tagName.toLowerCase() ?? "element",
      ...(text.value ? { textSnippet: text.value } : {}),
    },
    selectorTruncated,
    depthTruncated,
    textTruncated: text.truncated,
  };
}

export function elementLocator(
  elements: Iterable<Element>,
  options: LocatorOptions = {
    maxSelectorsPerFinding: 3,
    maxSelectorDepth: 8,
    maxSelectorLength: 180,
    maxTextLength: 120,
  },
): AuditElementLocator | undefined {
  return buildElementLocator(elements, options).locator;
}

export function locatorToSelectors(locator?: AuditLocator): readonly string[] {
  return locator?.scope === "element" ? locator.selectors : [];
}
