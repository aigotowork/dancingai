import { type ComputedStyleOptions, VISUAL_LIMITS } from "../contracts.js";

/** Layout and paint properties useful for a first visual diagnosis. */
export const CURATED_COMPUTED_STYLE_PROPERTIES = [
  "display",
  "position",
  "visibility",
  "opacity",
  "box-sizing",
  "width",
  "height",
  "min-width",
  "min-height",
  "max-width",
  "max-height",
  "margin-top",
  "margin-right",
  "margin-bottom",
  "margin-left",
  "padding-top",
  "padding-right",
  "padding-bottom",
  "padding-left",
  "overflow",
  "overflow-x",
  "overflow-y",
  "flex-direction",
  "flex-wrap",
  "flex-grow",
  "flex-shrink",
  "justify-content",
  "align-items",
  "align-content",
  "gap",
  "row-gap",
  "column-gap",
  "grid-template-columns",
  "grid-template-rows",
  "grid-column-gap",
  "grid-row-gap",
  "z-index",
  "transform",
  "pointer-events",
  "color",
  "background-color",
  "font-size",
  "line-height",
  "clip-path",
] as const;

/** Bounded default evidence profile; explicit queries may use the broader catalog. */
export const DEFAULT_COMPUTED_STYLE_PROPERTIES = [
  "display",
  "position",
  "visibility",
  "opacity",
  "box-sizing",
  "width",
  "height",
  "min-width",
  "min-height",
  "max-width",
  "max-height",
  "margin-top",
  "margin-right",
  "margin-bottom",
  "margin-left",
  "padding-top",
  "padding-right",
  "padding-bottom",
  "padding-left",
  "overflow",
  "overflow-x",
  "overflow-y",
  "flex-direction",
  "flex-wrap",
  "justify-content",
  "align-items",
  "gap",
  "grid-template-columns",
  "grid-template-rows",
  "z-index",
  "pointer-events",
  "clip-path",
] as const;

export interface CuratedComputedStyleCollectorOptions {
  readonly document?: Document;
  readonly properties?: readonly string[];
  readonly maxProperties?: number;
}

/** Collects only the style properties requested for one live element. */
export interface ComputedStyleCollector {
  collect(element: Element, options?: ComputedStyleOptions): Record<string, string>;
}

export type ComputedStyleCollectorPort = ComputedStyleCollector;

/**
 * Reads a bounded, caller-selected subset of computed CSS on one live element.
 * The collector has no constructor-time DOM work; `collect` is the only point at
 * which browser style/layout APIs are touched.
 */
export class CuratedComputedStyleCollector implements ComputedStyleCollector {
  readonly #document: Document | undefined;
  readonly #properties: readonly string[];
  readonly #maxProperties: number;

  constructor(options: CuratedComputedStyleCollectorOptions = {}) {
    this.#document = options.document;
    this.#properties = normalizeProperties(
      options.properties ?? DEFAULT_COMPUTED_STYLE_PROPERTIES,
      true,
    );
    this.#maxProperties = normalizeLimit(options.maxProperties, VISUAL_LIMITS.maxCssProperties);
  }

  collect(element: Element, options: ComputedStyleOptions = {}): Record<string, string> {
    const requested = normalizeProperties(
      options.properties ?? this.#properties,
      options.includeCustomProperties === true,
    );
    const limit = normalizeLimit(
      options.maxProperties,
      Math.min(this.#maxProperties, VISUAL_LIMITS.maxCssProperties),
    );
    if (limit === 0 || requested.length === 0) return {};

    const style = resolveComputedStyle(element, this.#document);
    const output: Record<string, string> = {};
    for (const property of requested) {
      if (options.signal?.aborted === true) break;
      if (Object.keys(output).length >= limit) break;
      const value = readStyleValue(style, property);
      if (value.length === 0) continue;
      output[property] = truncate(value, VISUAL_LIMITS.maxCssValueLength);
    }
    return output;
  }
}

export const BrowserComputedStyleCollector = CuratedComputedStyleCollector;

export function createComputedStyleCollector(
  options: CuratedComputedStyleCollectorOptions = {},
): CuratedComputedStyleCollector {
  return new CuratedComputedStyleCollector(options);
}

/** Resolve computed style without requiring a global `window` in tests/SSR. */
export function resolveComputedStyle(
  element: Element,
  documentOverride?: Document,
): CSSStyleDeclaration | undefined {
  const ownerDocument = element.ownerDocument ?? documentOverride;
  const view = ownerDocument?.defaultView ?? getGlobalWindow();
  const getter = view?.getComputedStyle ?? getGlobalComputedStyle();
  if (getter === undefined) return undefined;
  try {
    return getter.call(view, element);
  } catch {
    return undefined;
  }
}

/** Read a CSS property from CSSStyleDeclaration-like test doubles as well. */
export function readStyleValue(style: CSSStyleDeclaration | undefined, property: string): string {
  if (style === undefined) return "";
  try {
    const direct = style.getPropertyValue(property);
    if (typeof direct === "string" && direct.length > 0) return direct.trim();
  } catch {
    // Some cross-realm style doubles expose only indexed properties.
  }
  const candidate = (style as unknown as Record<string, unknown>)[property];
  return typeof candidate === "string" ? candidate.trim() : "";
}

export function normalizeProperties(
  properties: readonly string[],
  includeCustomProperties: boolean,
): string[] {
  const seen = new Set<string>();
  const normalized: string[] = [];
  for (const value of properties) {
    if (typeof value !== "string") continue;
    const property = value.trim().toLowerCase();
    if (property.length === 0 || (!includeCustomProperties && property.startsWith("--"))) {
      continue;
    }
    if (seen.has(property)) continue;
    seen.add(property);
    normalized.push(property);
  }
  return normalized;
}

export function normalizeLimit(value: number | undefined, fallback: number): number {
  if (value === undefined) return fallback;
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(Math.floor(value), fallback));
}

export function truncate(value: string, limit: number): string {
  return value.length <= limit ? value : value.slice(0, Math.max(0, limit));
}

function getGlobalWindow(): Window | undefined {
  const candidate = (globalThis as { window?: Window }).window;
  return candidate;
}

function getGlobalComputedStyle(): typeof globalThis.getComputedStyle | undefined {
  const candidate = (globalThis as { getComputedStyle?: typeof globalThis.getComputedStyle })
    .getComputedStyle;
  return candidate;
}
