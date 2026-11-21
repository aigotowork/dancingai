import test from 'node:test';
import assert from 'node:assert/strict';
import {parseFileInvocation} from '../../dist/current-files/arguments.js';

test('new scalar/list ENV defaults are explicit, CLI replaces lists and offline ignores source configuration', () => {
  const env = {ICOMMENT_FILE_MEMBER: '["a.md","a.md"]', ICOMMENT_FILE_TITLE: 'ENV title', ICOMMENT_FILE_OUTPUT: 'from-env.json'};
  const inherited = parseFileInvocation(['file', 'share', 'submit'], env);
  assert.deepEqual(inherited.values.member, ['a.md', 'a.md']); assert.equal(inherited.values.title, 'ENV title');
  const explicit = parseFileInvocation(['file', 'share', 'submit', '--member', 'b.md', '--title', 'CLI title'], env);
  assert.deepEqual(explicit.values.member, ['b.md']); assert.equal(explicit.values.title, 'CLI title');
  assert.throws(() => parseFileInvocation(['file', 'share', 'preview'], {ICOMMENT_FILE_MEMBER: '[1]'}), /array/);
  assert.throws(() => parseFileInvocation(['file', 'share', 'preview', '--member', 'a.md', '--review', 'r.md'], {}), /exactly/);
  const cleared = parseFileInvocation(['file', 'review', 'members', 'round.md', '--clear-members'], env);
  assert.equal(cleared.values.member, undefined);
  const offline = parseFileInvocation(['file', 'share', 'inspect', 'fixed.json'], {ICOMMENT_FILE_CONFIG: '', ICOMMENT_FILE_WORKSPACE: ''});
  assert.equal(offline.values.config, undefined); assert.equal(offline.values.workspace, undefined);
  const prior = parseFileInvocation(['file', 'reply', 'a.md', '--body', 'Explicit'], {ICOMMENT_FILE_PATH: 'must-not-apply.md'});
  assert.equal(prior.values.path, undefined);
});
