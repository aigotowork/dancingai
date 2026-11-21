/** A third-party adapter example: no Runtime, Page UI, Vite plugin or server is required. */
import {defineObjectDescription, defineObjectInspectionProvider} from '@dancingai/inspection/objects';
import {registerObjectInspectionProvider} from '@dancingai/inspection/objects/browser';

export function injectExampleAdapter(document: Document) {
  let active = true;
  const state = {count: 0};
  const service = defineObjectDescription({getState: () => state, increment() {return ++state.count;}}, {
    type: 'InjectedService', description: 'Native application service exposed by an injected adapter.',
    methods: [{name: 'getState', effect: 'read', returns: {type: 'native-object'}}, {name: 'increment', effect: 'write', returns: {type: 'number'}}],
  });
  const objects = new Map<string, object>([['service', service], ['state', state]]);
  const provider = defineObjectInspectionProvider({
    id: 'example-injected', label: 'Injected custom adapter', protocolVersion: 1,
    isCurrent: () => active,
    list(limit) {const items = [...objects.keys()].map(id => ({id, label: id, type: id === 'service' ? 'InjectedService' : 'InjectedState'})); return {items: items.slice(0, limit), truncated: items.length > limit};},
    inspect(id) {
      if (!objects.has(id)) return;
      return {id, label: id, type: id === 'service' ? 'InjectedService' : 'InjectedState', data: {count: state.count},
        relations: id === 'service' ? [{type: 'owns-state', target: {source: 'example-injected', id: 'state'}}] : [], gaps: []};
    },
    getObject: id => objects.get(id),
  });
  const registration = registerObjectInspectionProvider(provider, {document});
  return {service, state, dispose() {if (!active) return; active = false; registration.dispose();}};
}
