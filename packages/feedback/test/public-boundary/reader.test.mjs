/** @aiPurpose Keep only current public factories and explicit removed-export assertions. */
import './deny-retired.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';

test('public roots and removed subpaths cannot expose retired writers', async () => {
  assert.deepEqual(Object.keys(await import('@dancingai/feedback/storage')), []);
  const application = await import('@dancingai/feedback');
  assert.equal(typeof application.composeFeedbackRecords, 'function');
  assert.equal(application.composeProjectApplication, undefined);
  assert.equal(application.composeCurrentFeedback, undefined);
  const service = await import('@dancingai/feedback/service');
  assert.equal(service.composeFeedbackRecords, application.composeFeedbackRecords);
  assert.equal(service.composeCurrentFeedback, undefined);
  const node = await import('@dancingai/feedback/node');
  assert.equal(typeof node.createFeedback, 'function');
  assert.deepEqual(Object.keys(node).filter(name => /^(?:create|open|compose)/.test(name)).sort(), ['createFeedback', 'createFeedbackProvider', 'createFileImportPlacement']);
  assert.equal(node.createCurrentFileFeedback, undefined);
  assert.equal(node.composeProjectApplication, undefined);
  assert.match(import.meta.resolve('@dancingai/feedback/file-query/views.required.yaml'), /\/bindings\/files\/query\/views\.required\.yaml$/);
  for (const entry of ['attempts', 'recovery-storage', 'attachments/drafts', 'attachments/recovery', 'attachments/import-drafts', 'attachments.css']) {
    assert.match(import.meta.resolve('@dancingai/feedback-ui/' + entry), /\/dist\/features\/current-files\//);
  }
  assert.deepEqual(Object.keys(await import('@dancingai/feedback/clients/bridge')), []);
  for (const entry of ['@dancingai/feedback/workbench', '@dancingai/feedback/commands', '@dancingai/feedback/journal', '@dancingai/feedback/testing/project', '@dancingai/feedback/testing/provider', '@dancingai/feedback/testing/capture', '@dancingai/feedback/testing/review',
    ...['', '/node', '/importing', '/reviews', '/sharing', '/sharing/node', '/sharing/responses', '/decisions'].map(suffix => '@dancingai/feedback/current' + suffix),
    ...['annotations', 'discussion', 'reviews', 'packets', 'resources', 'verification', 'verification/selection', 'testing', 'current-files', 'current-files/attempts', 'current-files/recovery-storage', 'current-files/attachments/drafts', 'current-files/attachments/recovery', 'current-files/attachments/import-drafts', 'current-files/attachments.css'].map(name => '@dancingai/feedback-ui/' + name)]) {
    assert.throws(() => import.meta.resolve(entry), {code: 'ERR_PACKAGE_PATH_NOT_EXPORTED'});
  }
});
