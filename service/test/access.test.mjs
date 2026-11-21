import assert from 'node:assert/strict';
import test from 'node:test';
import {deploymentPortable} from '../scripts/access.mjs';

test('explicit actor opts central into public HTTP; one environment token selects token access without changing mapping', () => {
  const original = {server: {id: 'central', name: 'Central'}, projectId: 'original-project', space: {id: 'original-space', directory: 'annotations'}, allowedOrigins: ['https://subject.example']};
  assert.deepEqual(deploymentPortable(original), original);
  assert.deepEqual(deploymentPortable(original, ''), original);
  assert.equal(deploymentPortable(undefined), undefined);
  assert.throws(() => deploymentPortable(undefined, 'selected-token'));
  assert.throws(() => deploymentPortable(original, 'selected-token'));
  const configured = {...original, serviceActor: {id: 'service:central-public', displayName: 'Central'}};
  const before = structuredClone(configured);
  const publicAccess = deploymentPortable(configured);
  assert.deepEqual(publicAccess, {...original, access: {mode: 'public', actor: configured.serviceActor}});
  assert.deepEqual(deploymentPortable(configured, ''), publicAccess);
  const tokenAccess = deploymentPortable(configured, 'selected-token');
  assert.deepEqual(tokenAccess, {...original, access: {mode: 'token', actor: configured.serviceActor, token: 'selected-token'}});
  assert.deepEqual(configured, before);
  for (const token of ['contains whitespace', '\n', 'x'.repeat(4097)]) assert.throws(() => deploymentPortable(configured, token));
  assert.throws(() => deploymentPortable({...configured, serviceActor: {id: 'original-user'}}));
  assert.throws(() => deploymentPortable({...configured, access: {mode: 'public'}}));
});

