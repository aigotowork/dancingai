/** Borrow only the original Page editor's DOM and callbacks; never its session ownership. */
import type {
  ContextComposer,
  ContextComposerOptions,
} from "../feedback-ui/context-composer/index.js";

export interface PageEditorPresentationCallbacks {
  onShow(): void;
  onBrowse(): void;
  onClose(): void;
}

/** One full Page may present an existing local editor, without mounting another composer. */
export interface PageEditorPresentation {
  readonly composer: ContextComposer;
  bindHeading?(listener: (heading: HTMLElement | null) => void): () => void;
  bind(callbacks: PageEditorPresentationCallbacks): () => void;
  attach(container: HTMLElement): () => void;
  update(
    presentation: "standard" | "inline",
    quickActions?: ContextComposerOptions["quickActions"],
  ): void;
}

/** The local owner alone enables/revokes the presentation and restores its original DOM slot. */
export function createPageEditorPresentation(element: HTMLElement, composer: ContextComposer, bindHeading?: PageEditorPresentation['bindHeading']) {
  const home = element.ownerDocument.createComment("Original Page editor");
  element.before(home);
  let active = false,
    disposed = false,
    requested = false;
  let receiver: { callbacks: PageEditorPresentationCallbacks } | undefined;
  let destination: { container: HTMLElement } | undefined;
  let layout: "standard" | "inline" = "inline";
  let actions: ContextComposerOptions["quickActions"];
  let activation: AbortController | undefined;
  function restore() {
    home.parentNode?.insertBefore(element, home.nextSibling);
  }
  function guarded<T>(read: (signal: AbortSignal) => Promise<T | undefined>) {
    return async (signal: AbortSignal): Promise<T | undefined> => {
      const lifetime = activation;
      if (!active || disposed || !lifetime || signal.aborted) return undefined;
      const controller = new AbortController(),
        abort = () => controller.abort();
      signal.addEventListener("abort", abort, { once: true });
      lifetime.signal.addEventListener("abort", abort, { once: true });
      try {
        const result = await read(controller.signal);
        return active && !disposed && activation === lifetime && !controller.signal.aborted
          ? result
          : undefined;
      } finally {
        signal.removeEventListener("abort", abort);
        lifetime.signal.removeEventListener("abort", abort);
      }
    };
  }
  function project() {
    if (disposed || !active) return;
    if (destination && element.parentNode !== destination.container)
      destination.container.append(element);
    composer.setPresentation?.(layout);
    composer.setQuickActions(
      actions
        ? {
            ...(actions.subject ? {subject: actions.subject} : {}),
            ...(actions.pageStructure ? { pageStructure: guarded(actions.pageStructure) } : {}),
            ...(actions.componentStructure
              ? { componentStructure: guarded(actions.componentStructure) }
              : {}),
            ...(actions.componentScreenshot
              ? { componentScreenshot: guarded(actions.componentScreenshot) }
              : {}),
            ...(actions.pageScreenshot ? { pageScreenshot: guarded(actions.pageScreenshot) } : {}),
            ...(actions.consoleErrors ? { consoleErrors: guarded(actions.consoleErrors) } : {}),
          }
        : undefined,
    );
  }
  const port: PageEditorPresentation = {
    composer,
    ...(bindHeading ? {bindHeading} : {}),
    bind(callbacks) {
      if (disposed || receiver) throw new Error("原编辑器的呈现已有宿主或已结束。");
      const entry = { callbacks };
      receiver = entry;
      if (active && requested) {
        requested = false;
        callbacks.onShow();
      }
      return () => {
        if (receiver === entry) receiver = undefined;
      };
    },
    attach(container) {
      if (disposed || destination || container.ownerDocument !== element.ownerDocument)
        throw new Error("原编辑器只能借给同一 Document 的一个呈现。");
      const entry = { container };
      destination = entry;
      project();
      return () => {
        if (destination !== entry) return;
        destination = undefined;
        activation?.abort();
        activation = active ? new AbortController() : undefined;
        restore();
      };
    },
    update(presentation, quickActions) {
      if (disposed) return;
      layout = presentation;
      actions = quickActions;
      project();
    },
  };
  return {
    port,
    setActive(value: boolean) {
      if (disposed || active === value) return;
      active = value;
      if (active) {
        // The shared Studio may attach the owner-held editor lazily.
        element.before(home);
        activation = new AbortController();
        project();
      } else {
        activation?.abort();
        activation = undefined;
        requested = false;
        restore();
        composer.setQuickActions(undefined);
        composer.setPresentation?.("inline");
      }
    },
    show() {
      if (!active || disposed) return false;
      if (receiver) receiver.callbacks.onShow();
      else requested = true;
      return true;
    },
    browse() {
      if (!active || disposed) return false;
      receiver?.callbacks.onBrowse();
      return true;
    },
    close() {
      if (!active || disposed) return false;
      receiver?.callbacks.onClose();
      return true;
    },
    dispose() {
      if (disposed) return;
      activation?.abort();
      activation = undefined;
      restore();
      home.remove();
      disposed = true;
      active = false;
      receiver = undefined;
      destination = undefined;
      requested = false;
    },
  };
}
