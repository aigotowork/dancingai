import {ObjectInspectionError, type ObjectHandle, type ObjectInspectionProvider, type InspectedObject, type ObjectLease, type ObjectInspectionEvent} from './contracts.js';
import {defineObjectInspectionProvider} from './provider.js';
import {releaseObjectResources} from './lifecycle.js';
import {readObjectSources} from './sources.js';

let nextScope = 0;
/** Registration owns tool references only. No provider disposal destroys application objects. */
export function createObjectInspection(options: {isCurrent?: () => boolean} = {}) {
  const scope = `objects-${Date.now().toString(36)}-${++nextScope}-${Math.random().toString(36).slice(2)}`;
  const providers = new Map<string, {provider: ObjectInspectionProvider; generation: number; highlights: Set<ObjectLease>}>();
  let generation = 0, disposed = false;
  const listeners = new Set<(event: ObjectInspectionEvent) => void>();
  function publish(event: ObjectInspectionEvent) {for (const listener of [...listeners]) {try {listener(event);} catch { /* A subscriber cannot roll back a committed registration. */ }}}
  function active() {if (disposed || options.isCurrent?.() === false) throw new ObjectInspectionError('STALE', 'Object inspection has ended');}
  function source(id: string) {
    active(); const entry = providers.get(id);
    if (!entry || !entry.provider.isCurrent()) throw new ObjectInspectionError('STALE', 'Object source is no longer current');
    return entry;
  }
  function resolve(handle: ObjectHandle) {
    const entry = source(handle.source);
    if (handle.scope !== scope || entry.generation !== handle.generation) throw new ObjectInspectionError('STALE', 'Object handle belongs to a different registration');
    return entry;
  }
  function inspect(handle: ObjectHandle): InspectedObject {
    const entry = resolve(handle), value = entry.provider.inspect(handle.id);
    if (!value) throw new ObjectInspectionError('NOT_FOUND', 'Object is no longer available');
    const native = entry.provider.getObject?.(handle.id);
    const associated = native ? readObjectSources(native) : [];
    if (resolve(handle) !== entry) throw new ObjectInspectionError('STALE', 'Source changed during inspection');
    return associated.length ? {...value, sources: [...(value.sources ?? []), ...associated]} : value;
  }
  function reference(sourceId: string, id: string): ObjectHandle {
    const entry = source(sourceId), handle = Object.freeze({scope, source: sourceId, generation: entry.generation, id});
    inspect(handle); return handle;
  }
  function getObject(handle: ObjectHandle) {
    const entry = resolve(handle);
    const object = entry.provider.getObject?.(handle.id);
    if (!object) {
      inspect(handle);
      throw new ObjectInspectionError('UNAVAILABLE', 'This object has no exposed native instance');
    }
    if (resolve(handle) !== entry) throw new ObjectInspectionError('STALE', 'Source changed during object resolution');
    return object;
  }
  async function capture(handle: ObjectHandle, kind: 'capture' | 'captureScene' | 'exportObject' = 'capture') {
    const before = inspect(handle), action = before.capabilities?.[kind];
    if (!action) throw new ObjectInspectionError('UNAVAILABLE', `Object does not support ${kind}`);
    const image = await action(), after = inspect(handle);
    if (before.revision !== after.revision) throw new ObjectInspectionError('STALE', 'Object changed during image capture');
    return image;
  }
  return {
    register(provider: ObjectInspectionProvider): ObjectLease {
      active(); provider = defineObjectInspectionProvider(provider);
      if (providers.has(provider.id)) throw new ObjectInspectionError('CONFLICT', 'Object source is already registered');
      const entry = {provider, generation: ++generation, highlights: new Set<ObjectLease>()}; providers.set(provider.id, entry);
      publish({type: 'registered', source: provider.id, generation: entry.generation});
      return {dispose() {if (providers.get(provider.id) === entry) {
        providers.delete(provider.id);
        try {releaseObjectResources([...entry.highlights].map(highlight => () => highlight.dispose()));} finally {entry.highlights.clear(); publish({type: 'unregistered', source: provider.id, generation: entry.generation});}
      }}};
    },
    /** No initial notification; subscribe then read sources. Registration events are not a property-change stream. */
    subscribe(listener: (event: ObjectInspectionEvent) => void) {active(); listeners.add(listener); return () => {listeners.delete(listener);};},
    sources() {active(); return [...providers.values()].filter(({provider}) => provider.isCurrent()).map(({provider, generation}) => ({id: provider.id, label: provider.label, generation, ...(provider.hitTest ? {canPick: true} : {})}));},
    list(sourceId: string, limit = 100) {
      if (!Number.isInteger(limit) || limit < 1 || limit > 2000) throw new ObjectInspectionError('INVALID', 'Limit must be an integer between 1 and 2000');
      const entry = source(sourceId), result = entry.provider.list(limit);
      if (source(sourceId) !== entry) throw new ObjectInspectionError('STALE', 'Source changed during discovery');
      return {items: result.items.slice(0, limit).map(item => ({...item, handle: Object.freeze({scope, source: sourceId, generation: entry.generation, id: item.id})})), truncated: result.truncated || result.items.length > limit};
    },
    reference, inspect, getObject, capture,
    bounds(handle: ObjectHandle) {const result = inspect(handle).capabilities?.bounds?.(); inspect(handle); return result;},
    highlight(handle: ObjectHandle): ObjectLease {
      const entry = resolve(handle), action = inspect(handle).capabilities?.highlight;
      if (!action) throw new ObjectInspectionError('UNAVAILABLE', 'Object does not support highlighting');
      const lease = action(); try {inspect(handle);} catch (error) {lease.dispose(); throw error;}
      const owned = {dispose() {if (entry.highlights.delete(owned)) lease.dispose();}};
      entry.highlights.add(owned); return owned;
    },
    hitTest(sourceId: string, point: {x: number; y: number}) {
      if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) throw new ObjectInspectionError('INVALID', 'Point must be finite');
      const entry = source(sourceId), id = entry.provider.hitTest?.(point);
      if (source(sourceId) !== entry) throw new ObjectInspectionError('STALE', 'Source changed during hit testing');
      return id === undefined ? undefined : reference(sourceId, id);
    },
    dispose() {
      if (disposed) return; disposed = true;
      try {releaseObjectResources([...providers.values()].flatMap(entry => [...entry.highlights].map(lease => () => lease.dispose())));}
      finally {providers.clear(); publish({type: 'disposed'}); listeners.clear();}
    },
  };
}
export type ObjectInspection = ReturnType<typeof createObjectInspection>;
