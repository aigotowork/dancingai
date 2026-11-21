/** Bounded diagnostic transport checks against the selected private emitted Editor module. */
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {gunzipSync} from 'node:zlib';
import {profileTransport} from '../../dist/file-feedback/work-diagnostics.js';

const identity = {id: 1, traceId: 'trace', operationId: 'request-1'};
const makeProfile = (operationId = identity.operationId) => ({schema: 'xschema.work.v1', traceId: identity.traceId,
  operationId, kind: 'consumer', outcome: 'completed', startedAt: new Date().toISOString(), elapsedMs: 1,
  metrics: {}, stages: {}, links: [], gaps: [], dropped: {metrics: 0, links: 0, gaps: 0}});
const decoded = lines => lines.map(line => {
  const match = /^\[iComment\] query\.work\.(profile|causal|end) (.*)\n$/.exec(line);
  assert.ok(match); return {event: match[1], ...JSON.parse(match[2])};
});
const payload = (frames, event) => {
  const parts = frames.filter(frame => frame.event === event).sort((a, b) => a.part - b.part);
  const data = Buffer.from(parts.map(frame => frame.data).join(''), 'base64');
  return JSON.parse((parts[0].encoding === 'gzip' ? gunzipSync(data, {maxOutputLength: 65536}) : data).toString());
};

test('causal detail is separately framed under the original shared capacity', () => {
  const lines = [], source = {...makeProfile(), causal: {context: {}, buckets: [], dropped: {buckets: 0, counterCells: 0},
    startMs: 1, clock: {id: 'clock', processId: 1, timeOriginMs: 0}, metricsEnabled: true,
    timeline: {policy: 'first-n', capacity: 128, attempted: 0, dropped: 0, spans: []}}};
  profileTransport(identity, {write(line) {lines.push(line); return true;}})(source);
  const frames = decoded(lines), terminal = frames.at(-1);
  assert.equal(payload(frames, 'profile').causal, undefined);
  assert.deepEqual(payload(frames, 'causal'), source.causal);
  assert.equal(terminal.emitted, 1); assert.deepEqual(terminal.causal, {seen: 1, emitted: 1});
  assert.ok(terminal.observerMs >= 0); assert.ok(lines.every(line => Buffer.byteLength(line) < 4096));
  assert.deepEqual(Object.values(terminal.dropped), [0, 0, 0, 0]);
});

test('oversized causal detail preserves base profile and explicit loss', () => {
  const lines = [];
  profileTransport(identity, {write(line) {lines.push(line); return true;}})({...makeProfile(), causal: {oversize: 'x'.repeat(65536)}});
  const frames = decoded(lines), terminal = frames.at(-1);
  assert.equal(payload(frames, 'profile').operationId, identity.operationId);
  assert.equal(terminal.emitted, 1); assert.equal(terminal.causal.emitted, 0); assert.equal(terminal.dropped.oversize, 1);
});

test('profile capacity stays finite and a terminal is still attempted', () => {
  const lines = [], emit = profileTransport(identity, {write(line) {lines.push(line); return true;}});
  for (let index = 0; index < 140; index++) emit(makeProfile(`child-${index}`));
  emit(makeProfile());
  const terminal = decoded(lines).at(-1);
  assert.equal(terminal.event, 'end'); assert.equal(terminal.seen, 141); assert.equal(terminal.emitted, 128);
  assert.equal(terminal.dropped.capacity, 13); assert.ok(terminal.frames <= 256); assert.ok(terminal.bytes <= 512 * 1024);
});

test('sink refusal, sink throw and encoding failure cannot escape diagnostics', () => {
  let attempts = 0;
  const refused = profileTransport(identity, {write() {attempts++; return false;}});
  assert.doesNotThrow(() => refused(makeProfile())); assert.equal(attempts, 2);
  assert.doesNotThrow(() => profileTransport(identity, {write() {throw new Error('sink');}})(makeProfile()));
  const cyclic = makeProfile(); cyclic.links.push(cyclic);
  const lines = [];
  assert.doesNotThrow(() => profileTransport(identity, {write(line) {lines.push(line); return true;}})(cyclic));
  assert.equal(decoded(lines).at(-1).dropped.serialization, 1);
});
