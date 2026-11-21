import { fileURLToPath } from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile, unlink, symlink, mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { bundleApi, fixtureFiles, writeFixture, encode, rebind, digest } from './packet-bundle-support.mjs';
const { inspectPacketBundle } = await bundleApi();
async function directory(t) { const root = await mkdtemp(join('/tmp', 'icomment-cli-packet-nifo-inspect-')); t.diagnostic(`owned root=${root}; pid=${process.pid}; cleanup=after-test`); t.after(() => rm(root, { recursive: true, force: true })); return root; }
async function inspected(t, modify, options) { const f = await fixtureFiles(options); modify?.(f); const root = await directory(t); await writeFixture(root, f.files); return { f, root, result: await inspectPacketBundle({ bundleDirectory: root }) }; }

test('actual normal/gap/corrupt versioned fixtures classify independently of Client or config', async () => {
  for (const [name, status, code] of [['normal','complete',0],['gap','partial',2],['corrupt','corrupt',1]]) {
    const result = await inspectPacketBundle({ bundleDirectory: fileURLToPath(new URL(`../examples/packet/v1/${name}`, import.meta.url)) });
    assert.equal(result.report.status, status); assert.equal(result.exitCode, code); assert.equal(result.report.domainWrites, 0);
  }
});
test('normal preserves ordered frozen triples, all summaries and exact BOM/CRLF/emoji bytes', async t => {
  const { f, root, result } = await inspected(t);
  assert.equal(result.exitCode, 0); assert.deepEqual(result.report.manifest.packet, f.packet); assert.deepEqual(result.report.slots, f.slots);
  assert.deepEqual(await readFile(join(root, 'bytes/000000-000000.bin')), Buffer.from(f.frozen.bytes));
  assert.equal(result.report.bytesRead, [...f.files.values()].reduce((n,b) => n+b.length,0));
});
test('gap retains middle position and capture-time missing without an empty attachment', async t => {
  const { result } = await inspected(t, null, { gap: true }); assert.equal(result.exitCode, 2);
  assert.equal(result.report.slots[1].status, 'gap'); assert.ok(result.report.evidence.some(e => e.status === 'captured-missing'));
  assert.equal(result.report.manifest.files.filter(f => f.path.startsWith('bytes/')).length, 1);
});
for (const [label, modify, expected = 'corrupt'] of [
  ['byte shorter', f => f.files.set('bytes/000000-000000.bin', f.frozen.bytes.slice(1))],
  ['byte longer', f => f.files.set('bytes/000000-000000.bin', Buffer.concat([f.frozen.bytes,Buffer.from([0])]))],
  ['same size wrong byte', f => { const b=Buffer.from(f.frozen.bytes);b[0]^=1;f.files.set('bytes/000000-000000.bin',b); }],
  ['manifest marker mismatch', f => f.files.set('manifest.json', Buffer.from('{}'))],
  ['missing marker', f => f.files.delete('publication.json'), 'incomplete'],
  ['damaged marker', f => f.files.set('publication.json', Buffer.from('{'))],
  ['unknown envelope', f => rebind(f.files, { schemaVersion:'icomment.packet-export/2' }), 'unsupported'],
  ['historical packet test label', f => rebind(f.files, { packet:{...f.packet,schemaVersion:'0.1'} }), 'unsupported'],
  ['unknown manifest field', f => rebind(f.files, { secret:'unexpected' })],
  ['unknown marker field', f => { const m=JSON.parse(f.files.get('publication.json'));m.extra=1;f.files.set('publication.json',encode(m)); }],
  ['duplicate path', f => rebind(f.files, { files:[...f.manifest.files,f.manifest.files[0]] })],
  ['absolute path', f => { f.manifest.files[0].path='/tmp/payload';rebind(f.files,{files:f.manifest.files}); }],
  ['parent traversal', f => { f.manifest.files[0].path='../payload';rebind(f.files,{files:f.manifest.files}); }],
  ['case variant', f => { f.manifest.files[0].path='BYTES/000000-000000.bin';rebind(f.files,{files:f.manifest.files}); }],
  ['wrong inventory media type', f => { f.manifest.files[0].mediaType='image/png';rebind(f.files,{files:f.manifest.files}); }],
  ['extra file', f => f.files.set('extra.txt',Buffer.from('extra'))],
  ['missing slots', f => f.files.delete('slots.json')],
  ['reordered slots', f => {f.files.set('slots.json',encode([...f.slots].reverse()));rebind(f.files);} ],
  ['missing terminal slot', f => {f.files.set('slots.json',encode(f.slots.slice(0,-1)));rebind(f.files);} ],
  ['duplicate slot', f => {f.files.set('slots.json',encode([f.slots[0],f.slots[0],f.slots[2]]));rebind(f.files);} ],
  ['changed frozen version', f => {f.slots[0].item.annotation.version++;f.files.set('slots.json',encode(f.slots));rebind(f.files);} ],
  ['changed evidence revision', f => {f.evidence[0].summary.revisionId='wrong-revision';f.files.set('evidence.json',encode(f.evidence));rebind(f.files);} ],
  ['wrong byte manifest hash after rebinding inventory', f => {f.evidence[0].manifest.digest=digest(Buffer.from('wrong'));f.files.set('evidence.json',encode(f.evidence));rebind(f.files);} ],
  ['invented capture gap', f => {f.evidence[0]={itemId:f.evidence[0].itemId,summary:f.evidence[0].summary,status:'captured-missing'};f.files.set('evidence.json',encode(f.evidence));rebind(f.files);} ],
  ['read failure cannot conceal invalid response', f => {f.evidence[0]={itemId:f.evidence[0].itemId,summary:f.evidence[0].summary,status:'read-failed',failure:{kind:'client',code:'invalid-response'}};f.files.set('evidence.json',encode(f.evidence));rebind(f.files);} ],
  ['readable view cannot override facts', f => {f.files.set('REVIEW.md',Buffer.from('# fabricated review'));rebind(f.files);} ],
  ['JSON nesting limit', f => {f.files.set('slots.json',Buffer.from('['.repeat(65)+'0'+']'.repeat(65)));rebind(f.files);} ],
  ['invalid UTF8', f => {f.files.set('slots.json',Buffer.from([0xff]));rebind(f.files);} ],
]) test(`rejects ${label}`, async t => { const {root,result}=await inspected(t,modify);const before=await readFile(join(root,'manifest.json'));assert.equal(result.report.status,expected,JSON.stringify(result));assert.notEqual(result.report.integrity,'verified');assert.deepEqual(await readFile(join(root,'manifest.json')),before); });

test('symlink root, file, bytes directory and nonregular directory are rejected', async t => {
  const { root }=await inspected(t); const parent=await directory(t);
  await symlink(root,join(parent,'linked')); assert.equal((await inspectPacketBundle({bundleDirectory:join(parent,'linked')})).exitCode,1);
  await unlink(join(root,'REVIEW.md')); await symlink('/etc/hosts',join(root,'REVIEW.md')); assert.equal((await inspectPacketBundle({bundleDirectory:root})).report.status,'corrupt');
  await unlink(join(root,'REVIEW.md')); await mkdir(join(root,'REVIEW.md')); assert.equal((await inspectPacketBundle({bundleDirectory:root})).report.status,'corrupt');
  await rm(join(root,'REVIEW.md'),{recursive:true}); await writeFile(join(root,'REVIEW.md'),'x'); await rm(join(root,'bytes'),{recursive:true}); await symlink(parent,join(root,'bytes')); assert.equal((await inspectPacketBundle({bundleDirectory:root})).report.status,'corrupt');
});
test('strict request values and cancellation never produce content', async t => {
  const {root}=await inspected(t);
  for(const maxBytes of [0,-1,NaN,67108865]) assert.equal((await inspectPacketBundle({bundleDirectory:root,maxBytes})).report.status,'invalid');
  assert.equal((await inspectPacketBundle({bundleDirectory:root,maxBytes:1})).exitCode,1);
  assert.equal((await inspectPacketBundle({bundleDirectory:'relative'})).report.status,'invalid');
  const c=new AbortController();c.abort(); assert.equal((await inspectPacketBundle({bundleDirectory:root},{signal:c.signal})).exitCode,130);
});
test('file stat limits reject oversized JSON and attachments before reading them',async t=>{
 const {root}=await inspected(t);const {open}=await import('node:fs/promises');
 const json=await open(join(root,'slots.json'),'w');await json.truncate(8*1024*1024+1);await json.close();
 assert.equal((await inspectPacketBundle({bundleDirectory:root})).report.status,'corrupt');
 const f=await fixtureFiles();await writeFixture(root,f.files);const blob=await open(join(root,'bytes/000000-000000.bin'),'w');await blob.truncate(16*1024*1024+1);await blob.close();assert.equal((await inspectPacketBundle({bundleDirectory:root})).report.status,'corrupt');
});
test('FIFO and unlisted directories are rejected without blocking',async t=>{
 const {root}=await inspected(t);const {execFileSync}=await import('node:child_process');await unlink(join(root,'REVIEW.md'));execFileSync('mkfifo',[join(root,'REVIEW.md')]);
 assert.equal((await inspectPacketBundle({bundleDirectory:root})).report.status,'corrupt');await unlink(join(root,'REVIEW.md'));await mkdir(join(root,'unknown-directory'));assert.equal((await inspectPacketBundle({bundleDirectory:root})).report.status,'corrupt');
});
test('unknown publication version rejects before consuming payload bytes',async t=>{
 const {root}=await inspected(t);await writeFile(join(root,'publication.json'),encode({schemaVersion:'icomment.packet-export/2',manifestDigest:'ignored',scopeCompleteness:'complete'}));
 const r=await inspectPacketBundle({bundleDirectory:root});assert.equal(r.report.status,'unsupported');assert.ok(r.report.bytesRead<1024);
});
