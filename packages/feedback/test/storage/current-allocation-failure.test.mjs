import assert from 'node:assert/strict';
import test, {mock} from 'node:test';
import * as fs from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

let selected, writes = 0;
mock.module('node:fs/promises', {exports: {...fs, open: async (...args) => {
  const handle = await fs.open(...args);
  if (args[0] !== selected) return handle;
  return {close: () => handle.close(), writeFile: async source => {
    writes++; await handle.writeFile(source.slice(0, 40), 'utf8');
    throw Object.assign(new Error('Controlled disk full after actual partial write.'), {code: 'ENOSPC'});
  }};
}}});
const {openFileFeedbackStore, resolveFileFeedbackWorkspace} = await import('@dancingai/feedback/storage/files');

test('F8: actual partial collection creation preserves unknown effect and canonical allocated address without replay', async t => {
  const root = await fs.mkdtemp(join(tmpdir(), 'allocation-partial-'));
  t.after(() => fs.rm(root, {recursive: true, force: true}));
  const workspace = await resolveFileFeedbackWorkspace({cwd: root, configFile: false});
  selected = join(workspace.root, 'comments.yaml');
  const store = openFileFeedbackStore(workspace);
  const result = await store.createAnnotation('comments.yaml', {metadata: {schema: 'feedback-annotation', status: 'open', target: {kind: 'directory', ref: '.'}}, content: 'Original write.'});
  assert.equal(result.ok, false); assert.equal(result.effect, 'unknown');
  assert.equal(result.error.address, 'comments.yaml#comments/c100'); assert.equal(writes, 1);
  const bytes = await fs.readFile(selected, 'utf8'); assert.equal(bytes.length, 40);
  assert.deepEqual(await fs.readdir(workspace.root), ['comments.yaml']);
  assert.equal((await store.read('comments.yaml#comments/c100')).ok, false);
});
