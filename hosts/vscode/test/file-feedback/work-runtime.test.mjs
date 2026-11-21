import assert from 'node:assert/strict';
import test from 'node:test';
import {WorkRuntime, observeWork, summarizeWork, unpackWorkPaths} from '@icomment/xschema';
import {profileTransport} from '../../dist/file-feedback/work-diagnostics.js';
import {workEvidence} from '../../../../capabilities/xschema/.docs/file-data-system/.controller/independent/consumer-campaign-runner.mjs';

test('runtime-retained profiles and original finite Editor transport carry identical raw facts', async () => {
  const runtime = new WorkRuntime({policy: {enabled: true}, timeline: true}), messages = [];
  const identity = {id: 1, traceId: 'sdk-transport', operationId: 'request-1'};
  const onProfile = profileTransport(identity, {write(line) {
    const match = /^\[iComment\] query\.work\.(profile|causal|paths|end) (.*)\n$/.exec(line);
    messages.push({event: `query.work.${match[1]}`, ...JSON.parse(match[2])}); return true;
  }});
  try {
    assert.equal(observeWork({runtime, ...identity, onProfile}, () => 19), 19);
    await new Promise(resolve => setImmediate(resolve));
    const wire = workEvidence(messages, 1, summarizeWork, {workMessages: 0, parseErrors: 0, tailCharacters: 0}, unpackWorkPaths);
    assert.equal(wire.profiles.length, 1); assert.deepEqual(wire.profiles[0], runtime.profile(identity));
    assert.equal(wire.profiles[0].observation.schema, 'local.operation.v1'); assert.deepEqual(wire.gaps, []);
    assert.deepEqual(wire.terminal.dropped, {oversize: 0, capacity: 0, transport: 0, serialization: 0});
  } finally {runtime.close();}
});
