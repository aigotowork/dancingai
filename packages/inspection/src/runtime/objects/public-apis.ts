import type {AdapterPublicContext} from '../../adapters/contracts.js';
import type {ObjectInspectionProvider} from './contracts.js';

/** Borrow existing adapter-context public handles; the owning runtime remains the only registration authority. */
export function createPublicApiObjectProvider(options: {
  id?: string;
  getPublicApis(): readonly AdapterPublicContext[];
  isCurrent(): boolean;
}): ObjectInspectionProvider {
  const source = options.id ?? 'public-apis', identities = new WeakMap<object, number>(); let serial = 0;
  function inventory() {
    return options.getPublicApis().map(api => {
      let identity = identities.get(api.handle); if (!identity) {identity = ++serial; identities.set(api.handle, identity);}
      return {id: JSON.stringify([api.id, identity]), api};
    });
  }
  return {
    id: source, label: 'Runtime public APIs', isCurrent: options.isCurrent,
    list(limit) {const items = inventory(); return {items: items.slice(0, limit).map(({id, api}) => ({id, label: api.label ?? api.id, type: api.kind})), truncated: items.length > limit};},
    getObject: id => inventory().find(entry => entry.id === id)?.api.handle,
    inspect(id) {
      const api = inventory().find(entry => entry.id === id)?.api; if (!api) return;
      return {id, label: api.label ?? api.id, type: api.kind, data: {publicId: api.id, version: api.version ?? null}, relations: [], gaps: []};
    },
  };
}
