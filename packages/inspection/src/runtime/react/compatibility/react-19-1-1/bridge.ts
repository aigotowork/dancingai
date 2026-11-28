import { inspectionContains, inspectionDocument, isInspectionToolNode, observeInspectionRoots } from "../../dom/InspectionRoots.js";
import { isSupportedReactDomVersion } from "../renderer-policy.js";
import { findHostRoot, isObjectLike, probeFiberRoot } from "./FiberLayout.js";

export interface ReactRendererEvidence {
  readonly rendererId: string | number;
  readonly rendererPackageName: string;
  readonly version?: string;
  readonly reconcilerVersion?: string;
  readonly supported: boolean;
}

export interface ReactCommitRootSignal {
  readonly rendererId: string | number;
  readonly root: object;
}

export interface ReactCommitBridge {
  readonly evidence: readonly ReactRendererEvidence[];
  readonly hasVersionEvidence: boolean;
  readonly hasSupportedRenderer: boolean;
  readonly supportedReactVersions?: readonly string[];
  dispose(): void;
}

interface HookLike {
  supportsFiber?: unknown;
  isDisabled?: unknown;
  inject?: (internals: unknown) => unknown;
  onCommitFiberRoot?: (...args: unknown[]) => unknown;
  onCommitFiberUnmount?: (...args: unknown[]) => unknown;
  renderers?: unknown;
  _renderers?: unknown;
  [key: string]: unknown;
}

export function installReactCommitBridge(
  onCommit: (signal: ReactCommitRootSignal | undefined) => void,
  onEvidence: (evidence: ReactRendererEvidence) => void,
  scope: Document | ShadowRoot,
  onDomChange: () => void = () => onCommit(undefined),
): ReactCommitBridge {
  const evidence = new Map<string, ReactRendererEvidence>();
  const wrapped: Array<{ hook: HookLike; key: string; original: unknown; wrapper: unknown }> = [];
  let disposed = false;
  // A separate React root outside the configured DOM scope (for example the
  // page tool in a closed shadow tree) must not invalidate business revisions.
  // Previously observed roots still invalidate when detached or unmounted.
  const observesRoot = (root: object): boolean => {
    const probe = probeFiberRoot(root);
    if ("detail" in probe) return true;
    const container = probe.container;
    if (isObjectLike(container) && "nodeType" in container && isInspectionToolNode(container as unknown as Node)) return false;
    if (!isObjectLike(container) || !("nodeType" in container) || !("isConnected" in container) || !container.isConnected) return true;
    try {
      if (!inspectionContains(scope, container as unknown as Node)) return false;
    } catch { return true; }
    return true;
  };

  const recordEvidence = (
    rendererId: unknown,
    internals: unknown,
  ): ReactRendererEvidence | undefined => {
    if (!isObjectLike(internals)) return undefined;
    const value = internals as Record<string, unknown>;
    const packageName =
      typeof value.rendererPackageName === "string" ? value.rendererPackageName : "";
    const rendererEvidence: ReactRendererEvidence = {
      rendererId: toRendererId(rendererId),
      rendererPackageName: packageName,
      ...(typeof value.version === "string" ? { version: value.version } : {}),
      ...(typeof value.reconcilerVersion === "string"
        ? { reconcilerVersion: value.reconcilerVersion }
        : {}),
      supported:
        packageName === "react-dom" &&
        isSupportedReactDomVersion(value.version, value.reconcilerVersion),
    };
    evidence.set(String(rendererEvidence.rendererId), rendererEvidence);
    onEvidence(rendererEvidence);
    return rendererEvidence;
  };

  const globalObject = globalThis as typeof globalThis & {
    __REACT_DEVTOOLS_GLOBAL_HOOK__?: HookLike | undefined;
  };
  const existingHook = globalObject.__REACT_DEVTOOLS_GLOBAL_HOOK__;
  const hook = existingHook ?? createMinimalHook(globalObject);
  if (existingHook === undefined) globalObject.__REACT_DEVTOOLS_GLOBAL_HOOK__ = hook;

  scanRendererRegistry(hook, recordEvidence);
  if (hook.inject !== undefined) {
    const original = hook.inject;
    const wrapper = function (this: unknown, ...args: unknown[]): unknown {
      const result = Reflect.apply(original, this, args);
      recordEvidence(result, args[0]);
      return result;
    };
    if (replaceHookMethod(hook, "inject", original, wrapper)) {
      wrapped.push({ hook, key: "inject", original, wrapper });
    }
  }

  const originalCommit = hook.onCommitFiberRoot;
  const commitWrapper = function (this: unknown, ...args: unknown[]): unknown {
    let result: unknown;
    try {
      result =
        typeof originalCommit === "function"
          ? Reflect.apply(originalCommit, this, args)
          : undefined;
    } finally {
      const rendererId = toRendererId(args[0]);
      const root = args[1];
      if (!disposed && isObjectLike(root) && observesRoot(root)) {
        const item = { rendererId, root };
        onCommit(item);
      }
    }
    return result;
  };
  if (replaceHookMethod(hook, "onCommitFiberRoot", originalCommit, commitWrapper)) {
    wrapped.push({
      hook,
      key: "onCommitFiberRoot",
      original: originalCommit,
      wrapper: commitWrapper,
    });
  }

  const originalUnmount = hook.onCommitFiberUnmount;
  const unmountWrapper = function (this: unknown, ...args: unknown[]): unknown {
    let result: unknown;
    try {
      result =
        typeof originalUnmount === "function"
          ? Reflect.apply(originalUnmount, this, args)
          : undefined;
    } finally {
      if (!disposed) {
        const fiber = args[1];
        const hostRoot = isObjectLike(fiber) ? findHostRoot(fiber) : undefined;
        const root = hostRoot?.stateNode;
        if (!isObjectLike(root) || observesRoot(root)) onCommit(undefined);
      }
    }
    return result;
  };
  if (replaceHookMethod(hook, "onCommitFiberUnmount", originalUnmount, unmountWrapper)) {
    wrapped.push({
      hook,
      key: "onCommitFiberUnmount",
      original: originalUnmount,
      wrapper: unmountWrapper,
    });
  }

  const observer = createMutationObserver(scope, () => {
    if (!disposed) onDomChange();
  });

  return {
    get evidence() {
      return [...evidence.values()];
    },
    get hasVersionEvidence() {
      return evidence.size > 0;
    },
    get hasSupportedRenderer() {
      return [...evidence.values()].some((entry) => entry.supported);
    },
    get supportedReactVersions() {
      return [
        ...new Set(
          [...evidence.values()].flatMap((entry) =>
            entry.supported && entry.version !== undefined ? [entry.version] : [],
          ),
        ),
      ].sort();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      observer?.();
      for (const entry of wrapped) {
        if (entry.hook[entry.key] === entry.wrapper) {
          replaceHookMethod(entry.hook, entry.key, entry.wrapper, entry.original);
        }
      }
      evidence.clear();
      if (existingHook === undefined && globalObject.__REACT_DEVTOOLS_GLOBAL_HOOK__ === hook) {
        try {
          delete globalObject.__REACT_DEVTOOLS_GLOBAL_HOOK__;
        } catch {
          globalObject.__REACT_DEVTOOLS_GLOBAL_HOOK__ = undefined;
        }
      }
    },
  };
}

function createMinimalHook(
  globalObject: typeof globalThis & { __REACT_DEVTOOLS_GLOBAL_HOOK__?: HookLike | undefined },
): HookLike {
  let nextRendererId = 0;
  const renderers = new Map<string | number, unknown>();
  const hook: HookLike = {
    supportsFiber: true,
    renderers,
    inject(internals) {
      const id = ++nextRendererId;
      renderers.set(id, internals);
      return id;
    },
  };
  void globalObject;
  return hook;
}

function scanRendererRegistry(
  hook: HookLike,
  recordEvidence: (rendererId: unknown, internals: unknown) => void,
): void {
  for (const key of ["renderers", "_renderers"] as const) {
    const registry = hook[key];
    if (registry instanceof Map) {
      for (const [rendererId, internals] of registry.entries())
        recordEvidence(rendererId, internals);
    } else if (isObjectLike(registry)) {
      for (const [rendererId, internals] of Object.entries(registry)) {
        recordEvidence(rendererId, internals);
      }
    }
  }
}

function replaceHookMethod(
  hook: HookLike,
  key: string,
  expected: unknown,
  replacement: unknown,
): boolean {
  if (hook[key] !== expected) return false;
  try {
    hook[key] = replacement;
    return hook[key] === replacement;
  } catch {
    return false;
  }
}

function toRendererId(value: unknown): string | number {
  return typeof value === "number" || typeof value === "string" ? value : "unknown";
}

function createMutationObserver(
  scope: Document | ShadowRoot,
  callback: () => void,
): (() => void) | undefined {
  const document = inspectionDocument(scope);
  const Observer = document?.defaultView && Reflect.get(document.defaultView, "MutationObserver") || globalThis.MutationObserver;
  if (typeof Observer !== "function") return undefined;
  let observer: MutationObserver | undefined;
  let unsubscribe: (() => void) | undefined;
  try {
    observer = new Observer((records: MutationRecord[]) => {
      const probes = completedRendererProbes(records);
      if (records.some((record) => isComponentDiscoveryMutation(record, probes))) callback();
    });
    let initial = true;
    const observe = (roots: readonly (Document | ShadowRoot)[]) => {
      observer?.disconnect();
      for (const root of new Set([scope, ...roots])) {
        if (inspectionContains(scope, root)) observer?.observe(root, { subtree: true, childList: true });
      }
      if (!initial) callback();
      initial = false;
    };
    if (document) unsubscribe = observeInspectionRoots(document, observe);
    else observe([scope]);
    return () => { unsubscribe?.(); observer?.disconnect(); };
  } catch {
    unsubscribe?.();
    observer?.disconnect();
    return undefined;
  }
}

/** A provider-owned zero-size closed-shadow screenshot root cannot add a business
 * React root to this Document. Real hook commits and mixed DOM batches still dirty it. */
function isComponentDiscoveryMutation(record: MutationRecord, probes: ReadonlySet<Node>): boolean {
  if (record.type !== "childList") return true;
  if (probes.has(record.target)) return false;
  const changed = [...record.addedNodes, ...record.removedNodes];
  return changed.length === 0 || changed.some((node) => {
    if (probes.has(node)) return false;
    if (node.nodeType !== 1) return true;
    const element = node as HTMLElement;
    return element.tagName !== "DIV" || !element.hasAttribute("data-dancingai-screenshot-sandbox") ||
      element.style.position !== "fixed" || element.style.width !== "0px" || element.style.height !== "0px" ||
      element.style.overflow !== "hidden" || element.style.visibility !== "hidden" || element.style.contain !== "strict";
  });
}

/** html2canvas-pro 2.5.1 range probes must be wholly inserted and removed within
 * this mutation delivery. A same-name persistent or changed business node is not exempt. */
function completedRendererProbes(records: readonly MutationRecord[]): ReadonlySet<Node> {
  const added = new Set<Node>(), removed = new Set<Node>();
  for (const record of records) {
    if (record.type !== "childList" || record.target !== record.target.ownerDocument?.body) continue;
    for (const node of record.addedNodes) if (isRendererRangeProbe(node)) added.add(node);
    for (const node of record.removedNodes) if (isRendererRangeProbe(node)) removed.add(node);
  }
  return new Set([...added].filter((node) => removed.has(node)));
}

function isRendererRangeProbe(node: Node): boolean {
  if (node.nodeType !== 1 || node.isConnected) return false;
  const element = node as HTMLElement, style = element.style;
  if (element.tagName !== "BOUNDTEST" || element.attributes.length !== 1 || !element.hasAttribute("style") || style.display !== "block") return false;
  return (style.length === 2 && style.height === "123px" && element.childNodes.length === 0) ||
    (style.length === 5 && style.width === "50px" && style.fontSize === "12px" && style.letterSpacing === "0px" && style.wordSpacing === "0px" &&
      element.childNodes.length === 1 && element.firstChild?.nodeType === 3 && element.textContent === "👨".repeat(10));
}
