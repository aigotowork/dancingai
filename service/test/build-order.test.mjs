import assert from 'node:assert/strict';
import test from 'node:test';
import {dependencyOrder} from '../scripts/build.mjs';

test('new contract dependencies precede providers and the selected host', () => {
  const packages = [
    {name: 'host', dependencies: {provider: '0.0.0'}},
    {name: 'provider', dependencies: {contract: '0.0.0'}},
    {name: 'contract', dependencies: {metadata: '0.0.0', zod: '*'}},
    {name: 'metadata'},
  ];
  assert.deepEqual(dependencyOrder(packages).map(pkg => pkg.name), ['metadata', 'contract', 'provider', 'host']);
});

test('a source dependency cycle fails before invoking native builders', () => {
  assert.throws(() => dependencyOrder([
    {name: 'provider', dependencies: {contract: '*'}},
    {name: 'contract', dependencies: {provider: '*'}},
  ]), /Cyclic source build dependency/);
});
