/** Same-Document business root membership, shared by discovery and point adaptation. */
const registries = new WeakMap<Document, InspectionRoots>();
const MAX_ROOTS = 256;
const MAX_ELEMENTS = 50_000;
const MAX_DEPTH = 128;
const TOOL_SELECTOR =
  "[data-dancingai-component-overview], [data-dancingai-extension-overlay], [data-dancingai-issue-markers], [data-dancingai-review-control-host], [data-dancingai-page-tools], [data-dancingai-overlay-root], [data-dancingai-screenshot-sandbox]";
type Root = Document | ShadowRoot;
type Listener = (roots: readonly Root[]) => void;

/** Explicitly enroll a business closed root; release every registration on owner teardown. */
export function registerInspectionShadowRoot(root: ShadowRoot): () => void {
  if (root?.nodeType !== 11 || !root.host || !root.ownerDocument)
    throw new TypeError("Expected a ShadowRoot");
  return inspectionRoots(root.ownerDocument).register(root);
}

/** Synchronous initial membership, followed by membership changes only. Local DOM handles. */
export function observeInspectionRoots(document: Document, listener: Listener): () => void {
  return inspectionRoots(document).subscribe(listener);
}

/** Resolve the deepest admitted business element using viewport coordinates in this Document. */
export function inspectionElementFromPoint(
  document: Document,
  x: number,
  y: number,
): Element | null {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  const registry = inspectionRoots(document);
  registry.refresh();
  let element = document.elementFromPoint(x, y);
  const seen = new Set<Element>();
  for (let depth = 0; element && depth < MAX_DEPTH; depth++) {
    if (seen.has(element) || isInspectionToolNode(element)) return null;
    seen.add(element);
    const root = registry.forHost(element);
    if (!root || typeof root.elementFromPoint !== "function") return element;
    const child = root.elementFromPoint(x, y);
    if (!child || child === element) return element;
    element = child;
  }
  return null;
}

export function inspectionRoots(document: Document): InspectionRoots {
  let registry = registries.get(document);
  if (!registry) {
    registry = new InspectionRoots(document);
    registries.set(document, registry);
  }
  return registry;
}

export function inspectionDocument(scope: ParentNode, current?: () => void): Document | undefined {
  return observed(current, () => (scope as Node).nodeType) === 9
    ? (scope as Document)
    : (observed(current, () => (scope as Node).ownerDocument) ?? undefined);
}

/** Cross admitted roots; observation callers fence each potentially reentrant DOM access. */
export function inspectionContains(scope: ParentNode, value: Node, current?: () => void): boolean {
  const document = inspectionDocument(scope, current);
  const registry = document ? inspectionRoots(document) : undefined;
  let node: Node | undefined = value;
  for (let depth = 0; node && depth < MAX_DEPTH; depth++) {
    if (isInspectionToolNode(node, current)) return false;
    if (node === scope) return true;
    const contains = observed(current, () => scope.contains);
    if (contains && observed(current, () => Reflect.apply(contains, scope, [node]))) return true;
    const candidate: Node = node;
    let root: ShadowRoot | undefined;
    if (observed(current, () => candidate.nodeType) === 11) root = candidate as ShadowRoot;
    else {
      const getRootNode: Node["getRootNode"] | undefined = observed(
        current,
        () => candidate.getRootNode,
      );
      root =
        getRootNode &&
        observed(current, () => Reflect.apply(getRootNode, candidate, []) as ShadowRoot);
    }
    const host: Element | undefined = root && observed(current, () => root.host);
    if (!root || !host || !registry?.admits(root, current)) return false;
    node = host;
  }
  return false;
}

export function inspectionParent(element: Element): Element | null {
  if (element.parentElement) return element.parentElement;
  const root = element.getRootNode?.() as ShadowRoot | undefined;
  return root?.host && inspectionRoots(root.ownerDocument).admits(root) ? root.host : null;
}

export function isInspectionToolNode(node: Node, current?: () => void): boolean {
  let candidate: Node | undefined = node;
  for (let depth = 0; candidate && depth < MAX_DEPTH; depth++) {
    const value: Node = candidate;
    if (observed(current, () => value.nodeType) === 1) {
      const closest = observed(current, () => (value as Element).closest);
      if (closest && observed(current, () => Reflect.apply(closest, value, [TOOL_SELECTOR])))
        return true;
    }
    const getRootNode: Node["getRootNode"] | undefined = observed(current, () => value.getRootNode);
    const root: ShadowRoot | undefined =
      getRootNode && observed(current, () => Reflect.apply(getRootNode, value, []) as ShadowRoot);
    const host: Element | undefined = root && observed(current, () => root.host);
    if (!host) return false;
    candidate = host;
  }
  return false;
}

function observed<T>(current: (() => void) | undefined, read: () => T): T {
  current?.();
  const result = read();
  current?.();
  return result;
}

class InspectionRoots {
  readonly #document: Document;
  readonly #registered = new Map<ShadowRoot, number>();
  readonly #listeners = new Set<Listener>();
  #roots: Root[];
  #observer: MutationObserver | undefined;
  #restoreAttach: (() => void) | undefined;
  #scanning = false;

  constructor(document: Document) {
    this.#document = document;
    this.#roots = [document];
  }

  admits(root: ShadowRoot, current?: () => void): boolean {
    return (
      observed(current, () => root.ownerDocument) === this.#document &&
      !isInspectionToolNode(
        observed(current, () => root.host),
        current,
      ) &&
      (observed(current, () => root.mode) === "open" || this.#registered.has(root))
    );
  }

  forHost(host: Element): ShadowRoot | undefined {
    const open = host.shadowRoot;
    if (open && this.admits(open)) return open;
    for (const root of this.#registered.keys())
      if (root.host === host && this.admits(root)) return root;
    return undefined;
  }

  register(root: ShadowRoot): () => void {
    if (isInspectionToolNode(root.host))
      throw new TypeError("Inspection tool roots cannot be registered");
    if (!this.#registered.has(root) && this.#registered.size >= MAX_ROOTS)
      throw new RangeError("Inspection shadow root limit exceeded");
    this.#registered.set(root, (this.#registered.get(root) ?? 0) + 1);
    try {
      this.refresh();
    } catch (error) {
      this.#release(root);
      throw error;
    }
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.#release(root);
      this.refresh();
    };
  }

  #release(root: ShadowRoot): void {
    const count = this.#registered.get(root) ?? 0;
    if (count <= 1) this.#registered.delete(root);
    else this.#registered.set(root, count - 1);
  }

  refresh(): readonly Root[] {
    if (this.#scanning) return this.#roots;
    this.#scanning = true;
    try {
      const roots: Root[] = [this.#document];
      let count = 0;
      for (let index = 0; index < roots.length; index++) {
        for (const element of roots[index]?.querySelectorAll?.("*") ?? []) {
          if (++count > MAX_ELEMENTS)
            throw new RangeError("Inspection DOM traversal limit exceeded");
          if (isInspectionToolNode(element)) continue;
          const shadow = this.forHost(element);
          if (shadow && !roots.includes(shadow)) {
            if (roots.length > MAX_ROOTS)
              throw new RangeError("Inspection shadow root limit exceeded");
            roots.push(shadow);
          }
        }
      }
      if (
        roots.length !== this.#roots.length ||
        roots.some((root, index) => root !== this.#roots[index])
      ) {
        this.#roots = roots;
        this.#observe();
        for (const listener of [...this.#listeners]) this.#notify(listener);
      }
      return this.#roots;
    } finally {
      this.#scanning = false;
    }
  }

  subscribe(listener: Listener): () => void {
    this.refresh();
    this.#listeners.add(listener);
    try {
      if (this.#listeners.size === 1) this.#start();
      listener([...this.#roots]);
    } catch (error) {
      this.#unsubscribe(listener);
      throw error;
    }
    return () => this.#unsubscribe(listener);
  }

  #notify(listener: Listener): void {
    try {
      listener([...this.#roots]);
    } catch {
      /* Observation must not interrupt the application. */
    }
  }

  #unsubscribe(listener: Listener): void {
    this.#listeners.delete(listener);
    if (this.#listeners.size) return;
    this.#observer?.disconnect();
    this.#observer = undefined;
    this.#restoreAttach?.();
    this.#restoreAttach = undefined;
    this.#roots = [this.#document];
  }

  #observe(): void {
    this.#observer?.disconnect();
    for (const root of this.#roots)
      this.#observer?.observe(root, { childList: true, subtree: true });
  }

  #start(): void {
    const view = this.#document.defaultView;
    const Observer = view && Reflect.get(view, "MutationObserver");
    const refresh = () => {
      if (!this.#listeners.size) return;
      try {
        this.refresh();
      } catch {
        /* Request-time discovery reports traversal limits. */
      }
    };
    if (typeof Observer === "function") {
      this.#observer = new Observer(refresh) as MutationObserver;
      this.#observe();
    }
    const prototype = view && (Reflect.get(view, "Element")?.prototype as Element | undefined);
    if (!prototype || typeof prototype.attachShadow !== "function") return;
    const original = prototype.attachShadow;
    const document = this.#document;
    const wrapper = function (this: Element, init: ShadowRootInit): ShadowRoot {
      const root = Reflect.apply(original, this, [init]);
      if (this.ownerDocument === document && init.mode === "open") refresh();
      return root;
    };
    try {
      prototype.attachShadow = wrapper;
      this.#restoreAttach = () => {
        if (prototype.attachShadow === wrapper) prototype.attachShadow = original;
      };
    } catch {
      /* A locked platform method still permits discovery on commits and DOM changes. */
    }
  }
}
