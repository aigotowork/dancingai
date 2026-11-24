import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createFileFeedbackReadRecipe } from '@dancingai/cli/current-files';

test('public read recipe remains literal shell argv with hostile address and workspace spellings', () => {
  const recipe = createFileFeedbackReadRecipe({ address: "-a'$(echo NOT_DATA)`echo BAD`\n.md#comments/c100", workspace: "/tmp/a b'$(pwd)" });
  const script = `dancingai() { printf '%s\\0' "$@"; }; ${recipe.command}`;
  const result = spawnSync('/bin/sh', ['-c', script], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(result.stdout.split('\0').slice(0, -1), recipe.argv);
  assert.deepEqual(recipe.argv.slice(0, 5), ['file', 'get', '--storage', 'files', '--workspace']);
  assert.throws(() => createFileFeedbackReadRecipe({ address: 'a\0b', workspace: '.' }), TypeError);
});

test('SQLite recipe preserves the original database identity as literal arguments', () => {
  const database = "/tmp/db'$(echo BAD).sqlite";
  const recipe = createFileFeedbackReadRecipe({address: 'opinions/one', workspace: '/work', storage: {kind: 'sqlite', database}});
  const result = spawnSync('/bin/sh', ['-c', `dancingai() { printf '%s\\0' "$@"; }; ${recipe.command}`], {encoding: 'utf8'});
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(result.stdout.split('\0').slice(0, -1), recipe.argv);
  assert.deepEqual(recipe.storage, {kind: 'sqlite', database});
  assert.deepEqual(recipe.argv.slice(0, 6), ['file', 'get', '--storage', 'sqlite', '--database', database]);
});
