import test from 'node:test';
import assert from 'node:assert/strict';
import {currentReference} from '../dist/bindings/files/references.js';

test('carrier-relative directory refs normalize their original root without broadening file or fragment rules', () => {
  for (const [owner, ref, expected] of [
    ['.icomments/comments.yaml#comments/c100', '../', '.'],
    ['admin/.icomments/comments.yaml#comments/c100', '../', 'admin'],
    ['admin/.icomments/comments.yaml#comments/c100', '../../', '.'],
    ['admin/notes.yaml#comments/c100', './', 'admin'],
    ['notes.yaml#comments/c100', './', '.'],
    ['admin/notes.yaml#comments/c100', '.', '.'],
  ]) assert.equal(currentReference(owner, ref, true), expected);
  for (const [owner, ref] of [
    ['.icomments/comments.yaml#comments/c100', '../../'],
    ['admin/.icomments/comments.yaml#comments/c100', '../../../'],
    ['.icomments/comments.yaml#comments/c100', '../#comments/c100'],
    ['.icomments/comments.yaml#comments/c100', '/'],
    ['.icomments/comments.yaml#comments/c100', '../..//'],
  ]) assert.throws(() => currentReference(owner, ref, true));
  assert.throws(() => currentReference('.icomments/comments.yaml#comments/c100', '../'));
  assert.throws(() => currentReference('admin/notes.yaml#comments/c100', './'));
  assert.equal(currentReference('.icomments/comments.yaml#comments/c100', '../target.md'), 'target.md');
  assert.equal(currentReference('.icomments/comments.yaml#comments/c100', './other.yaml#comments/c100'), '.icomments/other.yaml#comments/c100');
});
