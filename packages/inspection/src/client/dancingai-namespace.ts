/** Development-page discovery of the original installed Client, with room for host-owned peers. */
import type { InstalledDebugToolsInstance } from "./install-debug-tools.js";
import {acquireGlobalObjectInspection, type DancingaiNamespace, type GlobalObjectInspectionLease} from '../runtime/objects/browser.js';
export type {DancingaiNamespace} from '../runtime/objects/browser.js';

declare module '../runtime/objects/global.js' {
  interface DancingaiNamespace {readonly runtime?: InstalledDebugToolsInstance}
}

/** Read an existing namespace in this or an explicitly supplied window; never install or create one. */
export function getDancingaiNamespace(view?: Window | null): DancingaiNamespace | undefined {
  const current = view === undefined ? (typeof window === "undefined" ? undefined : window) : view;
  const value = current?.dancingai;
  return value !== null && typeof value === "object" ? value : undefined;
}

/** Installation-only publication. Never replaces a foreign root or occupied runtime slot. */
export function publishDancingaiRuntime(instance: InstalledDebugToolsInstance, prepareInspection?: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const view = window;
  const existing = view.dancingai;
  if (existing !== undefined && (existing === null || typeof existing !== "object")) {
    throw new TypeError("window.dancingai is already owned by another value");
  }
  const created = existing === undefined;
  const namespace: DancingaiNamespace = existing ?? {};
  if ("runtime" in namespace) {
    throw new TypeError("window.dancingai.runtime is already owned");
  }
  Object.defineProperty(namespace, "runtime", {
    value: instance,
    configurable: true,
    enumerable: true,
  });
  if (created) {
    try {
      view.dancingai = namespace;
    } catch (error) {
      Reflect.deleteProperty(namespace, "runtime");
      throw error;
    }
  }
  let inspection: GlobalObjectInspectionLease | undefined;
  try {
    if (typeof document !== 'undefined' && document.defaultView === view) inspection = acquireGlobalObjectInspection(document, prepareInspection ? {beforeUse: prepareInspection} : {});
  } catch (error) {
    if (Object.getOwnPropertyDescriptor(namespace, 'runtime')?.value === instance) Reflect.deleteProperty(namespace, 'runtime');
    if (created && view.dancingai === namespace && Reflect.ownKeys(namespace).length === 0) Reflect.deleteProperty(view, 'dancingai');
    throw error;
  }
  return () => {
    try {inspection?.dispose();} finally {
      if (Object.getOwnPropertyDescriptor(namespace, "runtime")?.value === instance) {
        Reflect.deleteProperty(namespace, "runtime");
      }
      if (created && view.dancingai === namespace && Reflect.ownKeys(namespace).length === 0) {
        Reflect.deleteProperty(view, "dancingai");
      }
    }
  };
}
