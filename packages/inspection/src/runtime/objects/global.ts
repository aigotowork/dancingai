import {OBJECT_INSPECTION_PROTOCOL_VERSION, ObjectInspectionError, type ObjectInspectionProvider, type ObjectInspectionEvent, type ObjectLease} from './contracts.js';
import {defineObjectDescription, describeObject} from './describe.js';
import {defineObjectInspectionProvider} from './provider.js';
import {acquireDocumentObjectInspection, type DocumentObjectInspectionLease} from './document.js';
import type {NativeObjectAccess} from './native.js';
import type {ObjectInspection} from './registry.js';

export type ObjectInspectionFacade = Pick<ObjectInspection, 'sources' | 'list' | 'reference' | 'inspect' | 'bounds' | 'highlight' | 'capture' | 'hitTest' | 'subscribe'> & {
  readonly protocolVersion: typeof OBJECT_INSPECTION_PROTOCOL_VERSION;
  readonly objects: NativeObjectAccess;
  register(provider: ObjectInspectionProvider): ObjectLease;
  describe(): ReturnType<typeof describeObject>;
};
/** Small, serializable index. Exact contracts and native objects remain at their owning entries. */
export interface BrowserPageDiscovery {
  readonly apiVersion: string;
  readonly documentId: string;
  readonly current: boolean;
  readonly catalog: readonly {name: string; total: number; available: number}[];
  readonly webMcp: 'unsupported' | 'registering' | 'ready' | 'partial' | 'unavailable';
}
export interface BrowserAgentDiscovery {
  readonly version: 1;
  readonly document: {url: string; title: string};
  readonly page: BrowserPageDiscovery | null;
  readonly inspection: {protocolVersion: ObjectInspectionFacade['protocolVersion']};
  /** Older entry names, which may still require a live provider. */
  readonly legacyEntries: readonly ('runtime' | 'feedback')[];
}
/** Canonical namespace shape. Client and Page add their own typed slots through declaration merging. */
export interface DancingaiNamespace {
  readonly inspection?: ObjectInspectionFacade;
  readonly discover?: () => BrowserAgentDiscovery;
  [key: string]: unknown;
}
declare global {interface Window {dancingai?: DancingaiNamespace}}
export interface GlobalObjectInspectionLease extends ObjectLease {readonly inspection: ObjectInspectionFacade}
export interface GlobalObjectInspectionOptions {
  /** Runtime composition hook: prepare existing public sources lazily before a consumer reads them. */
  readonly beforeUse?: () => void;
  /** Page supplies its current catalog without inspecting lazy native sources. */
  readonly describePage?: () => BrowserPageDiscovery | undefined;
}
interface Publication {
  readonly facade: ObjectInspectionFacade;
  readonly namespace: Record<string, unknown>;
  readonly hooks: Set<() => void>;
  readonly describePages: Set<() => BrowserPageDiscovery | undefined>;
  discover(): BrowserAgentDiscovery;
  borrowers: number;
  active: boolean;
  refreshIfActive(): void;
  dispose(): void;
}
const slot = Symbol.for('@dancingai/objects/publication/v1');

/** Publish one lazy view of the existing Document core. No service, UI or object copy is installed. */
export function acquireGlobalObjectInspection(document: Document, options: GlobalObjectInspectionOptions = {}): GlobalObjectInspectionLease {
  const view = document.defaultView;
  if (!view) throw new ObjectInspectionError('UNAVAILABLE', 'A live browser Document is required');
  const existing = Reflect.get(view, 'dancingai') as unknown;
  if (existing !== undefined && (!existing || typeof existing !== 'object')) throw new ObjectInspectionError('CONFLICT', 'window.dancingai belongs to another value');
  const namespace = (existing ?? {}) as Record<string, unknown>;
  let state = Reflect.get(document, slot) as Publication | undefined;
  if (state && (!state.active || state.namespace !== namespace || Object.getOwnPropertyDescriptor(namespace, 'inspection')?.value !== state.facade)) {
    throw new ObjectInspectionError('CONFLICT', 'Object inspection publication was replaced; release its owners before publishing again');
  }
  if (!state) {
    if ('inspection' in namespace) throw new ObjectInspectionError('CONFLICT', 'window.dancingai.inspection belongs to another publisher');
    state = createPublication(document, namespace, existing === undefined);
    try {
      Object.defineProperty(namespace, 'inspection', {value: state.facade, configurable: true, enumerable: true});
      if (!('discover' in namespace)) Object.defineProperty(namespace, 'discover', {value: state.discover, configurable: true, enumerable: true});
      if (existing === undefined && !Reflect.set(view, 'dancingai', namespace)) throw new ObjectInspectionError('CONFLICT', 'Cannot publish window.dancingai');
      Reflect.set(document, slot, state);
    } catch (error) {state.dispose(); throw error;}
  }
  const owner = state;
  owner.borrowers++;
  // Wrap per borrower so identical callbacks still have independent release paths.
  const hook = options.beforeUse ? () => options.beforeUse!() : undefined;
  if (hook) {
    owner.hooks.add(hook);
    try {owner.refreshIfActive();} catch (error) {owner.hooks.delete(hook); if (--owner.borrowers === 0) owner.dispose(); throw error;}
  }
  const describePage = options.describePage ? () => options.describePage!() : undefined;
  if (describePage) owner.describePages.add(describePage);
  let released = false;
  return {inspection: owner.facade, dispose() {
    if (released) return; released = true;
    if (hook) owner.hooks.delete(hook);
    if (describePage) owner.describePages.delete(describePage);
    if (--owner.borrowers === 0) owner.dispose();
  }};
}

function createPublication(document: Document, namespace: Record<string, unknown>, created: boolean): Publication {
  const hooks = new Set<() => void>(), listeners = new Set<(event: ObjectInspectionEvent) => void>();
  const describePages = new Set<() => BrowserPageDiscovery | undefined>();
  let documentLease: DocumentObjectInspectionLease | undefined, url: string | undefined, unsubscribe: (() => void) | undefined, preparing = false;
  const view = document.defaultView!;
  function assertActive() {if (!state.active) throw new ObjectInspectionError('STALE', 'Global object inspection has ended');}
  function publish(event: ObjectInspectionEvent) {for (const listener of [...listeners]) {try {listener(event);} catch { /* Observers cannot undo registration or teardown. */ }}}
  function current() {
    assertActive();
    if (!preparing) {
      preparing = true;
      try {for (const hook of [...hooks]) hook();} finally {preparing = false;}
    }
    assertActive();
    if (url !== document.location.href || documentLease && !documentLease.isCurrent()) {
      unsubscribe?.(); unsubscribe = undefined;
      documentLease?.dispose(); documentLease = undefined;
      if (url !== undefined) publish({type: 'disposed'});
      url = document.location.href;
    }
    if (!documentLease) {
      documentLease = acquireDocumentObjectInspection(document);
      unsubscribe = documentLease.inspection.subscribe(publish);
    }
    return documentLease;
  }
  const facade: ObjectInspectionFacade = {
    protocolVersion: OBJECT_INSPECTION_PROTOCOL_VERSION,
    get objects() {return current().native;},
    sources: () => current().inspection.sources(),
    list: (source, limit) => current().inspection.list(source, limit),
    reference: (source, id) => current().inspection.reference(source, id),
    inspect: handle => current().inspection.inspect(handle),
    bounds: handle => current().inspection.bounds(handle),
    highlight: handle => current().inspection.highlight(handle),
    capture: (handle, kind) => current().inspection.capture(handle, kind),
    hitTest: (source, point) => current().inspection.hitTest(source, point),
    subscribe(listener) {current(); listeners.add(listener); return () => {listeners.delete(listener);};},
    register(provider) {
      assertActive(); provider = defineObjectInspectionProvider(provider);
      if (['dom', 'react', 'public-apis'].includes(provider.id) || /^canvas-\d+$/.test(provider.id)) throw new ObjectInspectionError('CONFLICT', 'Source ID is reserved for a built-in provider');
      const lifetime = acquireGlobalObjectInspection(document);
      try {
        const registration = current().inspection.register(provider);
        let released = false;
        return {dispose() {if (released) return; released = true; try {registration.dispose();} finally {lifetime.dispose();}}};
      } catch (error) {lifetime.dispose(); throw error;}
    },
    describe: () => describeObject(facade),
  };
  defineObjectDescription(facade, {type: 'ObjectInspectionFacade', description: 'One Document inspection entry. Native objects live under objects; Page JSON APIs remain under dancingai.page.', methods: [
    {name: 'sources', effect: 'read', description: 'Discover active providers in the current document scope.'},
    {name: 'list', effect: 'read', description: 'Discover summaries and handles. Check truncated before treating results as complete.'},
    {name: 'reference', effect: 'read', description: 'Resolve an explicit source/object ID into a current handle.'},
    {name: 'inspect', effect: 'read', description: 'Get standardized structure, relationships, observations and optional visual capabilities.'},
    {name: 'bounds', effect: 'read', description: 'Get viewport CSS bounds when available.'},
    {name: 'highlight', effect: 'write', description: 'Acquire a tool-owned highlight lease when supported; release it when finished.'},
    {name: 'capture', effect: 'read', description: 'Capture object, scene or isolated export only when the provider explicitly supports it.'},
    {name: 'hitTest', effect: 'read', description: 'Resolve a viewport CSS point in an explicit source.'},
    {name: 'subscribe', effect: 'read', description: 'Observe registration lifecycle, then read sources; does not subscribe to arbitrary business property changes.'},
    {name: 'register', effect: 'write', description: 'Register a v1 provider and hold its own publication lifetime until the returned lease is disposed.'},
    {name: 'describe', effect: 'read', description: 'Describe this entry without starting observers or reading business objects.'},
  ]});
  Object.defineProperty(facade, 'objects', {enumerable: false});
  Object.freeze(facade);
  const state: Publication = {facade, namespace, hooks, describePages, borrowers: 0, active: true,
    discover() {
      assertActive();
      let page: BrowserPageDiscovery | undefined;
      for (const describe of [...describePages].reverse()) {page = describe(); if (page) break;}
      return {
        version: 1, document: {url: document.URL, title: document.title}, page: page ?? null,
        inspection: {protocolVersion: facade.protocolVersion},
        legacyEntries: (['runtime', 'feedback'] as const).filter(name => Object.hasOwn(namespace, name)),
      };
    },
    refreshIfActive() {if (documentLease) current();},
    dispose() {
    if (!state.active) return; state.active = false;
    view.removeEventListener('pagehide', state.dispose);
    unsubscribe?.(); unsubscribe = undefined;
    try {documentLease?.dispose();} finally {
      publish({type: 'disposed'}); listeners.clear(); hooks.clear(); describePages.clear();
      if (Reflect.get(document, slot) === state) Reflect.deleteProperty(document, slot);
      if (Object.getOwnPropertyDescriptor(namespace, 'inspection')?.value === facade) Reflect.deleteProperty(namespace, 'inspection');
      if (Object.getOwnPropertyDescriptor(namespace, 'discover')?.value === state.discover) Reflect.deleteProperty(namespace, 'discover');
      if (created && Reflect.get(view, 'dancingai') === namespace && Reflect.ownKeys(namespace).length === 0) Reflect.deleteProperty(view, 'dancingai');
    }
  }};
  view.addEventListener('pagehide', state.dispose, {once: true});
  return state;
}

/** Standalone extension injection. Registration owns a global/Document borrow independent of Runtime and UI. */
export function registerObjectInspectionProvider(provider: ObjectInspectionProvider, options: {document?: Document} = {}): ObjectLease {
  const validated = defineObjectInspectionProvider(provider);
  const document = options.document ?? globalThis.document;
  if (!document) throw new ObjectInspectionError('UNAVAILABLE', 'Supply the target browser Document');
  const publication = acquireGlobalObjectInspection(document);
  try {return publication.inspection.register(validated);} finally {publication.dispose();}
}
