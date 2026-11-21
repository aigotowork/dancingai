/** Repository test-only fixture materialization; reads pinned original bytes, never imports a producer. */
import assert from 'node:assert/strict';
import {cp, readdir, readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
export async function fixtureInventory(root) {
  const rows = [];
  async function visit(directory, prefix = '') {
    for (const entry of await readdir(directory, {withFileTypes: true})) {
      assert.equal(entry.isSymbolicLink(), false); const path = join(directory, entry.name), name = prefix + entry.name;
      if (entry.isDirectory()) await visit(path, name + '/');
      else {assert.equal(entry.isFile(), true); const bytes = await readFile(path); rows.push({path: name, bytes: bytes.length, sha256: digest(bytes)});}
    }
  }
  await visit(root); return rows.sort((a, b) => a.path.localeCompare(b.path));
}
export async function copyClosedFixture(source, destination, manifestSha256) {
  const bytes = await readFile(join(source, 'manifest.json')); assert.equal(digest(bytes), manifestSha256, 'original fixture manifest changed');
  const manifest = JSON.parse(bytes); assert.equal(manifest.schema, 'feedback-history-fixture/1');
  assert.equal(manifest.producerClosed, true); assert.equal(manifest.originalUnchanged, true);
  assert.ok(manifest.files.length <= 500 && manifest.files.reduce((sum,row) => sum + row.bytes, 0) <= 8388608);
  assert.deepEqual((await fixtureInventory(source)).filter(row => row.path !== 'manifest.json'), manifest.files);
  const expected = await readFile(join(source, 'expected.json')); assert.equal(digest(expected), manifest.expectedSha256);
  for (const directory of manifest.directories) {
    assert.ok(['store', 'journal'].includes(directory.name));
    await cp(join(source, directory.name), join(destination, directory.name), {recursive: true});
    assert.deepEqual(await fixtureInventory(join(destination, directory.name)), directory.files);
  }
  return JSON.parse(expected);
}
