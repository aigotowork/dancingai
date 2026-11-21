/** @aiPurpose Check the new read-only Mock's supply, scope, absence and reset guarantees; this does not exercise a real provider. */
import assert from 'node:assert/strict';
import {createContextMock} from './context-mock';
import type {ContextSource, ContextLane} from './context-view.contract';

const mock = createContextMock(), source: ContextSource = mock;
const {spaceId, initialResource, initialLane, display} = mock.fixture;
const catalogue = await source.client.listContexts({spaceId});
assert.equal(catalogue.items.length, 8);
assert.deepEqual(catalogue.items.map(item => item.resourceAddress), display.map(item => item.resourceAddress));
assert.equal(catalogue.complete, true);
assert.equal(initialResource, 'contexts/CTX-0086');
assert.equal(initialLane, 'visual');
const lanes: ContextLane[] = ['summary', 'snapshot', 'structure', 'source', 'state', 'visual'];
let available = 0, unavailable = 0;
for (const item of catalogue.items) {
  for (const lane of lanes) {
    const result = await mock.client.readContext({spaceId, resourceAddress: item.resourceAddress, lane});
    assert.equal(result.resourceAddress, item.resourceAddress);
    assert.equal(result.lane, lane);
    assert.equal(result.state === 'available', item.summary.lanes.includes(lane));
    if (result.state === 'available') available++; else unavailable++;
    if (result.state === 'available' && result.lane === 'source') assert.deepEqual(Object.keys(result.value).sort(), ['file', 'line']);
  }
}
assert.equal(available, 44);
assert.equal(unavailable, 4);
assert.equal((await mock.client.readContext({spaceId, resourceAddress: 'contexts/absent', lane: 'visual'})).state, 'not-found');
await assert.rejects(mock.client.listContexts({spaceId: 'other-space'}), /not admitted/);
await assert.rejects(mock.client.readContext({spaceId: 'other-space', resourceAddress: initialResource}), /not admitted/);
await assert.rejects(mock.client.listContexts({spaceId, limit: 0}));
await assert.rejects(mock.client.readContext({spaceId, resourceAddress: '../outside'}));
const bounded = await mock.client.listContexts({spaceId, limit: 1});
assert.equal(bounded.items.length, 1);
assert.equal(bounded.complete, false);
catalogue.items[0].summary.label = 'mutated caller snapshot';
assert.equal((await mock.client.listContexts({spaceId})).items[0].summary.label, 'FilterToolbar');
mock.reset('partial');
assert.equal(mock.generation, 1);
assert.equal(mock.calls.length, 0);
assert.deepEqual(await mock.client.listContexts({spaceId}), {...mock.fixture.catalogue, items: mock.fixture.catalogue.items.slice(0, 4), complete: false, unavailable: 1});
mock.reset('empty');
assert.deepEqual(await mock.client.listContexts({spaceId}), {items: [], complete: true, unavailable: 0});
assert.equal((await mock.client.readContext({spaceId, resourceAddress: initialResource})).state, 'not-found');
mock.reset('unavailable');
await assert.rejects(mock.client.listContexts({spaceId}), /observation unavailable/);
assert.equal((await mock.client.readContext({spaceId, resourceAddress: initialResource})).state, 'unavailable');
mock.reset();
assert.equal(mock.generation, 4);
assert.equal(mock.calls.length, 0);
assert.equal((await mock.client.listContexts({spaceId})).items.length, 8);
const controller = new AbortController(); controller.abort();
const before = mock.calls.length;
await assert.rejects(mock.client.listContexts({spaceId}, {signal: controller.signal}));
assert.equal(mock.calls.length, before);
assert.equal(createContextMock().generation, 0);
assert.equal(createContextMock().calls.length, 0);
console.log(JSON.stringify({baseline: mock.fixture.baselineId, records: 8, laneReads: 48, available, unavailable, checks: ['native schema parsing', 'scope refusal', 'missing resource/lane', 'bounded coverage', 'snapshot isolation', 'empty/partial/unavailable', 'reset generation/calls', 'abort', 'factory isolation']}));
