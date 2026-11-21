/** State-source selection must not collapse several application stores into the first handle. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createStore} from 'zustand/vanilla';
import {QueryClient} from '@tanstack/react-query';
import {createClientAdapterContextAuthority, createClientAdapterContextLifecycle} from '../dist/client/providers/adapter-context-lifecycle.js';
import {createEcosystemEvidenceLifecycle} from '../dist/client/evidence/ecosystem-evidence-lifecycle.js';
import {inspectionContract, correlateInspectionResult, LayoutRelationsResultSchema} from '@dancingai/inspection-contracts/protocol';

const scope = {projectId: 'project', sessionId: 'original-session'};
test('registered sources read their own current store/cache and refuse replaced context', async t => {
  const first = createStore(() => ({count: 2})), second = createStore(() => ({count: 11})), query = new QueryClient();
  query.setQueryData(['inventory'], {available: 8});
  const authority = createClientAdapterContextAuthority();
  const context = {publicApis: [{id: 'first', kind: 'zustand-store', handle: first}, {id: 'second', kind: 'zustand-store', handle: second}, {id: 'cache', kind: 'react-query-client', handle: query}], libraryVersions: {zustand: '5.0.8', '@tanstack/react-query': '5.90.5'}};
  const registration = authority.register(context), adapterContext = createClientAdapterContextLifecycle({source: authority});
  const lifecycle = createEcosystemEvidenceLifecycle({bus: {invalidateAllComponentState() {}, registerStateAdapterSlot() {return () => {};}}, styleHints: {dispose() {}}, adapterContext});
  t.after(() => {lifecycle.dispose(); authority.dispose(); query.clear();});
  assert.equal(lifecycle.activate(), undefined);
  const {sources, generation} = lifecycle.getStateSources(scope);
  assert.deepEqual(sources.map(source => source.id), ['first', 'second', 'cache']);
  const read = sourceId => lifecycle.getGlobalState({sourceId, generation}, scope, new AbortController().signal);
  const frozen = await read('second'); assert.equal(frozen.status, 'captured'); assert.equal(frozen.value.count, 11);
  assert.equal((await read('first')).value.count, 2);
  assert.equal((await read('cache')).value.queries[0].data.available, 8);
  second.setState({count: 7}); assert.equal((await read('second')).value.count, 7); assert.equal(frozen.value.count, 11);
  assert.equal((await read('missing')).reason, 'state-source-not-registered');
  const pending = read('second'); registration.update({...context, publicApis: context.publicApis.slice(0, 1)});
  assert.equal((await pending).reason, 'context-generation-changed');
  assert.equal((await read('first')).reason, 'context-generation-changed');
  registration.dispose(); assert.equal(lifecycle.getStateSources(scope).sources.length, 0);
});

test('native query contracts reject foreign results and ungrounded layout relations', () => {
  const native = inspectionContract.get_global_state, params = {sourceId: 'first', generation: 1};
  const result = {...scope, status: 'captured', sourceId: 'first', generation: 1, adapter: 'ecosystem.zustand', value: {count: 2}, capturedAt: 1, limitations: []};
  assert.equal(correlateInspectionResult(native, result, params, scope), true);
  for (const foreign of [{projectId: 'other'}, {sessionId: 'other'}, {sourceId: 'second'}, {generation: 2}]) assert.equal(correlateInspectionResult(native, {...result, ...foreign}, params, scope), false);
  const layout = {...scope, target: {type: 'component', componentId: 'component'}, coordinateSpace: 'viewport-css-pixels', capturedAt: 1, viewport: {width: 800, height: 600, deviceScaleFactor: 1}, boxes: [], relations: [{from: 'invented', to: 'other', type: 'above'}], truncated: false, limitations: []};
  assert.equal(LayoutRelationsResultSchema.safeParse(layout).success, false);
  assert.equal(inspectionContract.get_layout_relations['~orpc'].inputSchema.safeParse({sessionId: scope.sessionId, params: {target: layout.target, maxBoxes: 129}}).success, false);
});
