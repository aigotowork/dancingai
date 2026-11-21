import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir, readFile, readdir, rm, writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {workspace} from './current-files-fixture.mjs';

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jvGkAAAAASUVORK5CYII=', 'base64');
const digest = bytes => 'sha256:' + createHash('sha256').update(bytes).digest('hex');
const annotation = resources => ({metadata:{schema:'feedback-annotation', target:{kind:'file', ref:'report.md'}, status:'open', ...(resources ? {resources} : {})}});

test('all resource help remains offline even with bad configuration, ENV and nonexistent operands', async t => {
  const {root, run} = await workspace(t);
  await writeFile(join(root, '.icomment.yaml'), 'invalid: [');
  const before = await readdir(root);
  for (const command of [[], ['import'], ['get'], ['export'], ['attach'], ['detach']]) {
    assert.match(run(['resource', ...command, '--help'], {env:{ICOMMENT_FILE_CONFIG:'/missing', ICOMMENT_FILE_FORMAT:'bad'}}), /resource/);
  }
  assert.deepEqual(await readdir(root), before);
});

test('F10/F11: PNG and generic binary import, image-only comment/reply, discovery and byte-identical export', async t => {
  const {base, root, run} = await workspace(t);
  const image = join(base, 'image.png'); await writeFile(image, png);
  const imported = run(['resource', 'import', image, '--media-type', 'image/png']).result;
  assert.equal(imported.ok, true); assert.deepEqual(imported.steps.map(step => step.effect), ['saved', 'saved']);
  const resource = imported.value.address, metadata = imported.value.record.metadata;
  assert.equal(metadata.mediaType, 'image/png'); assert.equal(metadata.byteLength, png.length); assert.equal(metadata.digest, digest(png));
  assert.deepEqual(await readFile(imported.value.localPath), png);
  const record = run(['create', '--input', '-', '--attach', resource], {input:JSON.stringify(annotation())}).result.address;
  assert.equal(record, '.icomments/comments.yaml#comments/c100');
  const read = run(['get', 'c100']).result.items[0].record;
  assert.equal(read.content, ''); assert.equal(read.metadata.resources.length, 1);
  const materials = run(['materials', 'c100'], {code:2}).result;
  assert.equal(materials.attachments.ok, true);
  assert.equal(materials.attachments.value.items[0].resource.address, resource);
  assert.equal(materials.attachments.value.items[0].resource.localPath, imported.value.localPath);
  const binary = Buffer.from([0, 255, 128, 1, 10, 192]); const attachment = join(base, 'payload.dat'); await writeFile(attachment, binary);
  const general = run(['resource', 'import', attachment]).result;
  assert.equal(general.value.record.metadata.mediaType, 'application/octet-stream');
  const reply = run(['reply', 'c100', '--body', '', '--attach', general.value.address]).result.steps[0];
  assert.equal(reply.result.ok, true);
  const discussion = run(['discussion', 'c100']).result;
  assert.equal(discussion.responses.items[0].read.record.content, '');
  assert.equal(discussion.responses.items[0].read.record.metadata.outputs.length, 1);
  const replyMaterials = run(['materials', reply.address], {code:2}).result.attachments.value;
  assert.equal(replyMaterials.field, 'outputs'); assert.equal(replyMaterials.items[0].resource.address, general.value.address);
  run(['resource', 'detach', reply.address, general.value.address], {code:1});
  for (const [selected, expected] of [[resource, png], [general.value.address, binary]]) {
    const described = run(['resource', 'get', selected]).result;
    assert.equal(described.ok, true); assert.equal(described.value.digest, digest(expected));
    assert.equal(described.value.verification.digest, true); assert.equal(described.value.verification.byteLength, true);
    assert.equal('bytes' in described.value, false);
    const destination = join(base, selected === resource ? 'copy.png' : 'copy.dat');
    assert.equal(run(['resource', 'export', selected, '--output', destination]).result.output.ok, true);
    assert.deepEqual(await readFile(destination), expected);
    run(['resource', 'export', selected, '--output', destination], {code:1});
    assert.deepEqual(await readFile(destination), expected);
  }
  assert.equal(run(['create', '--input', '-'], {input:JSON.stringify(annotation()), code:1}).result.ok, false);
  run(['reply', 'c100', '--body-file', '-'], {input:'  ', code:1});
  assert.ok((await readdir(root)).includes('.icomments'));
});

test('F12: duplicate attach, detach, last-resource refusal and changed/missing bytes preserve shared files', async t => {
  const {base, run} = await workspace(t);
  const file = join(base, 'material.bin'); await writeFile(file, Buffer.from([255, 0, 65]));
  const imported = run(['resource', 'import', file]).result.value;
  const original = run(['create', '--input', '-', '--attach', imported.address], {input:JSON.stringify(annotation())}).result.address;
  const other = run(['create', '--input', '-'], {input:JSON.stringify({...annotation(), content:'Text remains'})}).result.address;
  run(['resource', 'attach', other, imported.address]); run(['resource', 'attach', other, imported.address]);
  assert.equal(run(['get', other]).result.items[0].record.metadata.resources.length, 1);
  run(['resource', 'detach', original, imported.address], {code:1});
  run(['resource', 'detach', other, imported.address]);
  assert.deepEqual(await readFile(imported.localPath), Buffer.from([255, 0, 65]));
  assert.equal(run(['get', original]).result.items[0].record.metadata.resources.length, 1);
  run(['resource', 'attach', other, 'missing.yaml'], {code:1});
  await writeFile(imported.localPath, Buffer.from([255, 0, 66]));
  const changed = run(['resource', 'get', imported.address], {code:1}).result;
  assert.equal(changed.ok, false); assert.ok(changed.resource.localPath);
  const exported = join(base, 'refused.bin'); run(['resource', 'export', imported.address, '--output', exported], {code:1});
  await assert.rejects(readFile(exported), {code:'ENOENT'});
  await rm(imported.localPath);
  assert.equal(run(['resource', 'get', imported.address], {code:1}).result.ok, false);
});

test('F12: child import and resource-only discussion resolve original bytes from a parent workspace', async t => {
  const {base, root, run} = await workspace(t);
  const child = join(root, 'admin'); await mkdir(child); await writeFile(join(child, 'report.md'), 'Child source');
  const file = join(base, 'child.png'); await writeFile(file, png);
  const imported = run(['resource', 'import', file, '--workspace', child, '--media-type', 'image/png']).result.value;
  const note = run(['create', '--workspace', child, '--input', '-', '--attach', imported.address], {input:JSON.stringify(annotation())}).result.address;
  run(['reply', note, '--workspace', child, '--attach', imported.address]);
  const parentResource = `admin/${imported.address}`, parentNote = `admin/${note}`;
  const parent = run(['resource', 'get', parentResource]).result.value;
  assert.equal(parent.digest, digest(png)); assert.equal(parent.localPath, imported.localPath);
  const discussion = run(['discussion', parentNote]).result;
  assert.equal(discussion.responses.items.length, 1);
  const material = run(['materials', parentNote], {code:2}).result.attachments.value.items[0];
  assert.equal(material.resource.address, parentResource); assert.equal(material.resource.localPath, imported.localPath);
  const output = join(base, 'parent-copy.png'); run(['resource', 'export', parentResource, '--output', output]);
  assert.deepEqual(await readFile(output), png);
});

test('explicit import boundaries handle zero bytes, limits, malformed media, missing inputs and unfetched URI', async t => {
  const {base, run, create} = await workspace(t);
  const empty = join(base, 'empty.bin'); await writeFile(empty, Buffer.alloc(0));
  const zero = run(['resource', 'import', empty]).result.value;
  assert.equal(run(['resource', 'get', zero.address]).result.value.byteLength, 0);
  const larger = join(base, 'large.bin'); await writeFile(larger, Buffer.from([0, 255, 128]));
  run(['resource', 'import', larger, '--max-bytes', '2'], {code:1});
  const saved = run(['resource', 'import', larger]).result.value;
  run(['resource', 'get', saved.address, '--max-bytes', '2'], {code:1});
  run(['resource', 'export', saved.address, '--max-bytes', '2', '--output', join(base, 'too-large-output')], {code:1});
  await assert.rejects(readFile(join(base, 'too-large-output')), {code:'ENOENT'});
  const overDefault = join(base, 'over-default.bin'); await writeFile(overDefault, Buffer.alloc(8 * 1024 * 1024 + 1));
  run(['resource', 'import', overDefault], {code:1});
  run(['resource', 'import', larger, '--media-type', 'bad mime'], {code:1});
  run(['resource', 'import', join(base, 'missing')], {code:1});
  run(['resource', 'import', base], {code:1});
  run(['resource', 'import', larger, '--name', '../escape'], {code:1});
  await create('.icomments/external.yaml', {schema:'feedback-resource', location:{uri:'http://127.0.0.1:1/unfetched'}}, '');
  const uri = run(['resource', 'get', '.icomments/external.yaml']).result.value;
  assert.equal(uri.state, 'external');
  run(['resource', 'export', '.icomments/external.yaml', '--output', join(base, 'never-created')], {code:1});
});

test('resource import retains actual partial/unknown steps and export never retries unknown file output', async t => {
  const {base, root, run} = await workspace(t);
  const file = join(base, 'source.bin'); await writeFile(file, Buffer.from([0, 255, 1, 2]));
  const preload = join(base, 'resource-failure.mjs');
  await writeFile(preload, `
import fs from 'node:fs';
import {syncBuiltinESMExports} from 'node:module';
const open = fs.promises.open;
fs.promises.open = async function(path, flags, ...rest) {
  const name = String(path), creates = typeof flags === 'number' ? !!(flags & fs.constants.O_CREAT) : String(flags).includes('w');
  if (creates && process.env.FAIL_RESOURCE_METADATA === '1' && name.startsWith(process.env.RESOURCE_ROOT) && /\\.(?:yaml|md)$/.test(name)) throw Object.assign(new Error('Injected descriptor refusal'), {code:'EACCES'});
  const handle = await open.call(this, path, flags, ...rest);
  if (creates && (process.env.FAIL_RESOURCE_BYTES === '1' && name.startsWith(process.env.RESOURCE_ROOT) && !/\\.(?:yaml|md)$/.test(name) || name === process.env.FAIL_EXPORT_PATH)) {
    const writeFile = handle.writeFile.bind(handle);
    handle.writeFile = async (...args) => {await writeFile(...args); throw Object.assign(new Error('Injected failure after actual bytes'), {code:'EIO'});};
  }
  return handle;
};
syncBuiltinESMExports();
`);
  const partial = run(['resource', 'import', file], {code:2, nodeArgs:['--import', preload], env:{FAIL_RESOURCE_METADATA:'1', RESOURCE_ROOT:root}}).result;
  assert.equal(partial.ok, false); assert.equal(partial.effect, 'partial');
  assert.equal(partial.steps[0].effect, 'saved'); assert.equal(partial.steps[1].effect, 'none');
  assert.deepEqual(await readFile(join(root, partial.steps[0].address)), await readFile(file));
  const unknown = run(['resource', 'import', file], {code:3, nodeArgs:['--import', preload], env:{FAIL_RESOURCE_BYTES:'1', RESOURCE_ROOT:root}}).result;
  assert.equal(unknown.ok, false); assert.equal(unknown.effect, 'unknown');
  assert.equal(unknown.steps[0].effect, 'unknown'); assert.equal(unknown.steps[1].effect, 'not_attempted');
  assert.deepEqual(await readFile(join(root, unknown.steps[0].address)), await readFile(file));
  const imported = run(['resource', 'import', file]).result.value;
  const output = join(base, 'unknown-export.bin');
  const failed = run(['resource', 'export', imported.address, '--output', output], {code:3, nodeArgs:['--import', preload], env:{FAIL_EXPORT_PATH:output}}).result;
  assert.equal(failed.output.effect, 'unknown'); assert.equal(failed.output.error.path, output);
  assert.deepEqual(await readFile(output), await readFile(file));
});
