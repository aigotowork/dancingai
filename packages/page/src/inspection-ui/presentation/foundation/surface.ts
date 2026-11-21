import type { Root } from "react-dom/client";

export function createReactSurface(document: Document, name: string) {
  const element = document.createElement("section");
  element.setAttribute("data-dai-surface", name);
  const mount = document.createElement("div");
  mount.setAttribute("data-dai-react-mount", "");
  const portalTarget = document.createElement("div");
  portalTarget.setAttribute("data-dai-portal-root", "");
  element.append(mount, portalTarget);
  return { element, mount, portalTarget };
}

export function createReactSurfaceHandle(
  root: Root,
  element: HTMLElement,
  portalTarget: HTMLElement,
  releaseStyles: () => void,
  restoreFocus: HTMLElement | null,
  extraCleanup?: () => void,
) {
  let disposed = false;
  return {
    element,
    portalTarget,
    dispose() {
      if (disposed) return;
      disposed = true;
      root.unmount();
      portalTarget.remove();
      element.remove();
      extraCleanup?.();
      releaseStyles();
      if (restoreFocus?.isConnected) restoreFocus.focus();
    },
  };
}
