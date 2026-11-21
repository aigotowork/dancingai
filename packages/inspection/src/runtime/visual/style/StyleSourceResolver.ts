/** @aiPurpose Read bounded style-source evidence from the selected element's own DOM tree. */
import type { StyleSource } from "@dancingai/inspection-contracts/values";
import {
  type StyleSourceOptions,
  type StyleSourceProvenance,
  type StyleSourceResolver,
  VISUAL_LIMITS,
  type VisualStyleSource,
} from "../contracts.js";
import {
  CURATED_COMPUTED_STYLE_PROPERTIES,
  normalizeLimit,
  normalizeProperties,
  readStyleValue,
  resolveComputedStyle,
  truncate,
} from "./ComputedStyleCollector.js";

export interface EvidencedStyleSourceResolverOptions {
  readonly document?: Document;
  readonly maxSources?: number;
  readonly maxDeclarations?: number;
}

/**
 * Reports style origins only where the browser exposes matching evidence. A
 * matching CSSStyleRule is evidence; a class name by itself is not. Unmatched
 * computed properties become an explicit `unknown` source with provenance and a
 * reason, so callers never have to mistake a guess for a source location.
 */
export class EvidencedStyleSourceResolver {
  readonly #document: Document | undefined;
  readonly #maxSources: number;
  readonly #maxDeclarations: number;

  constructor(options: EvidencedStyleSourceResolverOptions = {}) {
    this.#document = options.document;
    this.#maxSources = normalizeLimit(options.maxSources, VISUAL_LIMITS.maxStyleSources);
    this.#maxDeclarations = normalizeLimit(
      options.maxDeclarations,
      VISUAL_LIMITS.maxSourceDeclarations,
    );
  }

  resolveSync(element: Element, options: StyleSourceOptions = {}): VisualStyleSource[] {
    if (isAborted(options.signal)) return [];
    const properties = normalizeProperties(
      options.properties ?? CURATED_COMPUTED_STYLE_PROPERTIES,
      options.properties?.some((property) => property.trim().startsWith("--")) === true,
    );
    const sourceLimit = normalizeLimit(options.maxSources, this.#maxSources);
    if (sourceLimit === 0) return [];

    const sources: VisualStyleSource[] = [];
    const evidencedProperties = new Set<string>();
    const inline = readInlineDeclarations(
      element,
      properties,
      this.#maxDeclarations,
      options.signal,
    );
    if (Object.keys(inline).length > 0) {
      addSource(
        sources,
        {
          type: "inline",
          declarations: inline,
          provenance: "evidenced",
        },
        sourceLimit,
      );
      for (const property of Object.keys(inline)) evidencedProperties.add(property);
    }

    const scopedSheets = readScopedStyleSheets(element, this.#document);
    let stylesheetUnavailable = scopedSheets.unavailable;
    const styleSheets = scopedSheets.sheets;
    if (styleSheets !== undefined) {
      for (let index = 0; index < styleSheets.length && sources.length < sourceLimit; index += 1) {
        if (isAborted(options.signal)) break;
        const sheet = collectionItem(styleSheets, index);
        if (sheet === null) continue;
        let rules: CSSRuleList;
        try {
          rules = sheet.cssRules;
        } catch {
          stylesheetUnavailable = true;
          continue;
        }
        collectMatchingRules(
          element,
          rules,
          properties,
          this.#maxDeclarations,
          sources,
          evidencedProperties,
          sourceLimit,
          options.signal,
        );
      }
    }

    if (sources.length < sourceLimit) {
      const style = resolveComputedStyle(element, this.#document);
      const unresolved = properties.filter((property) => !evidencedProperties.has(property));
      for (const property of unresolved) {
        if (isAborted(options.signal)) break;
        if (sources.length >= sourceLimit) break;
        const value = readStyleValue(style, property);
        const reason =
          styleSheets === undefined || stylesheetUnavailable
            ? "stylesheet-unavailable"
            : style === undefined
              ? "computed-style-unavailable"
              : "no-matching-rule";
        const source: VisualStyleSource = {
          type: "unknown",
          provenance: "unresolved",
          reason,
          ...(value.length === 0
            ? {}
            : {
                declarations: {
                  [property]: truncate(value, VISUAL_LIMITS.maxCssValueLength),
                },
              }),
        };
        addSource(sources, source, sourceLimit);
      }
    }

    return sources;
  }

  /** Async compatibility wrapper. The DOM/CSSOM work remains synchronous. */
  async resolve(element: Element, options: StyleSourceOptions = {}): Promise<VisualStyleSource[]> {
    return this.resolveSync(element, options);
  }
}

export type StyleSourceResolverPort = StyleSourceResolver;
export const BrowserStyleSourceResolver = EvidencedStyleSourceResolver;

export function createStyleSourceResolver(
  options: EvidencedStyleSourceResolverOptions = {},
): EvidencedStyleSourceResolver {
  return new EvidencedStyleSourceResolver(options);
}

/** Document rules cannot establish source evidence inside an encapsulated shadow tree. */
function readScopedStyleSheets(
  element: Element,
  fallbackDocument: Document | undefined,
): { sheets?: readonly CSSStyleSheet[]; unavailable: boolean } {
  try {
    const root = element.getRootNode?.();
    const scope = root?.nodeType === 11 && "host" in root
      ? root as ShadowRoot
      : element.ownerDocument ?? fallbackDocument;
    if (scope === undefined) return { unavailable: true };
    const sheets = new Set<CSSStyleSheet>();
    // ShadowRoot.styleSheets is unavailable in some DOM implementations. Read
    // its own style/link elements there, never fall back to Document sheets.
    const local = scope.styleSheets;
    if (local !== undefined) {
      for (let index = 0; index < local.length; index += 1) {
        const sheet = collectionItem(local, index);
        if (sheet !== null) sheets.add(sheet);
      }
    } else if (scope.nodeType === 11) {
      for (const node of scope.querySelectorAll<HTMLStyleElement | HTMLLinkElement>('style, link[rel="stylesheet"]')) {
        if (node.sheet !== null) sheets.add(node.sheet);
      }
    }
    for (const sheet of scope.adoptedStyleSheets ?? []) sheets.add(sheet);
    return { sheets: [...sheets], unavailable: local === undefined && sheets.size === 0 };
  } catch {
    return { unavailable: true };
  }
}

function readInlineDeclarations(
  element: Element,
  properties: readonly string[],
  limit: number,
  signal?: AbortSignal,
): Record<string, string> {
  const style = (element as unknown as { style?: CSSStyleDeclaration }).style;
  if (style === undefined) return {};
  const allowed = new Set(properties);
  const declarations: Record<string, string> = {};
  const length = typeof style.length === "number" ? style.length : 0;
  for (let index = 0; index < length && Object.keys(declarations).length < limit; index += 1) {
    if (isAborted(signal)) break;
    const property = style.item(index)?.trim().toLowerCase();
    if (property === undefined || property.length === 0 || !allowed.has(property)) continue;
    const value = readStyleValue(style, property);
    if (value.length > 0) declarations[property] = truncate(value, VISUAL_LIMITS.maxCssValueLength);
  }
  // A minimal test double may expose `getPropertyValue` without indexed names.
  if (Object.keys(declarations).length === 0) {
    for (const property of properties) {
      if (isAborted(signal)) break;
      if (Object.keys(declarations).length >= limit) break;
      const value = readStyleValue(style, property);
      if (value.length > 0)
        declarations[property] = truncate(value, VISUAL_LIMITS.maxCssValueLength);
    }
  }
  return declarations;
}

function collectMatchingRules(
  element: Element,
  rules: CSSRuleList,
  properties: readonly string[],
  declarationLimit: number,
  sources: VisualStyleSource[],
  evidencedProperties: Set<string>,
  sourceLimit: number,
  signal?: AbortSignal,
): void {
  const allowed = new Set(properties);
  for (let index = 0; index < rules.length && sources.length < sourceLimit; index += 1) {
    if (isAborted(signal)) break;
    const rule = collectionItem(rules, index);
    if (rule === null) continue;
    if (isStyleRule(rule)) {
      let matches = false;
      try {
        matches = rule.selectorText.length > 0 && element.matches(rule.selectorText);
      } catch {
        matches = false;
      }
      if (!matches) continue;
      const declarations = readRuleDeclarations(rule.style, allowed, declarationLimit);
      if (Object.keys(declarations).length === 0) continue;
      const type = rule.selectorText.includes(".") ? "class" : "stylesheet";
      addSource(
        sources,
        {
          type,
          selector: truncate(rule.selectorText, VISUAL_LIMITS.maxTextLength),
          declarations,
          provenance: "evidenced",
        },
        sourceLimit,
      );
      for (const property of Object.keys(declarations)) evidencedProperties.add(property);
      continue;
    }
    const nestedRules = (rule as CSSGroupingRule).cssRules;
    if (nestedRules !== undefined) {
      collectMatchingRules(
        element,
        nestedRules,
        properties,
        declarationLimit,
        sources,
        evidencedProperties,
        sourceLimit,
        signal,
      );
    }
  }
}

function readRuleDeclarations(
  style: CSSStyleDeclaration,
  allowed: ReadonlySet<string>,
  limit: number,
): Record<string, string> {
  const declarations: Record<string, string> = {};
  for (
    let index = 0;
    index < style.length && Object.keys(declarations).length < limit;
    index += 1
  ) {
    const property = style.item(index)?.trim().toLowerCase();
    if (property === undefined || !allowed.has(property)) continue;
    const value = readStyleValue(style, property);
    if (value.length > 0) declarations[property] = truncate(value, VISUAL_LIMITS.maxCssValueLength);
  }
  return declarations;
}

function addSource(sources: VisualStyleSource[], source: VisualStyleSource, limit: number): void {
  if (sources.length < limit) sources.push(source);
}

function isStyleRule(rule: CSSRule): rule is CSSStyleRule {
  return "selectorText" in rule && "style" in rule;
}

function collectionItem<T>(
  collection: { readonly length: number; item?: (index: number) => T | null } | readonly T[],
  index: number,
): T | null {
  if (Array.isArray(collection)) return collection[index] ?? null;
  const indexed = collection as { readonly length: number; item?: (index: number) => T | null };
  return indexed.item?.(index) ?? null;
}

export function styleSourceProvenance(source: StyleSource): StyleSourceProvenance {
  return "provenance" in source && source.provenance === "evidenced" ? "evidenced" : "unresolved";
}

function isAborted(signal: AbortSignal | undefined): boolean {
  return signal?.aborted === true;
}
