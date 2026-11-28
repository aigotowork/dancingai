/** @aiPurpose Publish a borrowed Page client without replacing the existing Runtime, Feedback or foreign namespace slots. */
import {describeBrowserPage} from './browser-catalog.js';
import {registerPageWebMcp} from './webmcp.js';
import type {PageCapabilityHost} from './host.js';
import {acquireGlobalObjectInspection, type GlobalObjectInspectionLease} from '@dancingai/inspection/objects/browser';
export type DancingaiPageClient = PageCapabilityHost['client'] & Pick<PageCapabilityHost, 'apiVersion' | 'describe' | 'invoke' | 'getStatus' | 'whenReady' | 'subscribe'>;
declare module '@dancingai/inspection/client' {
  interface DancingaiNamespace {
    readonly page?: DancingaiPageClient;
    readonly describe?: DancingaiPageClient['describe'];
    readonly invoke?: DancingaiPageClient['invoke'];
    readonly getStatus?: DancingaiPageClient['getStatus'];
    readonly whenReady?: DancingaiPageClient['whenReady'];
    readonly subscribe?: DancingaiPageClient['subscribe'];
    readonly html?: DancingaiPageClient['html'];
    readonly css?: DancingaiPageClient['css'];
    readonly notes?: DancingaiPageClient['notes'];
    readonly resources?: DancingaiPageClient['resources'];
    readonly panels?: DancingaiPageClient['panels'];
    readonly events?: DancingaiPageClient['events'];
  }
}
/** @aiPurpose Discover the original installed Page client. @aiUsage Never mounts UI or connects to a service. */
export function getDancingaiPageClient(view?: Window | null): DancingaiPageClient | undefined {return (view === undefined ? globalThis.window : view)?.dancingai?.page;}

const publicationSlot = Symbol.for('@dancingai/page-capabilities/publication/1');
type Publication = {
  namespace: NonNullable<Window['dancingai']>;
  original: boolean;
  entries: DancingaiPageClient[];
  published: Set<string>;
  webMcp?: ReturnType<typeof registerPageWebMcp>;
};
function aliases(facade: DancingaiPageClient) {return {page: facade, describe: facade.describe, invoke: facade.invoke, getStatus: facade.getStatus, whenReady: facade.whenReady, subscribe: facade.subscribe, html: facade.html, css: facade.css, notes: facade.notes, resources: facade.resources, panels: facade.panels, events: facade.events};}

export function publishPageCapabilityClient(document: Document, host: PageCapabilityHost): () => void {
  const view = document.defaultView!;
  const original = view.dancingai;
  if (original !== undefined && (!original || typeof original !== 'object')) throw TypeError('window.dancingai belongs to another value');
  const namespace = original ?? {};
  let state = Reflect.get(document, publicationSlot) as Publication | undefined;
  if (state?.namespace !== namespace) state = undefined;
  if (!state && 'page' in namespace) return () => {}; // A foreign publisher retains its slot.
  state ??= {namespace, original: !!original, entries: [], published: new Set()};
  const facade = Object.freeze({...host.client, apiVersion: host.apiVersion, describe: host.describe, invoke: host.invoke, getStatus: host.getStatus, whenReady: host.whenReady, subscribe: host.subscribe});
  const previous = state.entries.at(-1), values = aliases(facade), before = previous && aliases(previous);
  const changed: string[] = [];
  const owned = state;
  const isCurrent = (entry: DancingaiPageClient) =>
    view.dancingai === namespace && namespace.page === entry && owned.entries.at(-1) === entry;
  function syncWebMcp() {
    owned.webMcp?.dispose();
    const active = owned.entries.at(-1);
    owned.webMcp = active && isCurrent(active) && active.getStatus().current
      ? registerPageWebMcp(document, active, () => isCurrent(active)) : undefined;
  }
  let inspection: GlobalObjectInspectionLease | undefined;
  try {
    for (const [key, value] of Object.entries(values)) {
      if (key in namespace && (!state.published.has(key) || Object.getOwnPropertyDescriptor(namespace, key)?.value !== Reflect.get(before ?? {}, key))) continue;
      Object.defineProperty(namespace, key, {value, configurable: true, enumerable: true}); state.published.add(key); changed.push(key);
    }
    if (!original) view.dancingai = namespace;
    inspection = acquireGlobalObjectInspection(document, {
      describePage: () => isCurrent(facade) ? describeBrowserPage(facade, owned.webMcp?.status() ?? 'unavailable') : undefined,
    });
  } catch (error) {inspection?.dispose(); for (const key of changed) {if (before) Object.defineProperty(namespace, key, {value: Reflect.get(before, key), configurable: true, enumerable: true}); else {Reflect.deleteProperty(namespace, key); state.published.delete(key);}} throw error;}
  state.entries.push(facade); Reflect.set(document, publicationSlot, state);
  syncWebMcp();
  let released = false;
  return () => {
    if (released) return; released = true;
    try {
      const active = owned.entries.at(-1) === facade;
      owned.entries = owned.entries.filter(entry => entry !== facade);
      if (active) {
        const replacement = owned.entries.at(-1), next = replacement && aliases(replacement);
        for (const key of owned.published) if (Object.getOwnPropertyDescriptor(namespace, key)?.value === Reflect.get(values, key)) {
          if (next) Object.defineProperty(namespace, key, {value: Reflect.get(next, key), configurable: true, enumerable: true}); else Reflect.deleteProperty(namespace, key);
        }
      }
      if (active) syncWebMcp();
      if (!owned.entries.length && Reflect.get(document, publicationSlot) === owned) Reflect.deleteProperty(document, publicationSlot);
    } finally {
      try {inspection?.dispose();} finally {
        if (!owned.entries.length && !owned.original && view.dancingai === namespace && Reflect.ownKeys(namespace).length === 0) Reflect.deleteProperty(view, 'dancingai');
      }
    }
  };
}
