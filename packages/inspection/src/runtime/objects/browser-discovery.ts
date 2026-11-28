import {OBJECT_INSPECTION_PROTOCOL_VERSION, ObjectInspectionError} from './contracts.js';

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
  readonly inspection: {protocolVersion: typeof OBJECT_INSPECTION_PROTOCOL_VERSION};
  /** Older entry names, which may still require a live provider. */
  readonly legacyEntries: readonly ('runtime' | 'feedback')[];
}

type DescribePage = () => BrowserPageDiscovery | undefined;
const slot = Symbol.for('@dancingai/browser-discovery/v1');
type DiscoveryOwner = {namespace: object; acquire(describePage?: DescribePage): () => void; dispose(): void};

export function releaseBrowserDiscovery(document: Document, namespace: object) {
  const owner = Reflect.get(document, slot) as DiscoveryOwner | undefined;
  if (owner?.namespace === namespace) owner.dispose();
}

/** Separate lease so a new Page can borrow an older Inspection publication in the same Document. */
export function acquireBrowserDiscovery(document: Document, namespace: object, describePage?: DescribePage) {
  const previous = Reflect.get(document, slot) as DiscoveryOwner | undefined;
  if (previous?.namespace === namespace) return previous.acquire(describePage);
  if ('discover' in namespace) return () => {}; // Preserve a caller-owned entry.

  const view = document.defaultView!;
  const pages = new Set<DescribePage>();
  let leases = 0, active = true;
  const discover = (): BrowserAgentDiscovery => {
    if (!active || view.dancingai !== namespace || !Object.hasOwn(namespace, 'inspection')) {
      throw new ObjectInspectionError('STALE', 'Browser discovery publication has ended');
    }
    let page;
    for (const describe of [...pages].reverse()) {page = describe(); if (page) break;}
    return {
      version: 1, document: {url: document.URL, title: document.title}, page: page ?? null,
      inspection: {protocolVersion: OBJECT_INSPECTION_PROTOCOL_VERSION},
      legacyEntries: (['runtime', 'feedback'] as const).filter(name => Object.hasOwn(namespace, name)),
    };
  };
  const owner: DiscoveryOwner = {namespace, dispose, acquire(callback) {
    const entry = callback ? () => callback() : undefined;
    if (entry) pages.add(entry);
    leases++;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      if (entry) pages.delete(entry);
      if (--leases === 0) dispose();
    };
  }};
  function dispose() {
    if (!active) return;
    active = false;
    pages.clear();
    view.removeEventListener('pagehide', dispose);
    if (Object.getOwnPropertyDescriptor(namespace, 'discover')?.value === discover) Reflect.deleteProperty(namespace, 'discover');
    if (Reflect.get(document, slot) === owner) Reflect.deleteProperty(document, slot);
  }
  Object.defineProperty(namespace, 'discover', {value: discover, configurable: true, enumerable: true});
  Reflect.set(document, slot, owner);
  view.addEventListener('pagehide', dispose, {once:true});
  return owner.acquire(describePage);
}
