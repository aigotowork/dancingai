import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createContextCaller} from '../../dist/context/index.js';
const service = overrides => ({stopAdmission() {}, async whenDrained() {}, async importCapture() {throw new Error('unused');}, async read(address, lane = 'summary') {return {state: 'unavailable', resourceAddress: address, lane, message: 'not retained'};}, ...overrides});
test('caller rejects a valid result for a different retained address', async () => {
  const client = createContextCaller(service({async read() {return {state: 'unavailable', resourceAddress: 'contexts/other.json', lane: 'summary', message: 'missing'};}}));
  await assert.rejects(client.read({resourceAddress: 'contexts/original.json'}), error => error.code === 'SERVICE_UNAVAILABLE');
});
test('caller preserves partial/unknown imports without replay', async () => {
  let count = 0;
  const client = createContextCaller(service({async importCapture() {count++; return {state: 'failed', effect: 'unknown', message: 'connection lost after original bytes', steps: [{kind: 'bytes', address: 'contexts/original.png', effect: 'saved'}]};}}));
  const capture = {snapshot: {kind: 'component', basis: 'runtime', page: {url: 'http://localhost/', title: ''}, capturedAt: '2026-11-04T00:00:00.000Z', component: {id: 'one', displayName: 'One'}, scope: {sessionId: 'original'}, gaps: []}};
  const result = await client.importCapture({capture});
  assert.equal(result.effect, 'unknown'); assert.equal(result.steps[0].effect, 'saved'); assert.equal(count, 1);
});
test('native caller retains admitted original extension fields', async () => {
  let original;
  const client = createContextCaller(service({async importCapture(input) {original = input.capture; return {state: 'failed', effect: 'none', message: 'not stored', steps: []};}}));
  const capture = {snapshot: {kind: 'component', basis: 'runtime', page: {url: 'http://localhost/', title: '', originalRoute: '/original'}, capturedAt: '2026-11-04T00:00:00.000Z', component: {id: 'one', displayName: 'One'}, scope: {sessionId: 'original'}, gaps: [], originalObservation: {retained: true}}};
  await client.importCapture({capture});
  assert.deepEqual(original, capture);
});
