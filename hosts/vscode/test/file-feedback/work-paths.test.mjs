import assert from 'node:assert/strict';
import test from 'node:test';
import {gunzipSync} from 'node:zlib';
import {profileTransport} from '../../dist/file-feedback/work-diagnostics.js';
import {observeWork, unpackWorkPaths} from '@icomment/xschema';
const identity = {id: 1, traceId: 'paths', operationId: 'request-1'};
const frames = lines => lines.map(line => {const match = /^\[iComment\] query\.work\.(profile|causal|paths|end) (.*)\n$/.exec(line); assert.ok(match); return {event: match[1], ...JSON.parse(match[2])};});
async function capture() {let profile; observeWork({...identity, paths: true, onProfile: value => {profile = value;}}, () => 42); await new Promise(resolve => setImmediate(resolve)); return profile;}
test('selected path report is compactly framed within unchanged shared transport limits', async () => {
  const profile = await capture(), lines = [];
  profileTransport(identity, {write(line) {lines.push(line); return true;}})(profile);
  const values = frames(lines), terminal = values.at(-1), pathFrames = values.filter(value => value.event === 'paths');
  const wire = Buffer.from(pathFrames.map(value => value.data).join(''), 'base64');
  const packed = JSON.parse((pathFrames[0].encoding === 'gzip' ? gunzipSync(wire, {maxOutputLength: 65536}) : wire).toString());
  assert.deepEqual(unpackWorkPaths(packed), profile.paths);
  assert.deepEqual(terminal.paths, {seen: 1, emitted: 1}); assert.equal(terminal.limits.profileBytes, 65536);
  assert.equal(terminal.limits.frames, 256); assert.equal(terminal.limits.bytes, 524288); assert.equal(terminal.limits.queuedBytes, 32768);
  assert.ok(lines.every(line => Buffer.byteLength(line) < 4096));
  assert.ok(values.find(value => value.event === 'profile').pathsExpected);
});
test('oversize compact paths preserve base and causal with explicit path loss', async () => {
  const profile = await capture(), lines = [];
  profile.paths.links = [{kind: 'shared', traceId: 'x'.repeat(65536), operationId: 'oversize-fixture'}];
  profileTransport(identity, {write(line) {lines.push(line); return true;}})(profile);
  const values = frames(lines), terminal = values.at(-1);
  assert.equal(terminal.emitted, 1); assert.deepEqual(terminal.paths, {seen: 1, emitted: 0});
  assert.equal(terminal.causal.emitted, 1); assert.equal(terminal.dropped.oversize, 1);
});
