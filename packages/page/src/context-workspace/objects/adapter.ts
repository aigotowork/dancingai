/** Page's object workspace borrows the published core; it owns no provider or business object. */
import {ObjectInspectionError, type ObjectHandle, type ObjectImage, type ObjectLease, type InspectedObject} from '@dancingai/inspection/objects';
import type {ObjectInspectionFacade} from '@dancingai/inspection/objects/browser';
import {createStructurePreview} from '@dancingai/inspection/overlay';
import type {InspectionStructure} from '@dancingai/inspection-contracts/context';
import type {PromptResourceInput} from '../../feedback-ui/context-composer/contracts.js';

export type ObjectWorkspaceSource = ReturnType<ObjectInspectionFacade['sources']>[number];
export type ObjectWorkspaceCaptureKind = 'capture' | 'captureScene' | 'exportObject';
export type ObjectWorkspaceDescription = ReturnType<ObjectInspectionFacade['objects']['describe']>;
export interface ObjectWorkspaceFailure {readonly code: string; readonly message: string}
export interface ObjectWorkspaceSnapshot {
  readonly sources: readonly ObjectWorkspaceSource[];
  readonly selection: ObjectHandle | null;
  readonly error: ObjectWorkspaceFailure | null;
}
export interface ObjectWorkspaceObject extends Omit<InspectedObject, 'capabilities'> {
  readonly handle: ObjectHandle;
  readonly capabilities: Readonly<Record<'bounds' | 'highlight' | ObjectWorkspaceCaptureKind, boolean>>;
  readonly description?: ObjectWorkspaceDescription;
}
/** A frozen-in-time JSON projection. The reference is a document-local locator, not a persisted native handle. */
export interface ObjectWorkspaceContext {
  readonly kind: 'object-inspection';
  readonly capturedAt: string;
  readonly pageUrl: string;
  readonly page?:PromptResourceInput['page'];
  readonly source: ObjectWorkspaceSource;
  readonly object: ObjectWorkspaceObject;
}

export function createObjectWorkspaceAdapter(document: Document) {
  let disposed = false, facade: ObjectInspectionFacade | undefined, unsubscribe: (() => void) | undefined;
  let url = document.location.href, epoch = 0, refreshing = false;
  let snapshot: ObjectWorkspaceSnapshot = Object.freeze({sources: [], selection: null, error: null});
  const listeners = new Set<() => void>(), highlights = new Set<ObjectLease>();
  function notify() {for (const listener of [...listeners]) {try {listener();} catch { /* Rendering cannot roll back core events. */ }}}
  function clearHighlights() {
    for (const lease of [...highlights]) {try {lease.dispose();} catch { /* Attempt every owned cleanup. */ }}
  }
  function invalidate() {epoch++; clearHighlights();}
  function active() {if (disposed) throw new ObjectInspectionError('STALE', 'Object workspace has ended');}
  function published() {return document.defaultView?.dancingai?.inspection;}
  function current() {
    active();
    if (!facade || published() !== facade || document.location.href !== url) {
      throw new ObjectInspectionError('STALE', 'Object workspace publication changed; refresh its sources');
    }
    return facade;
  }
  function failure(error: unknown): ObjectWorkspaceFailure {
    return {code: error instanceof ObjectInspectionError ? error.code : 'UNAVAILABLE', message: error instanceof Error ? error.message : String(error)};
  }
  function refresh() {
    active(); if (refreshing) return;
    refreshing = true;
    try {
      const next = published(), nextUrl = document.location.href;
      let selection = snapshot.selection;
      if (next !== facade || nextUrl !== url) {
        invalidate(); selection = null; unsubscribe?.(); unsubscribe = undefined; facade = next; url = nextUrl;
      }
      if (!facade) throw new ObjectInspectionError('UNAVAILABLE', 'The page has not published DancingAI inspection');
      // Subscribe before reading. The facade may prepare late Runtime sources during either call.
      unsubscribe ??= facade.subscribe(refresh);
      const sources = facade.sources();
      if (selection) {
        try {facade.inspect(selection);} catch {invalidate(); selection = null;}
      }
      snapshot = Object.freeze({sources: Object.freeze(sources), selection, error: null});
    } catch (error) {
      invalidate(); snapshot = Object.freeze({sources: [], selection: null, error: failure(error)});
    } finally {refreshing = false;}
    notify();
  }
  function inspect(handle: ObjectHandle): ObjectWorkspaceObject {
    const core = current(), value = core.inspect(handle);
    let description: ObjectWorkspaceDescription | undefined;
    try {description = core.objects.describe(handle);} catch (error) {
      if (!(error instanceof ObjectInspectionError) || error.code !== 'UNAVAILABLE') throw error;
    }
    // A describe hook may itself change registration. Never return mixed generations.
    current().inspect(handle);
    return {id: value.id, label: value.label, type: value.type, data: value.data, relations: value.relations,
      gaps: value.gaps, ...(value.sources ? {sources: value.sources} : {}), revision: value.revision, handle: {...handle}, ...(description ? {description} : {}),
      capabilities: {bounds: !!value.capabilities?.bounds, highlight: !!value.capabilities?.highlight || !!value.capabilities?.bounds,
        capture: !!value.capabilities?.capture, captureScene: !!value.capabilities?.captureScene, exportObject: !!value.capabilities?.exportObject}};
  }
  function select(handle: ObjectHandle | null) {
    active();
    const value = handle ? inspect(handle) : null;
    invalidate();
    snapshot = Object.freeze({...snapshot, selection: handle ? Object.freeze({...handle}) : null}); notify();
    return value;
  }
  function highlight(handle: ObjectHandle): ObjectLease {
    const core=current(),value=core.inspect(handle);
    let lease:ObjectLease;
    if(value.capabilities?.highlight)lease=core.highlight(handle);
    else {
      const layer=createStructurePreview({document,select:()=>{}}),view=document.defaultView!;
      function paint(){try{const box=current().bounds(handle);layer.update({basis:'runtime',capturedAt:new Date().toISOString(),nodes:box?[{id:handle.id,label:value.label,semantic:true,provenance:'runtime',box:{...box}}]:[],truncated:false,gaps:[]},false,handle.id);}catch{owned.dispose();}}
      const timer=view.setInterval(paint,100);
      lease={dispose(){view.clearInterval(timer);layer.dispose();}};
    }
    const owned = {dispose() {if (highlights.delete(owned)) lease.dispose();}};
    highlights.add(owned);
    return owned;
  }
  async function capture(handle: ObjectHandle, kind: ObjectWorkspaceCaptureKind = 'capture'): Promise<ObjectImage> {
    const core = current(), ticket = epoch;
    const image = await core.capture(handle, kind);
    if (current() !== core || ticket !== epoch) throw new ObjectInspectionError('STALE', 'Object capture was superseded');
    core.inspect(handle); return image;
  }
  function context(handle: ObjectHandle): ObjectWorkspaceContext {
    const object = inspect(handle), source = current().sources().find(source => source.id === handle.source && source.generation === handle.generation);
    if (!source) throw new ObjectInspectionError('STALE', 'Object source has ended');
    // Deliberately copy only the standardized view. No native objects or capability closures enter feedback.
    return JSON.parse(JSON.stringify({kind: 'object-inspection', capturedAt: new Date().toISOString(), pageUrl: url, source, object}));
  }
  const onPageHide = () => dispose();
  function dispose() {
    if (disposed) return; disposed = true; invalidate();
    try {unsubscribe?.();} finally {
      unsubscribe = undefined; facade = undefined;
      document.defaultView?.removeEventListener('pagehide', onPageHide);
      snapshot = Object.freeze({sources: [], selection: null, error: {code: 'STALE', message: 'Object workspace has ended'}});
      notify(); listeners.clear();
    }
  }
  document.defaultView?.addEventListener('pagehide', onPageHide);
  refresh();
  return {
    liveObservation: true,
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) {active(); listeners.add(listener); return () => {listeners.delete(listener);};},
    refresh, inspect, select, context, highlight, capture,
    list: (source: string, limit?: number) => current().list(source, limit),
    reference: (source: string, id: string) => current().reference(source, id),
    bounds: (handle: ObjectHandle) => current().bounds(handle),
    /** Returns the original object. Already delivered JS references cannot be revoked by dispose. */
    getNative: (handle: ObjectHandle) => current().objects.get(handle),
    dispose,
  };
}
export type ObjectWorkspaceAdapter = Omit<ReturnType<typeof createObjectWorkspaceAdapter>,'refresh'|'liveObservation'> & {
  readonly liveObservation?: boolean;
  refresh():void|Promise<void>;
  /** Remote overlays execute inside their original Document, never using child coordinates in the parent. */
  previewStructure?(structure:InspectionStructure,labels:boolean,selected:string,onSelect:(handle:ObjectHandle)=>void):ObjectLease;
};
