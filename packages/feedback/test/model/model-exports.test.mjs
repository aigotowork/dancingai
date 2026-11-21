import assert from 'node:assert/strict';
import test from 'node:test';

test('canonical model entries expose domain values without compatibility paths', async () => {
  for (const suffix of ['', '/reviews', '/sharing', '/sharing/responses', '/decisions', '/importing']) {
    const model = `@icomment/core/model${suffix}`;
    assert.ok(await import(model));
    assert.match(import.meta.resolve(model), /\/dist\/model\//);
    assert.throws(() => import.meta.resolve(`@icomment/core/current${suffix}`), {code: 'ERR_PACKAGE_PATH_NOT_EXPORTED'});
  }
  assert.match(import.meta.resolve('@dancingai/feedback/model-schema/definitions.yaml'), /definitions\.yaml$/);
  assert.throws(() => import.meta.resolve('@icomment/core/current-schema/definitions.yaml'), {code: 'ERR_PACKAGE_PATH_NOT_EXPORTED'});
});


test('original root retains readers and values without retired writer functions', async () => {
  const core = await import('@dancingai/feedback/history-model');
  for (const name of ['applyMutation', 'setReviewMembers', 'submitReview', 'createPacket', 'editAnnotationBody', 'appendMessage']) {
    assert.equal(core[name], undefined);
  }
  for (const name of ['summarizeEvidence', 'packetItemIdForAnnotation', 'readPacketItem', 'parseContract', 'canonicalJson', 'selectResolutionCandidate']) {
    assert.equal(typeof core[name], 'function');
  }
});
