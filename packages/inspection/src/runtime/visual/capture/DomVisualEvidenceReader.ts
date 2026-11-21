import type { Rect, VisualBox } from "@dancingai/inspection-contracts/values";
import type {
  ComputedStyleOptions,
  StyleSourceOptions,
  StyleSourceResolver,
  VisualStyleSource,
  VisualViewport,
} from "../contracts.js";
import { VisualCaptureError as CaptureError, VISUAL_LIMITS } from "../contracts.js";
import type { ComputedStyleCollector } from "../style/ComputedStyleCollector.js";
import { normalizeLimit, truncate } from "../style/ComputedStyleCollector.js";

/** The live-read selection passed by the one borrowed-root coordinator. */
export interface RootEvidenceRequest {
  readonly rootIndex: number;
  readonly signal?: AbortSignal;
  readonly includeChildren: boolean;
  readonly includeDom: boolean;
  readonly computedStyle?: ComputedStyleOptions;
  readonly styleSources?: StyleSourceOptions;
  readonly maxBoxes: number;
  readonly maxCssProperties: number;
  readonly maxStyleSources: number;
}

/** Browser evidence copied before the borrowed-root callback returns. */
export interface VisualRootEvidence {
  readonly box: VisualBox;
  readonly childBoxes: readonly VisualBox[];
  readonly domBoxes: readonly VisualBox[];
  readonly computedStyle?: Record<string, string>;
  readonly styleSources?: readonly VisualStyleSource[];
}

export interface DomVisualEvidenceReaderOptions {
  readonly document?: Document;
  readonly computedStyles: ComputedStyleCollector;
  readonly styleSources: StyleSourceResolver;
  readonly maxBoxes: number;
  readonly maxCssProperties: number;
  readonly maxStyleSources: number;
  readonly maxDomDepth: number;
}

/**
 * Internal synchronous DOM/CSSOM reader. It never owns a request and never
 * exposes a live browser object to callers.
 */
export class DomVisualEvidenceReader {
  readonly #document: Document | undefined;
  readonly #computedStyles: ComputedStyleCollector;
  readonly #styleSources: StyleSourceResolver;
  readonly #maxBoxes: number;
  readonly #maxCssProperties: number;
  readonly #maxStyleSources: number;
  readonly #maxDomDepth: number;

  constructor(options: DomVisualEvidenceReaderOptions) {
    this.#document = options.document;
    this.#computedStyles = options.computedStyles;
    this.#styleSources = options.styleSources;
    this.#maxBoxes = options.maxBoxes;
    this.#maxCssProperties = options.maxCssProperties;
    this.#maxStyleSources = options.maxStyleSources;
    this.#maxDomDepth = options.maxDomDepth;
  }

  readViewport(element?: Element): VisualViewport {
    const ownerDocument = element?.ownerDocument ?? this.#document ?? getGlobalDocument();
    const view = ownerDocument?.defaultView ?? getGlobalWindow();
    const root = ownerDocument?.documentElement;
    const width = finitePositive(view?.innerWidth) || finitePositive(root?.clientWidth);
    const height = finitePositive(view?.innerHeight) || finitePositive(root?.clientHeight);
    if (width === undefined || height === undefined) {
      throw new CaptureError("viewport-unavailable");
    }
    const deviceScaleFactor = finitePositive(view?.devicePixelRatio) ?? 1;
    return { width, height, deviceScaleFactor };
  }

  readRoot(root: Element, request: RootEvidenceRequest): VisualRootEvidence {
    const boxLimit = normalizeLimit(request.maxBoxes, this.#maxBoxes);
    const childBoxes = request.includeChildren
      ? this.#collectChildBoxes(root, request.signal, boxLimit, request.rootIndex)
      : [];
    const domBoxes = request.includeDom
      ? this.#readKeyDomBoxes(root, boxLimit, request.signal)
      : [];
    const computedStyle =
      request.computedStyle === undefined
        ? undefined
        : this.#computedStyles.collect(root, {
            ...request.computedStyle,
            maxProperties: normalizeLimit(
              request.computedStyle.maxProperties ?? request.maxCssProperties,
              this.#maxCssProperties,
            ),
            ...signalOption(request.signal),
          });
    let styleSources: readonly VisualStyleSource[] | undefined;
    if (request.styleSources !== undefined) {
      if (typeof this.#styleSources.resolveSync !== "function") {
        throw new CaptureError("style-source-unavailable", undefined, {
          reason: "synchronous-resolver-required",
        });
      }
      styleSources = this.#styleSources
        .resolveSync(root, {
          ...request.styleSources,
          ...(Object.keys(computedStyle ?? {}).length > 0
            ? { properties: Object.keys(computedStyle ?? {}) }
            : {}),
          maxSources: normalizeLimit(
            request.styleSources.maxSources ?? request.maxStyleSources,
            this.#maxStyleSources,
          ),
          ...signalOption(request.signal),
        })
        .map(copyStyleSource);
    }
    ensureNotAborted(request.signal);
    const box = this.#toBox(root, `root:${request.rootIndex}`, request.signal);
    ensureNotAborted(request.signal);
    return {
      box,
      childBoxes,
      domBoxes,
      ...(computedStyle === undefined ? {} : { computedStyle }),
      ...(styleSources === undefined ? {} : { styleSources }),
    };
  }

  #collectChildBoxes(
    root: Element,
    signal: AbortSignal | undefined,
    limit: number,
    rootIndex: number,
  ): VisualBox[] {
    const children = readChildren(root);
    const boxes: VisualBox[] = [];
    for (let index = 0; index < children.length && boxes.length < limit; index += 1) {
      ensureNotAborted(signal);
      const child = children[index];
      if (child !== undefined)
        boxes.push(this.#toBox(child, `child:${rootIndex}:${index}`, signal));
    }
    return boxes;
  }

  #readKeyDomBoxes(root: Element, limit: number, signal?: AbortSignal): VisualBox[] {
    if (limit === 0 || isAborted(signal)) return [];
    const boxes: VisualBox[] = [];
    const seen = new Set<Element>();
    const visit = (element: Element, depth: number, path: string): void => {
      if (
        boxes.length >= limit ||
        seen.has(element) ||
        depth > this.#maxDomDepth ||
        isAborted(signal)
      )
        return;
      seen.add(element);
      if (depth === 0 || depth === 1 || isKeyDomElement(element)) {
        boxes.push(this.#toBox(element, `dom:${path}`, signal));
      }
      if (depth >= this.#maxDomDepth) return;
      const children = readChildren(element);
      for (let index = 0; index < children.length && boxes.length < limit; index += 1) {
        if (isAborted(signal)) return;
        const child = children[index];
        if (child !== undefined) visit(child, depth + 1, `${path}.${index}`);
      }
    };
    visit(root, 0, "0");
    return boxes;
  }

  #toBox(element: Element, fallbackId: string, signal?: AbortSignal): VisualBox {
    const rect = readElementRect(element);
    const style = this.#computedStyles.collect(element, {
      properties: ["display", "visibility", "opacity"],
      maxProperties: 3,
      ...signalOption(signal),
    });
    const box: VisualBox = {
      ...rect,
      id: elementIdentifier(element, fallbackId),
      visible: isVisible(rect, style),
    };
    const label = elementLabel(element);
    if (label !== undefined) box.label = label;
    return box;
  }
}

function readChildren(element: Element): Element[] {
  const children = element.children;
  if (children === undefined) return [];
  return Array.from(children).filter(isElement);
}

function isKeyDomElement(element: Element): boolean {
  const tag = element.tagName?.toLowerCase() ?? "";
  if (
    [
      "a",
      "article",
      "button",
      "form",
      "h1",
      "h2",
      "h3",
      "h4",
      "h5",
      "h6",
      "img",
      "input",
      "label",
      "li",
      "main",
      "nav",
      "ol",
      "select",
      "section",
      "table",
      "textarea",
      "ul",
    ].includes(tag)
  )
    return true;
  return Boolean(
    element.getAttribute?.("role") ||
      element.getAttribute?.("aria-label") ||
      element.getAttribute?.("data-dancingai-element-id"),
  );
}

function elementIdentifier(element: Element, fallback: string): string {
  const explicit = element.getAttribute?.("data-dancingai-element-id") ?? element.id;
  return canonicalBoxId(explicit, fallback);
}

function elementLabel(element: Element): string | undefined {
  const label =
    element.getAttribute?.("aria-label")?.trim() ||
    element.getAttribute?.("role")?.trim() ||
    element.getAttribute?.("name")?.trim() ||
    element.textContent?.trim();
  return label === undefined || label.length === 0
    ? undefined
    : label.includes("\0")
      ? undefined
      : truncate(label.replace(/\s+/g, " "), VISUAL_LIMITS.maxTextLength);
}

function isVisible(rect: Rect, style: Record<string, string>): boolean {
  if (rect.width <= 0 || rect.height <= 0) return false;
  if (style.display === "none") return false;
  if (style.visibility === "hidden" || style.visibility === "collapse") return false;
  if (style.opacity === "0") return false;
  return true;
}

function canonicalBoxId(value: string | null | undefined, fallback: string): string {
  if (
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= VISUAL_LIMITS.maxSnapshotIdLength &&
    value.trim() === value &&
    !value.includes("\0")
  )
    return value;
  return fallback;
}

function copyStyleSource(source: VisualStyleSource): VisualStyleSource {
  return {
    ...source,
    ...(source.declarations === undefined ? {} : { declarations: { ...source.declarations } }),
  };
}

function readElementRect(element: Element): Rect {
  const rect = element.getBoundingClientRect?.();
  if (rect === undefined) return { x: 0, y: 0, width: 0, height: 0 };
  return {
    x: finiteOrZero(rect.x ?? rect.left),
    y: finiteOrZero(rect.y ?? rect.top),
    width: Math.max(0, finiteOrZero(rect.width)),
    height: Math.max(0, finiteOrZero(rect.height)),
  };
}

function finiteOrZero(value: number | undefined): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function finitePositive(value: number | undefined): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : undefined;
}

function isElement(value: unknown): value is Element {
  return typeof value === "object" && value !== null && "tagName" in value;
}

function getGlobalDocument(): Document | undefined {
  return (globalThis as { document?: Document }).document;
}

function getGlobalWindow(): Window | undefined {
  return (globalThis as { window?: Window }).window;
}

function ensureNotAborted(signal: AbortSignal | undefined): void {
  if (isAborted(signal)) throw new CaptureError("aborted");
}

function isAborted(signal: AbortSignal | undefined): boolean {
  return signal?.aborted === true;
}

function signalOption(
  signal: AbortSignal | undefined,
): { readonly signal: AbortSignal } | Record<never, never> {
  return signal === undefined ? {} : { signal };
}
