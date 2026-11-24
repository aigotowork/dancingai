import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createFileFeedbackReadRecipe} from '../src/current-files.mjs';

test('remote handoff retains explicit admission selection without server-local storage arguments', () => {
  const recipe = createFileFeedbackReadRecipe({address: 'notes/note.md', workspace: '/server/workspace',
    storage: {kind: 'sqlite', database: '/server/private.db'},
    connection: {origin: 'https://central.example', projectId: 'review', tokenEnv: 'REVIEW_TOKEN'},
  });
  assert.ok(recipe.argv.includes('--connection')); assert.ok(recipe.argv.includes('--project'));
  assert.equal(recipe.argv.includes('--workspace'), false); assert.equal(recipe.argv.includes('--database'), false);
  assert.equal(recipe.command.includes('/server/private.db'), false);
  assert.ok(recipe.argv.includes('REVIEW_TOKEN'));
});

test('remote recipe retains option-looking opaque IDs literally through the shell and JSON input', () => {
  const address = "--weird'$(echo BAD)`pwd`\n.md#comments/x";
  const recipe = createFileFeedbackReadRecipe({address, workspace: '/server', connection: {endpoint: 'https://central.example/review/', projectId: 'project'}});
  const output = spawnSync('/bin/sh', ['-c', `dancingai() { printf '%s\\0' "$@"; }; ${recipe.command}`], {encoding: 'utf8'});
  assert.equal(output.status, 0, output.stderr);
  assert.deepEqual(output.stdout.split('\0').slice(0, -1), recipe.argv);
  assert.deepEqual(recipe.argv.slice(0, 4), ['service', 'feedback', 'records', 'read']);
  assert.deepEqual(JSON.parse(recipe.argv.at(-1)), {address});
});

test('prefixed endpoint survives a read recipe without becoming a root origin', () => {
  const recipe = createFileFeedbackReadRecipe({address: 'notes/note.md', workspace: '/server/workspace',
    connection: {endpoint: 'https://central.example/review/', spaceId: 'one'},
  });
  assert.deepEqual(recipe.argv.slice(4, 8), ['--connection', 'remote', '--endpoint', 'https://central.example/review/']);
  assert.equal(recipe.argv.includes('--origin'), false);
  assert.throws(() => createFileFeedbackReadRecipe({address: 'a.md', workspace: '.', connection: {origin: 'https://one.example', endpoint: 'https://two.example/review/'}}), /origin or endpoint/);
});
