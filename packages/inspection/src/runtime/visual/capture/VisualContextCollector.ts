/** @aiPurpose Measure borrowed component geometry and assemble copied request-time visual evidence. */
import type { LayoutRelation, Rect, VisualBox, VisualTarget } from "@dancingai/inspection-contracts/values";
import { EvidenceVisualAnomalyDetector } from "../anomaly/VisualAnomalyDetector.js";
import type {
  CapturedVisualContext,
  CaptureVisualContextOptions,
  ComputedStyleOptions,
  EvidenceVisualAnomaly,
  LayoutRelationAnalyzer,
  StyleSourceOptions,
  StyleSourceResolver,
  VisualAnomalyDetector,
  VisualAnomalyOptions,
  VisualBoxOptions,
  VisualRelationOptions,
  VisualStyleSource,
  VisualTargetResolver,
} from "../contracts.js";
import { VISUAL_LIMITS, VisualCaptureError } from "../contracts.js";
import { EvidenceLayoutRelationAnalyzer } from "../relation/LayoutRelationAnalyzer.js";
import type {
  ScreenshotProvider,
  ScreenshotTargetScopeV1,
} from "../screenshot/ScreenshotBoundary.js";
import type { ComputedStyleCollector } from "../style/ComputedStyleCollector.js";
import { CuratedComputedStyleCollector, normalizeLimit } from "../style/ComputedStyleCollector.js";
import { EvidencedStyleSourceResolver } from "../style/StyleSourceResolver.js";
import {
  DomVisualEvidenceReader,
  type RootEvidenceRequest,
  type VisualRootEvidence,
} from "./DomVisualEvidenceReader.js";
import { assembleComponentContext, assembleRegionContext } from "./VisualContextAssembler.js";
import {
  finishVisualContextCapture,
  type VisualContextExtensionPorts,
} from "./VisualContextExtensions.js";
import {
  borrowComponentRoots,
  type ComponentRootBorrower,
  type VisualRootBorrowResult,
} from "./VisualRootBorrower.js";

/** Request-driven visual context collection; no import-time or background collection. */
export interface VisualContextCollector {
  captureComponent(
    componentId: string,
    options?: CaptureVisualContextOptions,
  ): Promise<CapturedVisualContext>;
  captureRegion(rect: Rect, options?: CaptureVisualContextOptions): Promise<CapturedVisualContext>;
  getComponentBox(componentId: string, options?: VisualBoxOptions): Promise<VisualBox>;
  getComponentComputedStyle(
    componentId: string,
    options?: ComputedStyleOptions,
  ): Promise<Record<string, string>>;
  getComponentStyleSources(
    componentId: string,
    options?: StyleSourceOptions,
  ): Promise<readonly VisualStyleSource[]>;
  getComponentRelations(
    componentId: string,
    options?: VisualRelationOptions,
  ): Promise<readonly LayoutRelation[]>;
  getComponentAnomalies(
    componentId: string,
    options?: VisualAnomalyOptions,
  ): Promise<readonly EvidenceVisualAnomaly[]>;
}

export type VisualContextCollectorPort = VisualContextCollector;

export interface DomVisualContextCollectorOptions {
  /** Preferred component-root capability. It borrows roots synchronously. */
  readonly rootBorrower?: ComponentRootBorrower;
  /** Compatibility input for pre-borrow callers; all reads still finish synchronously. */
  readonly targetResolver?: VisualTargetResolver;
  readonly document?: Document;
  readonly computedStyleCollector?: ComputedStyleCollector;
  /** A synchronous provenance-safe resolver is required for borrowed capture. */
  readonly styleSourceResolver?: StyleSourceResolver;
  readonly now?: () => number;
  readonly screenshotProvider?: ScreenshotProvider;
  readonly relationAnalyzer?: LayoutRelationAnalyzer;
  readonly anomalyDetector?: VisualAnomalyDetector;
  readonly maxBoxes?: number;
  readonly maxCssProperties?: number;
  readonly maxStyleSources?: number;
  readonly maxDomDepth?: number;
}

interface SynchronousComponentCapture {
  readonly context: CapturedVisualContext;
  readonly truncated: boolean;
  readonly screenshotScope?: ScreenshotTargetScopeV1;
}

interface ComponentEvidenceOptions {
  readonly computedStyle?: ComputedStyleOptions;
  readonly styleSources?: StyleSourceOptions;
}

/**
 * Browser-backed request coordinator. It owns one borrow/request authority and
 * immutable injected dependencies, but no retained browser or provider lifecycle.
 */
export class DomVisualContextCollector implements VisualContextCollector {
  readonly #document: Document | undefined;
  readonly #rootBorrower: ComponentRootBorrower | undefined;
  readonly #targetResolver: VisualTargetResolver | undefined;
  readonly #reader: DomVisualEvidenceReader;
  readonly #now: () => number;
  readonly #extensions: VisualContextExtensionPorts;
  readonly #maxBoxes: number;
  readonly #maxCssProperties: number;
  readonly #maxStyleSources: number;

  constructor(options: DomVisualContextCollectorOptions) {
    this.#document = options.document;
    if (options.rootBorrower === undefined && options.targetResolver === undefined) {
      throw new TypeError("A visual root borrower or target resolver is required");
    }
    this.#rootBorrower = options.rootBorrower;
    this.#targetResolver = options.targetResolver;
    this.#now = options.now ?? Date.now;
    this.#maxBoxes = normalizeLimit(options.maxBoxes, VISUAL_LIMITS.maxBoxes);
    this.#maxCssProperties = normalizeLimit(
      options.maxCssProperties,
      VISUAL_LIMITS.maxCssProperties,
    );
    this.#maxStyleSources = normalizeLimit(options.maxStyleSources, VISUAL_LIMITS.maxStyleSources);
    const computedStyles =
      options.computedStyleCollector ??
      new CuratedComputedStyleCollector(
        options.document === undefined ? {} : { document: options.document },
      );
    const styleSources =
      options.styleSourceResolver ??
      new EvidencedStyleSourceResolver(
        options.document === undefined ? {} : { document: options.document },
      );
    this.#reader = new DomVisualEvidenceReader({
      ...(options.document === undefined ? {} : { document: options.document }),
      computedStyles,
      styleSources,
      maxBoxes: this.#maxBoxes,
      maxCssProperties: this.#maxCssProperties,
      maxStyleSources: this.#maxStyleSources,
      maxDomDepth: normalizeLimit(options.maxDomDepth, 2),
    });
    this.#extensions = {
      relationAnalyzer: options.relationAnalyzer ?? new EvidenceLayoutRelationAnalyzer(),
      anomalyDetector: options.anomalyDetector ?? new EvidenceVisualAnomalyDetector(),
      ...(options.screenshotProvider === undefined
        ? {}
        : { screenshotProvider: options.screenshotProvider }),
      now: this.#now,
    };
  }

  async captureComponent(
    componentId: string,
    options: CaptureVisualContextOptions = {},
  ): Promise<CapturedVisualContext> {
    const target: VisualTarget = { type: "component", componentId };
    ensureNotAborted(options.signal, target);
    const synchronous = options.componentScope === "rendered-descendants"
      ? this.#captureRenderedComponent(target, options)
      : this.#rootBorrower === undefined
        ? this.#captureLegacyComponent(target, options)
        : this.#captureBorrowedComponent(target, options);
    ensureNotAborted(options.signal, target);
    return finishVisualContextCapture(
      target,
      synchronous.context,
      options,
      this.#extensions,
      synchronous.screenshotScope,
    );
  }

  async captureRegion(
    rect: Rect,
    options: CaptureVisualContextOptions = {},
  ): Promise<CapturedVisualContext> {
    ensureNotAborted(options.signal);
    const normalized = normalizeRect(rect);
    if (normalized === undefined) throw new VisualCaptureError("invalid-target");
    const target: VisualTarget = { type: "region", rect: normalized };
    const context = assembleRegionContext({
      target,
      rect: normalized,
      viewport: this.#reader.readViewport(),
      capturedAt: this.#now(),
    });
    ensureNotAborted(options.signal, target);
    return finishVisualContextCapture(target, context, options, this.#extensions, {
      kind: "explicit-region",
    });
  }

  async getComponentBox(componentId: string, options: VisualBoxOptions = {}): Promise<VisualBox> {
    const context = await this.captureComponent(componentId, {
      ...signalOption(options.signal),
      includeChildren: false,
      includeDom: false,
      includeComputedStyle: false,
      ...(options.maxBoxes === undefined ? {} : { maxBoxes: options.maxBoxes }),
    });
    if (context.componentBox === undefined) {
      throw new VisualCaptureError("target-not-found", { type: "component", componentId });
    }
    return context.componentBox;
  }

  async getComponentComputedStyle(
    componentId: string,
    options: ComputedStyleOptions = {},
  ): Promise<Record<string, string>> {
    const target: VisualTarget = { type: "component", componentId };
    ensureNotAborted(options.signal, target);
    const captureOptions: CaptureVisualContextOptions = {
      ...signalOption(options.signal),
      includeChildren: false,
      includeDom: false,
      includeComputedStyle: true,
      includeStyleSources: false,
      ...(options.maxProperties === undefined ? {} : { maxCssProperties: options.maxProperties }),
    };
    const synchronous = this.#captureComponentSync(target, captureOptions, {
      computedStyle: options,
    });
    ensureNotAborted(options.signal, target);
    return synchronous.context.computedStyle ?? {};
  }

  async getComponentStyleSources(
    componentId: string,
    options: StyleSourceOptions = {},
  ): Promise<readonly VisualStyleSource[]> {
    const target: VisualTarget = { type: "component", componentId };
    ensureNotAborted(options.signal, target);
    const captureOptions: CaptureVisualContextOptions = {
      ...signalOption(options.signal),
      includeChildren: false,
      includeDom: false,
      includeComputedStyle: true,
      includeStyleSources: true,
      ...(options.maxSources === undefined ? {} : { maxStyleSources: options.maxSources }),
    };
    const synchronous = this.#captureComponentSync(target, captureOptions, {
      computedStyle: computedStyleOptionsForSources(options),
      styleSources: options,
    });
    ensureNotAborted(options.signal, target);
    return synchronous.context.styleSources ?? [];
  }

  async getComponentRelations(
    componentId: string,
    options: VisualRelationOptions = {},
  ): Promise<readonly LayoutRelation[]> {
    const context = await this.captureComponent(componentId, {
      includeChildren: true,
      includeDom: true,
      includeComputedStyle: false,
      includeStyleSources: false,
      includeRelations: true,
      ...(options.maxRelations === undefined ? {} : { maxRelations: options.maxRelations }),
    });
    return context.relations ?? [];
  }

  async getComponentAnomalies(
    componentId: string,
    options: VisualAnomalyOptions = {},
  ): Promise<readonly EvidenceVisualAnomaly[]> {
    const context = await this.captureComponent(componentId, {
      includeChildren: true,
      includeDom: true,
      includeComputedStyle: true,
      includeStyleSources: false,
      includeAnomalies: true,
      ...(options.detectors === undefined ? {} : { detectors: options.detectors }),
      ...(options.maxAnomalies === undefined ? {} : { maxAnomalies: options.maxAnomalies }),
    });
    return context.anomalies ?? [];
  }

  #captureComponentSync(
    target: VisualTarget & { readonly type: "component" },
    options: CaptureVisualContextOptions,
    evidenceOptions: ComponentEvidenceOptions = {},
  ): SynchronousComponentCapture {
    return this.#rootBorrower === undefined
      ? this.#captureLegacyComponent(target, options, evidenceOptions)
      : this.#captureBorrowedComponent(target, options, evidenceOptions);
  }

  #captureRenderedComponent(
    target: VisualTarget & { readonly type: "component" },
    options: CaptureVisualContextOptions,
  ): SynchronousComponentCapture {
    const borrower = this.#rootBorrower;
    // Older injected ports retain their exact-root behavior and cannot manufacture
    // a rendered-descendant proof from an overview or cached component box.
    if (borrower === undefined || !("withRenderedComponentDomRoots" in borrower) ||
        borrower.withRenderedComponentDomRoots === undefined) {
      return this.#captureComponentSync(target, options);
    }
    const evidence: VisualRootEvidence[] = [];
    let viewport: ReturnType<DomVisualEvidenceReader["readViewport"]> | undefined;
    let failure: unknown;
    let measured = 0;
    let document: Document | undefined = this.#document;
    const geometryOptions = { ...options, includeChildren: false, includeDom: false,
      includeComputedStyle: false, includeStyleSources: false };
    const result = borrower.withRenderedComponentDomRoots(target.componentId, (root) => {
      if (failure !== undefined) return;
      try {
        ensureNotAborted(options.signal, target);
        if (++measured > VISUAL_LIMITS.maxRoots || !root.isConnected ||
            (document !== undefined && root.ownerDocument !== document)) {
          throw new VisualCaptureError("target-not-found", target);
        }
        document = root.ownerDocument;
        const currentViewport = this.#reader.readViewport(root);
        if (viewport !== undefined && (viewport.width !== currentViewport.width ||
            viewport.height !== currentViewport.height ||
            viewport.deviceScaleFactor !== currentViewport.deviceScaleFactor)) {
          throw new VisualCaptureError("association-stale", target);
        }
        viewport = currentViewport;
        const item = this.#reader.readRoot(root, this.#rootEvidenceRequest(geometryOptions, measured - 1, {}));
        if (!root.isConnected) throw new VisualCaptureError("target-not-found", target);
        const box = item.box;
        // Offscreen roots cannot bridge an otherwise empty viewport into a false
        // visible target; hidden/zero-area roots never contribute to the union.
        if (box.visible && box.width > 0 && box.height > 0 &&
            box.x < viewport.width && box.y < viewport.height &&
            box.x + box.width > 0 && box.y + box.height > 0) evidence.push(item);
        ensureNotAborted(options.signal, target);
      } catch (error) { failure = error; }
    });
    if (failure !== undefined) throw failure;
    ensureNotAborted(options.signal, target);
    if (result.status !== "ok") throw mapBorrowFailure(target, result);
    if (result.value.truncated || measured !== result.value.visited ||
        evidence.length === 0 || viewport === undefined) {
      throw new VisualCaptureError("target-not-found", target);
    }
    const screenshotScope: ScreenshotTargetScopeV1 = result.value.basis === "component-dom" && measured === 1
      ? { kind: "single-render-root" }
      : { kind: "rendered-descendant-dom", rootCount: evidence.length };
    const context = assembleComponentContext({ target, viewport, roots: evidence,
      capturedAt: this.#now(), truncated: false, options: geometryOptions,
      maxBoxes: this.#maxBoxes, maxStyleSources: this.#maxStyleSources });
    return { context: { ...context, screenshotScope }, truncated: false, screenshotScope };
  }

  #captureLegacyComponent(
    target: VisualTarget & { readonly type: "component" },
    options: CaptureVisualContextOptions,
    evidenceOptions: ComponentEvidenceOptions = {},
  ): SynchronousComponentCapture {
    const roots = (this.#targetResolver?.resolveComponent(target.componentId) ?? []).filter(
      isElement,
    );
    if (roots.length === 0) throw new VisualCaptureError("target-not-found", target);
    return this.#captureResolvedSync(target, roots, options, evidenceOptions);
  }

  #captureBorrowedComponent(
    target: VisualTarget & { readonly type: "component" },
    options: CaptureVisualContextOptions,
    evidenceOptions: ComponentEvidenceOptions = {},
  ): SynchronousComponentCapture {
    const evidence: VisualRootEvidence[] = [];
    let viewport: ReturnType<DomVisualEvidenceReader["readViewport"]> | undefined;
    let truncated = false;
    let aborted = false;
    let failure: unknown;
    const visit = (root: Element): void => {
      if (failure !== undefined) return;
      if (isAborted(options.signal)) {
        aborted = true;
        return;
      }
      if (evidence.length >= VISUAL_LIMITS.maxRoots) {
        truncated = true;
        return;
      }
      try {
        if (viewport === undefined) viewport = this.#reader.readViewport(root);
        evidence.push(
          this.#reader.readRoot(
            root,
            this.#rootEvidenceRequest(options, evidence.length, evidenceOptions),
          ),
        );
        if (isAborted(options.signal)) aborted = true;
      } catch (error) {
        failure = error;
      }
    };
    const borrowResult = borrowComponentRoots(
      this.#rootBorrower as ComponentRootBorrower,
      target.componentId,
      visit,
    );
    if (failure !== undefined) throw failure;
    if (aborted || isAborted(options.signal)) throw new VisualCaptureError("aborted", target);
    if (borrowResult.status !== "ok") throw mapBorrowFailure(target, borrowResult);
    if (evidence.length === 0) throw new VisualCaptureError("target-not-found", target);
    if (borrowResult.value.truncated) truncated = true;
    if (viewport === undefined) throw new VisualCaptureError("viewport-unavailable", target);
    const scopeProven =
      !truncated &&
      borrowResult.value.visited === 1 &&
      evidence.length === 1 &&
      evidence[0]?.box.visible === true;
    return {
      context: assembleComponentContext({
        target,
        viewport,
        roots: evidence,
        capturedAt: this.#now(),
        truncated,
        options,
        maxBoxes: normalizeLimit(options.maxBoxes, this.#maxBoxes),
        maxStyleSources: normalizeLimit(options.maxStyleSources, this.#maxStyleSources),
      }),
      truncated,
      ...(scopeProven ? { screenshotScope: { kind: "single-render-root" as const } } : {}),
    };
  }

  #captureResolvedSync(
    target: VisualTarget & { readonly type: "component" },
    roots: readonly Element[],
    options: CaptureVisualContextOptions,
    evidenceOptions: ComponentEvidenceOptions,
  ): SynchronousComponentCapture {
    ensureNotAborted(options.signal, target);
    const evidence: VisualRootEvidence[] = [];
    const limitedRoots = roots.slice(0, VISUAL_LIMITS.maxRoots);
    for (let index = 0; index < limitedRoots.length; index += 1) {
      ensureNotAborted(options.signal, target);
      const root = limitedRoots[index];
      if (root !== undefined) {
        evidence.push(
          this.#reader.readRoot(root, this.#rootEvidenceRequest(options, index, evidenceOptions)),
        );
      }
    }
    if (evidence.length === 0) throw new VisualCaptureError("target-not-found", target);
    const truncated = roots.length > limitedRoots.length;
    return {
      context: assembleComponentContext({
        target,
        viewport: this.#reader.readViewport(limitedRoots[0]),
        roots: evidence,
        capturedAt: this.#now(),
        truncated,
        options,
        maxBoxes: normalizeLimit(options.maxBoxes, this.#maxBoxes),
        maxStyleSources: normalizeLimit(options.maxStyleSources, this.#maxStyleSources),
      }),
      truncated,
      // A legacy resolver does not expose the borrow summary required by the
      // host-authoritative scope proof, so correlation mode fails closed.
    };
  }

  #rootEvidenceRequest(
    options: CaptureVisualContextOptions,
    rootIndex: number,
    evidenceOptions: ComponentEvidenceOptions,
  ): RootEvidenceRequest {
    const includeComputedStyle = rootIndex === 0 && options.includeComputedStyle !== false;
    const includeStyleSources = rootIndex === 0 && options.includeStyleSources === true;
    return {
      rootIndex,
      ...signalOption(options.signal),
      includeChildren: options.includeChildren !== false,
      includeDom: options.includeDom !== false,
      ...(includeComputedStyle ? { computedStyle: evidenceOptions.computedStyle ?? {} } : {}),
      ...(includeStyleSources ? { styleSources: evidenceOptions.styleSources ?? {} } : {}),
      maxBoxes: normalizeLimit(options.maxBoxes, this.#maxBoxes),
      maxCssProperties: normalizeLimit(options.maxCssProperties, this.#maxCssProperties),
      maxStyleSources: normalizeLimit(options.maxStyleSources, this.#maxStyleSources),
    };
  }
}

export type BrowserVisualContextCollector = DomVisualContextCollector;
export const BrowserVisualContextCollector = DomVisualContextCollector;
export type RequestVisualContextCollector = DomVisualContextCollector;
export const RequestVisualContextCollector = DomVisualContextCollector;

export function createVisualContextCollector(
  options: DomVisualContextCollectorOptions,
): DomVisualContextCollector {
  return new DomVisualContextCollector(options);
}

function normalizeRect(rect: Rect): Rect | undefined {
  if (
    !Number.isFinite(rect.x) ||
    !Number.isFinite(rect.y) ||
    !Number.isFinite(rect.width) ||
    !Number.isFinite(rect.height) ||
    rect.width < 0 ||
    rect.height < 0
  )
    return undefined;
  return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
}

function isElement(value: unknown): value is Element {
  return typeof value === "object" && value !== null && "tagName" in value;
}

function ensureNotAborted(signal: AbortSignal | undefined, target?: VisualTarget): void {
  if (isAborted(signal)) throw new VisualCaptureError("aborted", target);
}

function isAborted(signal: AbortSignal | undefined): boolean {
  return signal?.aborted === true;
}

function signalOption(
  signal: AbortSignal | undefined,
): { readonly signal: AbortSignal } | Record<never, never> {
  return signal === undefined ? {} : { signal };
}

function computedStyleOptionsForSources(options: StyleSourceOptions): ComputedStyleOptions {
  return {
    ...signalOption(options.signal),
    ...(options.properties === undefined ? {} : { properties: options.properties }),
    includeCustomProperties:
      options.properties?.some((property) => property.trim().startsWith("--")) === true,
  };
}

function mapBorrowFailure(
  target: VisualTarget,
  result: Exclude<VisualRootBorrowResult<unknown>, { readonly status: "ok" }>,
): VisualCaptureError {
  switch (result.status) {
    case "not-found":
      return new VisualCaptureError(
        result.reason === "component-not-found" ? "target-not-found" : "association-not-found",
        target,
        { reason: result.reason },
      );
    case "unavailable":
      return new VisualCaptureError("association-unavailable", target, { reason: result.reason });
    case "unsupported":
      return new VisualCaptureError("association-unsupported", target, {
        reason: result.reason,
        ...(result.detail === undefined ? {} : { detail: result.detail }),
      });
    case "stale":
      return new VisualCaptureError("association-stale", target, { reason: result.reason });
    case "released":
      return new VisualCaptureError("association-released", target, { reason: result.reason });
    case "disposed":
      return new VisualCaptureError("association-disposed", target, { reason: result.reason });
    case "error":
      return new VisualCaptureError("association-error", target, {
        reason: result.reason,
        ...(result.detail === undefined ? {} : { detail: result.detail }),
      });
  }
}
