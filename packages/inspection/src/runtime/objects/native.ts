import {ObjectInspectionError, type ObjectHandle} from './contracts.js';
import {describeObject, defineObjectDescription} from './describe.js';
import type {ObjectInspection} from './registry.js';

let nextAccess = 0;
const key = (handle: ObjectHandle) => JSON.stringify([handle.scope, handle.source, handle.generation, handle.id]);
function isHandle(value: object): value is ObjectHandle {
  const fields = Object.getOwnPropertyDescriptors(value);
  return ['scope', 'source', 'id'].every(name => fields[name] && 'value' in fields[name]! && typeof fields[name]!.value === 'string')
    && !!fields.generation && 'value' in fields.generation && Number.isInteger(fields.generation.value);
}
/** JS owns reads, calls and selective serialization; retention is explicit and owner-scoped. */
export function createNativeObjectAccess(inspection: Pick<ObjectInspection, 'sources' | 'list' | 'getObject'>) {
  const scope = `retained-${++nextAccess}-${Math.random().toString(36).slice(2)}`, retained = new Map<string, {handle: ObjectHandle; object: object; owner: ObjectHandle; root: object}>();
  let sequence = 0, disposed = false;
  function active() {if (disposed) throw new ObjectInspectionError('STALE', 'Native access has ended');}
  function retainedObject(handle: ObjectHandle) {
    const value = retained.get(key(handle));
    if (!value || inspection.getObject(value.owner) !== value.root) throw new ObjectInspectionError('STALE', 'Retained object owner has ended or changed');
    return value;
  }
  function get(handle: ObjectHandle) {active(); return handle.scope === scope ? retainedObject(handle).object : inspection.getObject(handle);}
  let self: object;
  const api = {
    sources() {active(); return inspection.sources();},
    list(source: string, limit = 100) {active(); return inspection.list(source, limit);},
    find(query: {source?: string; type?: string; name?: string}) {
      active(); const matches: ObjectHandle[] = [];
      for (const source of inspection.sources()) {
        if (query.source && source.id !== query.source) continue;
        const result = inspection.list(source.id, 2000);
        if (result.truncated) throw new ObjectInspectionError('LIMIT', 'Discovery is truncated; select an explicit handle through list');
        for (const item of result.items) if ((!query.type || item.type === query.type) && (!query.name || item.label === query.name)) matches.push(item.handle);
      }
      if (matches.length > 1) throw new ObjectInspectionError('CONFLICT', 'Multiple objects match; select an explicit handle through list');
      return matches[0] ?? null;
    },
    get,
    describe(target: object = self): ReturnType<typeof describeObject> {active(); return describeObject(isHandle(target) ? get(target) : target);},
    retain(object: object, owner: ObjectHandle): ObjectHandle {
      active(); if (!object || (typeof object !== 'object' && typeof object !== 'function')) throw new ObjectInspectionError('INVALID', 'Only native objects may be retained');
      const rootOwner = owner.scope === scope ? retainedObject(owner).owner : owner, root = inspection.getObject(rootOwner);
      for (const value of retained.values()) {
        if (value.object === object && key(value.owner) === key(rootOwner) && value.root === root) return value.handle;
      }
      if (retained.size >= 200) throw new ObjectInspectionError('LIMIT', 'Release unused retained handles before adding more');
      const handle = Object.freeze({scope, source: rootOwner.source, generation: rootOwner.generation, id: `object-${++sequence}`});
      retained.set(key(handle), {handle, object, owner: Object.freeze({...rootOwner}), root}); return handle;
    },
    release(handle: ObjectHandle) {
      active(); if (handle.scope !== scope) throw new ObjectInspectionError('INVALID', 'Release accepts only handles retained by this access instance');
      retained.delete(key(handle));
    },
    dispose() {disposed = true; retained.clear();},
  };
  self = api;
  return defineObjectDescription(api, {type: 'NativeObjectAccess', description: 'Discover handles, get original objects, then read and call them using ordinary JavaScript.', methods: [
    {name: 'sources', effect: 'read', description: 'List active object sources.'},
    {name: 'list', effect: 'read', description: 'List object summaries and handles in one source; inspect truncated before assuming completeness.'},
    {name: 'find', effect: 'read', description: 'Find exactly one object by source, type or name. Ambiguous or truncated discovery is rejected.'},
    {name: 'get', effect: 'read', description: 'Return the original object. Existing JS references cannot be revoked.'},
    {name: 'describe', effect: 'read', description: 'Describe a handle, native object, or this API when omitted; no recursive traversal.'},
    {name: 'retain', effect: 'write', description: 'Explicitly retain a returned native object or function under an owner handle.'},
    {name: 'release', effect: 'write', description: 'Release a retained tool handle without destroying the application object.'},
    {name: 'dispose', effect: 'write', description: 'End this native access instance; shared callers should release their owning lease instead.'},
  ]});
}
export type NativeObjectAccess = ReturnType<typeof createNativeObjectAccess>;
