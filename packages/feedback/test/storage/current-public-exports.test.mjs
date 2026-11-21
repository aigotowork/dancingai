import assert from 'node:assert/strict';
import test from 'node:test';

test('canonical file storage exports omit retired compatibility paths', async () => {
  for (const suffix of ['', '/sharing']) {
    assert.ok(await import('@dancingai/feedback/storage/files' + suffix));
    assert.throws(() => import.meta.resolve('@icomment/storage/current-files' + suffix), {code: 'ERR_PACKAGE_PATH_NOT_EXPORTED'});
  }
  const {createFileFeedbackShareStore} = await import('@dancingai/feedback/storage/files/sharing');
  const {createFeedbackShareStore} = await import('@dancingai/feedback/storage/sharing');
  assert.equal(createFileFeedbackShareStore, createFeedbackShareStore);
});
