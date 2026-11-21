import type { ComponentDebugBus } from "../../runtime/core/index.js";
import { observeInspectionRoots } from "../../runtime/react/index.js";
import {isInspectionToolNode} from "../../runtime/react/dom/InspectionRoots.js";

interface ObserverPort {
  disconnect(): void;
}

interface MutationObserverPort extends ObserverPort {
  observe(target: Node, options?: MutationObserverInit): void;
  takeRecords?(): readonly MutationRecord[];
}

interface ResizeObserverPort extends ObserverPort {
  observe(target: Element): void;
}

export interface ClientVisualFreshnessLifecycleOptions {
  readonly bus: Pick<ComponentDebugBus, "invalidateAllComponentVisuals">;
  readonly document?: Document;
  readonly window?: Window;
  readonly mutationObserverFactory?: (callback: MutationCallback) => MutationObserverPort;
  readonly resizeObserverFactory?: (callback: ResizeObserverCallback) => ResizeObserverPort;
}

export interface ClientVisualFreshnessLifecycle {
  activate(): unknown;
  ensureFresh(): void;
  getVisualRevision(): number;
  dispose(): unknown;
}

const SCROLL_LISTENER_OPTIONS: AddEventListenerOptions = { capture: true, passive: true };
const RESIZE_LISTENER_OPTIONS: AddEventListenerOptions = { passive: true };

/** Maps browser layout changes to Core cache invalidation without collecting visual data. */
export function createClientVisualFreshnessLifecycle(
  options: ClientVisualFreshnessLifecycleOptions,
): ClientVisualFreshnessLifecycle {
  let cleanup: Array<() => void> = [];
  let activated = false;
  let disposed = false;
  let mutationObserver: MutationObserverPort | undefined;
  let signature: LayoutSignature | undefined;
  let visualRevision = 0;

  return { activate, ensureFresh, getVisualRevision: () => visualRevision, dispose };

  function activate(): unknown {
    if (disposed) throw new Error("Cannot activate disposed visual freshness");
    if (activated) return undefined;
    activated = true;

    const document = options.document ?? globalThis.document;
    const window = options.window ?? document?.defaultView ?? globalThis.window;
    if (document === undefined || window === undefined) return undefined;
    signature = readLayoutSignature(document, window);

    const invalidate = (): void => {
      if (!activated || disposed) return;
      signature = readLayoutSignature(document, window);
      visualRevision = nextRevision(visualRevision);
      try {
        options.bus.invalidateAllComponentVisuals();
      } catch {
        // Browser callbacks cannot surface cleanup or invalidation errors to callers.
      }
    };

    try {
      window.addEventListener("scroll", invalidate, SCROLL_LISTENER_OPTIONS);
      cleanup.push(() => window.removeEventListener("scroll", invalidate, SCROLL_LISTENER_OPTIONS));

      window.addEventListener("resize", invalidate, RESIZE_LISTENER_OPTIONS);
      cleanup.push(() => window.removeEventListener("resize", invalidate, RESIZE_LISTENER_OPTIONS));

      mutationObserver = createMutationObserver(window, options, invalidate);
      if (mutationObserver !== undefined) {
        cleanup.push(() => mutationObserver?.disconnect());
        let initial = true;
        let shadowScrollCleanup: Array<() => void> = [];
        cleanup.push(() => { cleanupFunctions(shadowScrollCleanup); });
        const unsubscribe = observeInspectionRoots(document, (roots) => {
          const pending = mutationObserver?.takeRecords?.() ?? [];
          if (!initial || hasVisualMutation(pending)) invalidate();
          if (!initial) mutationObserver?.disconnect();
          cleanupFunctions(shadowScrollCleanup);
          shadowScrollCleanup = [];
          for (const root of roots) {
            mutationObserver?.observe(root, {
              attributes: true,
              characterData: true,
              childList: true,
              subtree: true,
            });
            if (root !== document) {
              root.addEventListener("scroll", invalidate, SCROLL_LISTENER_OPTIONS);
              root.addEventListener("slotchange", invalidate);
              shadowScrollCleanup.push(() => {
                root.removeEventListener("scroll", invalidate, SCROLL_LISTENER_OPTIONS);
                root.removeEventListener("slotchange", invalidate);
              });
            }
          }
          initial = false;
        });
        cleanup.push(unsubscribe);
      }

      const resizeObserver = createResizeObserver(window, options, invalidate);
      const documentElement = document.documentElement;
      if (resizeObserver !== undefined && documentElement !== null) {
        cleanup.push(() => resizeObserver.disconnect());
        resizeObserver.observe(documentElement);
      }
      return undefined;
    } catch (error) {
      activated = false;
      const rollbackError = cleanupFunctions(cleanup);
      cleanup = [];
      return rollbackError ?? error;
    }
  }

  function ensureFresh(): void {
    if (!activated || disposed) return;
    const document = options.document ?? globalThis.document;
    const window = options.window ?? document?.defaultView ?? globalThis.window;
    if (document === undefined || window === undefined) return;

    const nextSignature = readLayoutSignature(document, window);
    const mutationRecords = mutationObserver?.takeRecords?.() ?? [];
    if (!sameSignature(signature, nextSignature) || hasVisualMutation(mutationRecords)) {
      signature = nextSignature;
      visualRevision = nextRevision(visualRevision);
      try {
        options.bus.invalidateAllComponentVisuals();
      } catch {
        // Request freshness is best effort when the Core bus is already tearing down.
      }
    }
  }

  function dispose(): unknown {
    if (disposed) return undefined;
    disposed = true;
    activated = false;
    const error = cleanupFunctions(cleanup);
    cleanup = [];
    mutationObserver = undefined;
    signature = undefined;
    return error;
  }
}

interface LayoutSignature {
  readonly scrollX: number;
  readonly scrollY: number;
  readonly innerWidth: number;
  readonly innerHeight: number;
  readonly documentWidth: number;
  readonly documentHeight: number;
}

function readLayoutSignature(document: Document, window: Window): LayoutSignature | undefined {
  const root = document.documentElement;
  const values = [
    window.scrollX,
    window.scrollY,
    window.innerWidth,
    window.innerHeight,
    root?.clientWidth ?? 0,
    root?.clientHeight ?? 0,
  ];
  if (values.some((value) => typeof value !== "number" || !Number.isFinite(value))) {
    return undefined;
  }
  return {
    scrollX: values[0] ?? 0,
    scrollY: values[1] ?? 0,
    innerWidth: values[2] ?? 0,
    innerHeight: values[3] ?? 0,
    documentWidth: values[4] ?? 0,
    documentHeight: values[5] ?? 0,
  };
}

function sameSignature(
  left: LayoutSignature | undefined,
  right: LayoutSignature | undefined,
): boolean {
  if (left === undefined || right === undefined) return left === right;
  return (
    left.scrollX === right.scrollX &&
    left.scrollY === right.scrollY &&
    left.innerWidth === right.innerWidth &&
    left.innerHeight === right.innerHeight &&
    left.documentWidth === right.documentWidth &&
    left.documentHeight === right.documentHeight
  );
}

function createMutationObserver(
  window: Window,
  options: ClientVisualFreshnessLifecycleOptions,
  invalidate: () => void,
): MutationObserverPort | undefined {
  const callback: MutationCallback = (records) => {
    if (hasVisualMutation(records)) invalidate();
  };
  if (options.mutationObserverFactory !== undefined) {
    return options.mutationObserverFactory(callback);
  }
  const observerConstructor = Reflect.get(window, "MutationObserver");
  if (typeof observerConstructor !== "function") return undefined;
  return new (observerConstructor as new (callback: MutationCallback) => MutationObserverPort)(
    callback,
  );
}

/** Ignore observer UI and insertion/removal of the screenshot provider's isolated root.
 * Business nodes in the same batch, business root attribute changes and layout events
 * still invalidate captures. Renderer internals live in that root's closed shadow. */
function hasVisualMutation(records: readonly MutationRecord[]): boolean {
  // html2canvas-pro 2.5.1 performs one synchronous range-measurement probe in
  // the original body. Only a complete insert/remove pair in this delivery is
  // inert; a persistent or changed lookalike remains a business mutation.
  const added = new Set<Node>();
  const removed = new Set<Node>();
  for (const record of records) {
    if (record.type !== "childList" || record.target !== record.target.ownerDocument?.body)
      continue;
    for (const node of record.addedNodes) if (isRendererRangeProbe(node)) added.add(node);
    for (const node of record.removedNodes) if (isRendererRangeProbe(node)) removed.add(node);
  }
  const probes = new Set([...added].filter((node) => removed.has(node)));
  return records.some((record) => isVisualMutation(record, probes));
}

function isVisualMutation(record: MutationRecord, probes: ReadonlySet<Node>): boolean {
  if (isInspectionToolNode(record.target)) return false;
  if (record.type !== "childList") return true;
  if (probes.has(record.target)) return false;
  const changed = [...record.addedNodes, ...record.removedNodes];
  return (
    changed.length === 0 || changed.some((node) => !isInspectionToolNode(node) && !isScreenshotSandbox(node) && !probes.has(node))
  );
}

function isRendererRangeProbe(node: Node): boolean {
  if (node.nodeType !== 1 || node.isConnected) return false;
  const element = node as HTMLElement;
  if (
    element.tagName !== "BOUNDTEST" ||
    element.attributes.length !== 1 ||
    !element.hasAttribute("style")
  )
    return false;
  const style = element.style;
  if (style.display !== "block") return false;
  return (
    (style.length === 2 && style.height === "123px" && element.childNodes.length === 0) ||
    (style.length === 5 &&
      style.width === "50px" &&
      style.fontSize === "12px" &&
      style.letterSpacing === "0px" &&
      style.wordSpacing === "0px" &&
      element.childNodes.length === 1 &&
      element.firstChild?.nodeType === 3 &&
      element.textContent === "👨".repeat(10))
  );
}

function isScreenshotSandbox(node: Node): boolean {
  if (node.nodeType !== 1) return false;
  const element = node as HTMLElement;
  const style = element.style;
  return (
    element.tagName === "DIV" &&
    element.hasAttribute("data-dancingai-screenshot-sandbox") &&
    style.position === "fixed" &&
    style.width === "0px" &&
    style.height === "0px" &&
    style.overflow === "hidden" &&
    style.visibility === "hidden" &&
    style.contain === "strict"
  );
}

function createResizeObserver(
  window: Window,
  options: ClientVisualFreshnessLifecycleOptions,
  invalidate: () => void,
): ResizeObserverPort | undefined {
  const callback: ResizeObserverCallback = (entries) => {
    if (entries.length > 0) invalidate();
  };
  if (options.resizeObserverFactory !== undefined) {
    return options.resizeObserverFactory(callback);
  }
  const observerConstructor = Reflect.get(window, "ResizeObserver");
  if (typeof observerConstructor !== "function") return undefined;
  return new (observerConstructor as new (callback: ResizeObserverCallback) => ResizeObserverPort)(
    callback,
  );
}

function cleanupFunctions(functions: Array<() => void>): unknown {
  let firstError: unknown;
  for (const cleanup of functions.splice(0).reverse()) {
    try {
      cleanup();
    } catch (error) {
      firstError ??= error;
    }
  }
  return firstError;
}

function nextRevision(value: number): number {
  return value >= Number.MAX_SAFE_INTEGER ? 1 : value + 1;
}
