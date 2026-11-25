import {connectDocumentCanvasObjects} from './canvas.js';
import {createDomObjectProvider} from './dom.js';
import {createDocumentReactObjects} from './react.js';
import {createObjectInspection} from './registry.js';
import {createNativeObjectAccess} from './native.js';
import type {ObjectLease} from './contracts.js';
import {releaseObjectResources} from './lifecycle.js';

const slot = Symbol.for('@dancingai/objects/document/v1');
interface Installation {
  readonly inspection: ReturnType<typeof createObjectInspection>;
  readonly native: ReturnType<typeof createNativeObjectAccess>;
  borrowers: number;
  isCurrent(): boolean;
  dispose(): void;
}
export interface DocumentObjectInspectionLease extends ObjectLease {
  readonly inspection: Installation['inspection'];
  readonly native: Installation['native'];
  isCurrent(): boolean;
}
/** Shared by component, script and extension callers in the same JS realm/Document. No UI, network or globals installed. */
export function acquireDocumentObjectInspection(document: Document): DocumentObjectInspectionLease {
  let installed = Reflect.get(document, slot) as Installation | undefined;
  if (installed && !installed.isCurrent()) {installed.dispose(); installed = undefined;}
  if (!installed) {
    const url = document.location.href;
    let disposed = false, invalidated = false;
    const isCurrent = () => {if (document.location.href !== url) invalidated = true; return !disposed && !invalidated;};
    const inspection = createObjectInspection({isCurrent}), native = createNativeObjectAccess(inspection);
    const {provider: react, canvasOwner} = createDocumentReactObjects(document, isCurrent);
    const leases: ObjectLease[] = [];
    try {
      leases.push(inspection.register(createDomObjectProvider(document, isCurrent)), inspection.register(react), connectDocumentCanvasObjects(inspection, document, canvasOwner));
    } catch (error) {for (const lease of leases) lease.dispose(); react.dispose(); native.dispose(); inspection.dispose(); throw error;}
    installed = {inspection, native, borrowers: 0, isCurrent,
      dispose() {
        if (disposed) return; disposed = true;
        document.defaultView?.removeEventListener('pagehide', installed!.dispose);
        if (Reflect.get(document, slot) === installed) Reflect.deleteProperty(document, slot);
        releaseObjectResources([...leases.map(lease => () => lease.dispose()), () => react.dispose(), () => native.dispose(), () => inspection.dispose()]);
      },
    };
    Reflect.set(document, slot, installed);
    document.defaultView?.addEventListener('pagehide', installed.dispose, {once: true});
  }
  const owner = installed; owner.borrowers++;
  let released = false;
  return {inspection: owner.inspection, native: owner.native, isCurrent: () => !released && owner.isCurrent(), dispose() {if (released) return; released = true; if (--owner.borrowers === 0) owner.dispose();}};
}
