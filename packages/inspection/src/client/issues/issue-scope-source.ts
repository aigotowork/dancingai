import type { IssueScopeSource } from "../../runtime/core/index.js";
import type { ResolvedInstallOptions } from "../client-install-options.js";

/** Bind the original Document; navigation observations fence even an A → B → A trip. */
export function createClientIssueScopeSource(
  options: Pick<ResolvedInstallOptions, "route" | "url" | "routeFromLocation" | "urlFromLocation">,
  getNavigationRevision: () => number,
): IssueScopeSource | undefined {
  const document = globalThis.document;
  if (document === undefined) return undefined;
  const window = document.defaultView;
  return () => {
    if (window === null || globalThis.document !== document)
      throw new Error("Original Issue Document is unavailable");
    const href = window.location.href;
    const route = options.routeFromLocation ? window.location.pathname : options.route;
    const url = options.urlFromLocation ? href : options.url;
    const revision = getNavigationRevision();
    return {
      ...(route === undefined ? {} : { route }),
      ...(url === undefined ? {} : { url }),
      isCurrent: () =>
        globalThis.document === document &&
        document.defaultView === window &&
        window.location.href === href &&
        getNavigationRevision() === revision,
    };
  };
}
