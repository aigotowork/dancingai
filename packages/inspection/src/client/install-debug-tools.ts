/** @aiPurpose Compose one browser installation with explicit connection lifetime ownership. */

import {
  type ClientComponentAccess,
  createClientComponentAccess,
} from "./automation/component-access.js";
import {
  type DebugToolsInstance,
  type InstallDebugToolsOptions,
  resolveOptions,
} from "./client-install-options.js";
import { createClientRuntimeInstallation } from "./client-runtime-installation.js";
import { createAuthenticatedClientLifecycle } from "./connection/authenticated-client-lifecycle.js";
import { createClientDocumentConnectionLifecycle } from "./connection/document-connection-lifecycle.js";
import { createLocalProjectLifecycle } from "./connection/local-project-lifecycle.js";
import { publishDancingaiRuntime } from "./dancingai-namespace.js";
import {createPublicApiObjectProvider, type NativeObjectAccess, type ObjectInspection} from '../runtime/objects/index.js';
import {acquireDocumentObjectInspection, type DocumentObjectInspectionLease} from '../runtime/objects/browser.js';

export type { DebugToolsInstance, InstallDebugToolsOptions } from "./client-install-options.js";

export interface InstalledDebugToolsInstance extends DebugToolsInstance {
  readonly components: ClientComponentAccess;
  /** Lazy, same-Document native JS access. No service or UI is required. */
  readonly objects: NativeObjectAccess;
  readonly objectInspection: ObjectInspection;
}

const INSTALLATION_KEY = Symbol.for("@dancingai/client/installation");

/** Discover only this realm's explicit active Client; never installs or connects. */
export function getActiveDebugTools(): InstalledDebugToolsInstance | undefined {
  return Reflect.get(globalThis, INSTALLATION_KEY) as InstalledDebugToolsInstance | undefined;
}

/** Installs one development-only Client; the first active configuration wins. */
export function installDebugTools(
  options: InstallDebugToolsOptions = {},
): InstalledDebugToolsInstance {
  const active = getActiveDebugTools();
  if (active !== undefined) return active;
  const resolved = resolveOptions(options);
  const runtime =
    options.localProject !== undefined
      ? createLocalProjectLifecycle(resolved, options.localProject)
      : options.authentication === undefined
        ? createClientRuntimeInstallation(resolved)
        : createAuthenticatedClientLifecycle(resolved, options.authentication);
  let documentConnection: ReturnType<typeof createClientDocumentConnectionLifecycle>;
  try {
    documentConnection = createClientDocumentConnectionLifecycle(runtime);
  } catch (error) {
    runtime.dispose();
    throw error;
  }
  let unpublishRuntime = () => {};
  let objectLease: DocumentObjectInspectionLease | undefined, objectUrl: string | undefined, disposed = false;
  function objects() {
    if (disposed || typeof document === 'undefined') throw new Error('Object inspection requires an active browser installation');
    if (objectUrl !== document.location.href || objectLease && !objectLease.isCurrent()) {objectLease?.dispose(); objectLease = undefined;}
    objectUrl = document.location.href;
    if (!objectLease) {
      const documentLease = acquireDocumentObjectInspection(document);
      try {
        const publicApis = documentLease.inspection.register(createPublicApiObjectProvider({
          getPublicApis: () => resolved.adapterContextSource?.getSnapshot().publicApis ?? resolved.adapterContext?.publicApis ?? [],
          isCurrent: () => !disposed && document.location.href === objectUrl,
        }));
        objectLease = {...documentLease, dispose() {publicApis.dispose(); documentLease.dispose();}};
      } catch (error) {documentLease.dispose(); throw error;}
    }
    return objectLease;
  }
  const instance: InstalledDebugToolsInstance = {
    get objects() {return objects().native;},
    get objectInspection() {return objects().inspection;},
    get ready() {
      return documentConnection.ready;
    },
    get identityReady() {
      return runtime.identityReady;
    },
    get identityStatus() {
      return runtime.identityStatus;
    },
    acquireLocalComponents: (document) => runtime.acquireLocalComponents(document),
    readConsoleErrors: (document, limit) => runtime.readConsoleErrors(document, limit),
    acquireComponentAutomation: (document, authority) =>
      runtime.acquireComponentAutomation(document, authority),
    components: createClientComponentAccess(runtime),
    reconnect: () => documentConnection.reconnect(),
    openReviewPageHost: (request) => runtime.openReviewPageHost(request),
    setAuditEnabled: (enabled) => runtime.setAuditEnabled(enabled),
    dispose() {
      if (disposed) return;
      disposed = true;
      try {
        try {
          try {objectLease?.dispose();} finally {documentConnection.dispose();}
        } finally {
          runtime.dispose();
        }
      } finally {
        try {
          unpublishRuntime();
        } finally {
          if (Reflect.get(globalThis, INSTALLATION_KEY) === instance)
            Reflect.deleteProperty(globalThis, INSTALLATION_KEY);
        }
      }
    },
  };
  // Debugger enumeration, spreading and equality diagnostics must not install observers.
  Object.defineProperty(instance, 'objects', {enumerable: false});
  Object.defineProperty(instance, 'objectInspection', {enumerable: false});
  try {
    unpublishRuntime = publishDancingaiRuntime(instance, () => {if (!disposed) objects();});
  } catch (error) {
    try {
      instance.dispose();
    } catch {
      /* Keep the publication failure. */
    }
    throw error;
  }
  Reflect.set(globalThis, INSTALLATION_KEY, instance);
  return instance;
}
