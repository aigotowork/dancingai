import assert from 'node:assert/strict';
import test from 'node:test';
import {gzipSync} from 'node:zlib';
import {profileTransport} from '../../dist/file-feedback/work-diagnostics.js';
import {observeWork, summarizeWork, summarizeWorkPaths, unpackWorkPaths} from '@icomment/xschema';
import {workEvidence, workPathEvidence} from '../../../../capabilities/xschema/.docs/file-data-system/.controller/independent/consumer-campaign-runner.mjs';

const identity = {id: 1, traceId: 'bounded-wire', operationId: 'request-1'};
const omissions = {workMessages: 0, parseErrors: 0, tailCharacters: 0};
const json = value => JSON.parse(JSON.stringify(value));
async function capture() {
  let profile;
  observeWork({...identity, paths: true, onProfile: value => {profile = value;}}, () => 42);
  await new Promise(resolve => setImmediate(resolve)); return profile;
}
function encode(profile) {
  const messages = [];
  profileTransport(identity, {write(line) {
    assert.ok(Buffer.byteLength(line) < 4096);
    const match = /^\[iComment\] query\.work\.(profile|causal|paths|end) (.*)\n$/.exec(line);
    messages.push({event: `query.work.${match[1]}`, ...JSON.parse(match[2])}); return true;
  }})(profile);
  return messages;
}
const read = messages => workEvidence(messages, 1, summarizeWork, omissions, unpackWorkPaths);

test('gzip frames roundtrip selected profiles and expose independent request/operation views', async () => {
  const profile = await capture(), messages = encode(profile), result = read(messages);
  assert.ok(messages.some(frame => frame.encoding === 'gzip'));
  assert.deepEqual(json(result.profiles), json([profile])); assert.deepEqual(result.gaps, []);
  const views = workPathEvidence({1: result}, summarizeWorkPaths);
  assert.equal(views.status, 'observed'); assert.equal(views.requests[1].operations[0].status, 'observed');
  assert.deepEqual(views.requests[1].operations[0].summary.paths, views.summary.paths);
  assert.equal(result.terminal.limits.profileBytes, 65536); assert.equal(result.terminal.limits.bytes, 524288);
});

test('highly compressible decoded overflow is rejected before compression', async () => {
  const profile = await capture(); profile.gaps = ['x'.repeat(65536)];
  const result = read(encode(profile));
  assert.equal(result.profiles.length, 0); assert.equal(result.terminal.dropped.oversize, 1);
});

test('bounded decoder refuses bombs, corrupt gzip, unknown encodings and incorrect declared size', async () => {
  const original = encode(await capture()), base = original.find(frame => frame.event === 'query.work.profile');
  assert.equal(base.parts, 1);
  const changes = [
    {encoding: 'gzip', decodedBytes: 65536, data: gzipSync(Buffer.from('x'.repeat(65537))).toString('base64')},
    {encoding: 'gzip', decodedBytes: 2, data: Buffer.from('broken gzip').toString('base64')},
    {encoding: 'other'}, {decodedBytes: base.decodedBytes + 1}, {decodedBytes: 65537}, {data: '!not-base64!'},
  ];
  for (const change of changes) {
    const messages = structuredClone(original); Object.assign(messages.find(frame => frame.event === base.event), change);
    const result = read(messages); assert.equal(result.profiles.length, 0); assert.equal(result.status, 'incomplete');
  }
});

test('mixed fragment metadata invalidates the complete payload; legacy uncompressed data remains readable', async () => {
  const profile = await capture(), original = encode(profile), base = original.find(frame => frame.event === 'query.work.profile');
  const split = Math.ceil(base.data.length / 8) * 4;
  const fragments = [{...base, parts: 2, part: 0, data: base.data.slice(0, split)},
    {...base, parts: 2, part: 1, encoding: undefined, decodedBytes: undefined, data: base.data.slice(split)}];
  const broken = read([...fragments, ...original.filter(frame => frame !== base)]);
  assert.ok(broken.gaps.includes('inconsistent_profile_frame')); assert.equal(broken.profiles.length, 0);
  const {paths, causal, ...legacy} = profile;
  const legacyFrames = [{event: 'query.work.profile', ...identity, sequence: 1, part: 0, parts: 1,
    data: Buffer.from(JSON.stringify(legacy)).toString('base64')},
    {event: 'query.work.end', ...identity, seen: 1, emitted: 1, causal: {seen: 0, emitted: 0}, dropped: {}}];
  assert.deepEqual(json(read(legacyFrames).profiles), json([legacy]));
});

test('metrics-only multi-profile requests retain complete values within the original wire budget', async () => {
  const {paths, causal, ...base} = await capture(), messages = [], profiles = [];
  base.metrics = Object.fromEntries(Array.from({length: 160}, (_, i) => [`work.population.${i}`, {unit: 'count', aggregation: 'sum'}]));
  base.stages = {operation: {elapsedMs: 1, counters: Object.fromEntries(Object.keys(base.metrics).map((name, i) => [name, i]))}};
  const emit = profileTransport(identity, {write(line) {
    const match = /^\[iComment\] query\.work\.(profile|causal|paths|end) (.*)\n$/.exec(line);
    assert.ok(Buffer.byteLength(line) < 4096);
    messages.push({event: `query.work.${match[1]}`, ...JSON.parse(match[2])}); return true;
  }});
  for (let i = 0; i < 37; i++) {
    const profile = {...base, operationId: i === 36 ? identity.operationId : `child-${i}`};
    profiles.push(profile); emit(profile);
  }
  const result = read(messages);
  assert.deepEqual(json(result.profiles), json(profiles)); assert.deepEqual(result.gaps, []);
  assert.ok(messages.some(frame => frame.encoding === 'gzip'));
  assert.equal(result.terminal.emitted, 37); assert.ok(Object.values(result.terminal.dropped).every(value => value === 0));
  assert.equal(result.terminal.limits.profileBytes, 65536); assert.equal(result.terminal.limits.frames, 256);
  assert.equal(result.terminal.limits.bytes, 524288); assert.equal(result.terminal.paths, undefined);
});

test('request transport gaps do not hide a retained complete operation', async () => {
  const profile = await capture(), result = read(encode(profile));
  result.gaps = ['profile_count_mismatch']; result.status = 'incomplete';
  const views = workPathEvidence({1: result}, summarizeWorkPaths);
  assert.equal(views.status, 'incomplete'); assert.equal(views.requests[1].status, 'incomplete');
  assert.equal(views.requests[1].operations[0].status, 'observed');
  assert.deepEqual(views.requests[1].transportGaps, result.gaps);
});
