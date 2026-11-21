import assert from 'node:assert/strict';
import test, {mock} from 'node:test';
import * as fs from 'node:fs/promises';
import * as yaml from 'yaml';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

let selected, opens = 0, reads = 0, parses = 0, afterRead, refused, enumerated = [];
mock.module('node:fs/promises', {exports: {...fs,
  opendir: async (path, options) => {enumerated.push(path); return fs.opendir(path, options);},
  open: async (...args) => {
    if (args[0] === refused) throw Object.assign(new Error('Permission denied by filesystem.'), {code: 'EACCES'});
    const handle = await fs.open(...args);
    if (args[0] !== selected) return handle;
    opens++;
    return new Proxy(handle, {get(target, key) {
      if (key === 'read') return async (...input) => {
        reads++;
        const result = await target.read(...input);
        if (afterRead) {const change = afterRead; afterRead = undefined; await change();}
        return result;
      };
      const value = Reflect.get(target, key, target);
      return typeof value === 'function' ? value.bind(target) : value;
    }});
  },
}});
mock.module('yaml', {exports: {...yaml, parseDocument: (...args) => {parses++; return yaml.parseDocument(...args);}}});
const {openFileFeedbackReader, resolveFileFeedbackWorkspace} = await import('@dancingai/feedback/storage/files');
const options = {maxFileBytes: 1024, maxTotalBytes: 4096, maxRecords: 50, maxDirectoryEntries: 100, admit: async () => ({ok: true, value: null})};
async function fixture(t, source = 'schema: feedback-collection\ncomments:\n  c100: {content: A}\n  c101: {content: B}\n') {
  const root = await fs.mkdtemp(join(tmpdir(), 'feedback-reader-observation-'));
  t.after(() => fs.rm(root, {recursive: true, force: true}));
  const workspace = await resolveFileFeedbackWorkspace({cwd: root, configFile: false});
  selected = join(workspace.root, 'comments.yaml'); opens = 0; reads = 0; parses = 0; enumerated = []; afterRead = undefined; refused = undefined;
  await fs.writeFile(selected, source);
  function reader(extra = {}) {const owner = openFileFeedbackReader(workspace, {...options, ...extra}); t.after(() => owner.close()); return owner;}
  return {root: workspace.root, workspace, reader};
}
function value(result) {assert.equal(result.ok, true, JSON.stringify(result)); return result.value;}

test('S1: concurrent logical/direct byte consumers open and parse the carrier once without directory access', async t => {
  const {reader} = await fixture(t), current = reader();
  const results = await Promise.all([current.observe('comments.yaml#comments/c100'), current.observe('comments.yaml#comments/c101'), current.readText('comments.yaml'), current.readBytes('comments.yaml')]);
  results.forEach(value);
  assert.equal(opens, 1); assert.equal(parses, 1); assert.equal(reads, 2);
  assert.deepEqual(enumerated, []);
});

test('S1: collection hydration copies selected bodies only and checks current policy for every cached access', async t => {
  const count = 200, source = 'schema: feedback-collection\ncomments:\n' + Array.from({length: count}, (_, i) => `  c${100 + i}: {content: 'Selected member ${i}'}\n`).join('');
  const {reader} = await fixture(t, source);
  let admissions = 0, denied = false, copiedBytes = 0;
  const current = reader({maxFileBytes: source.length, maxTotalBytes: source.length, maxRecords: count, admit: async path => {
    admissions++; assert.equal(path, 'comments.yaml');
    return denied ? {ok: false, error: {code: 'out_of_scope', message: 'Current policy revoked access.', address: path}} : {ok: true, value: null};
  }});
  const clone = globalThis.structuredClone;
  const cloneMock = t.mock.method(globalThis, 'structuredClone', (input, ...args) => {
    copiedBytes += Buffer.byteLength(JSON.stringify(input));
    return clone(input, ...args);
  });
  const results = await Promise.all(Array.from({length: count}, (_, i) => current.observeRecord(`comments.yaml#comments/c${100 + i}`)));
  results.forEach((result, i) => {
    const observed = value(result);
    assert.deepEqual(Object.keys(observed).sort(), ['carrier', 'diagnostics', 'document', 'fingerprint']);
    assert.equal(observed.document.content, `Selected member ${i}`);
  });
  assert.equal(admissions, count); assert.equal(opens, 1); assert.equal(parses, 1);
  assert.deepEqual(enumerated, []);
  assert(copiedBytes < 1000 * count, `Selected hydration copied ${copiedBytes} bytes for ${count} small records.`);
  results[0].value.document.content = 'Caller mutation';
  copiedBytes = 0;
  assert.equal(value(await current.read('comments.yaml#comments/c100')).content, 'Selected member 0');
  assert(copiedBytes < 1000, 'The Core read port must also avoid copying sibling records.');
  denied = true;
  assert.equal((await current.observeRecord('comments.yaml#comments/c100')).error.code, 'out_of_scope');
  assert.equal(admissions, count + 2);
  cloneMock.mock.restore();
});

test('S6: replacement during actual file read refuses old-handle/new-path mixing and closes the operation', async t => {
  const {root, reader} = await fixture(t);
  afterRead = async () => {await fs.rename(selected, join(root, 'previous.yaml')); await fs.writeFile(selected, 'schema: feedback-review\nmembers: []\n');};
  const current = reader(), result = await current.observe('comments.yaml');
  assert.equal(result.ok, false); assert(result.error.diagnostics.some(item => item.code === 'changed_resource'));
  assert.equal(parses, 0);
  await current.close();
  assert.equal(value(await reader().read('comments.yaml')).metadata.schema, 'feedback-review');
});

test('S7: oversized carrier is never read or parsed, and filesystem permission failure remains explicit', async t => {
  const {reader} = await fixture(t);
  const oversized = await reader({maxFileBytes: 1}).observe('comments.yaml');
  assert.equal(oversized.ok, false); assert.equal(reads, 0); assert.equal(parses, 0);
  refused = selected;
  const denied = await reader().observe('comments.yaml');
  assert.equal(denied.error.code, 'io_error'); assert.equal(denied.error.diagnostics[0].code, 'EACCES');
  assert.equal(reads, 0); assert.equal(parses, 0);
});

test('fresh reader decode reuse: independent operations still read bytes, isolate results and close independently', async t => {
  const source = 'schema: feedback-collection\ncomments:\n  c100:\n    content: A\n    feedbackService: {serverId: server, spaceId: alpha}\n    replies:\n      bad: {content: 42}\n  c101: {content: B}\n';
  const {reader} = await fixture(t, source), anchor = reader();
  const original = value(await anchor.observeRecord('comments.yaml#comments/c100'));
  // Keep one original operation alive to make decode-count assertions independent of GC scheduling.
  // Every other reader below still has its own real stable read, budgets, results and close.
  let admissions = 0;
  for (let index = 0; index < 6; index++) {
    const current = reader({admit: async () => {admissions++; return {ok: true, value: null};}});
    const observed = value(await current.observeRecord('comments.yaml#comments/c100'));
    assert.deepEqual(observed, original);
    observed.document.metadata.feedbackService.spaceId = 'caller mutation';
    observed.diagnostics[0].message = 'caller mutation';
    await current.close();
    assert.equal((await current.read('comments.yaml#comments/c100')).ok, false);
    assert.deepEqual(value(await anchor.observeRecord('comments.yaml#comments/c100')), original);
  }
  assert.equal(admissions, 6); assert.equal(opens, 7); assert.equal(reads, 14); assert.equal(parses, 1);
  assert.deepEqual(enumerated, []);
  let entered, release;
  const admitted = new Promise(resolve => {entered = resolve;}), gate = new Promise(resolve => {release = resolve;});
  const blocked = reader({admit: async () => {entered(); await gate; return {ok: true, value: null};}});
  const pending = blocked.observeRecord('comments.yaml#comments/c100'); await admitted;
  let drained = false;
  const closing = blocked.close().then(() => {drained = true;});
  await Promise.resolve(); assert.equal(drained, false);
  release(); assert.deepEqual(value(await pending), original); await closing;
  assert.equal(drained, true); assert.equal((await blocked.read('comments.yaml#comments/c100')).ok, false);
  assert.deepEqual(value(await anchor.observeRecord('comments.yaml#comments/c100')), original);
});

test('fresh reader decode reuse: same-length external marker edits are current only in the new operation', async t => {
  const source = 'schema: feedback-collection\ncomments:\n  c100: {content: A, feedbackService: {serverId: server, spaceId: alpha}}\n';
  const {reader} = await fixture(t, source), anchor = reader();
  const before = value(await anchor.observeRecord('comments.yaml#comments/c100'));
  const changed = source.replace('alpha', 'omega'); assert.equal(Buffer.byteLength(changed), Buffer.byteLength(source));
  await fs.writeFile(selected, changed);
  const after = value(await reader().observeRecord('comments.yaml#comments/c100'));
  assert.equal(after.document.metadata.feedbackService.spaceId, 'omega'); assert.notEqual(after.fingerprint, before.fingerprint);
  assert.equal(value(await anchor.observeRecord('comments.yaml#comments/c100')).document.metadata.feedbackService.spaceId, 'alpha');
  assert.equal(opens, 2); assert.equal(parses, 2);
  await fs.writeFile(selected, 'schema: [broken');
  assert.equal((await reader().observeRecord('comments.yaml#comments/c100')).ok, false);
  await fs.rm(selected);
  assert.equal((await reader().observeRecord('comments.yaml#comments/c100')).error.code, 'not_found');
});

test('fresh reader decode reuse: current admission and byte/slot allowances cannot borrow a warmer reader budget', async t => {
  const source = 'schema: feedback-collection\ncomments:\n  c100: {content: A}\n  bad/key: {content: Invalid address}\n  c101: {content: 42}\n  c102: {content: B}\n';
  const {root, reader} = await fixture(t, source), anchor = reader();
  value(await anchor.observeRecord('comments.yaml#comments/c100'));
  const warmParses = parses, warmOpens = opens;
  const refusal = {code: 'out_of_scope', message: 'Current operation refused.', address: 'comments.yaml'};
  const denied = await reader({admit: async () => ({ok: false, error: refusal})}).observeRecord('comments.yaml#comments/c100');
  assert.deepEqual(denied.error, refusal); assert.equal(opens, warmOpens);
  const size = Buffer.byteLength(source);
  for (const budget of [{maxFileBytes: size - 1}, {maxTotalBytes: size - 1}, {maxRecords: 3}]) {
    const failed = await reader(budget).observeRecord('comments.yaml#comments/c100');
    assert.equal(failed.ok, false);
    assert(failed.error.diagnostics.some(item => ['resource_too_large', 'input_budget_exceeded', 'record_budget_exceeded'].includes(item.code)));
  }
  assert.equal(parses, warmParses);
  // Two valid documents plus the malformed-address and malformed-body slots all consume allowance.
  const current = reader({maxRecords: 4});
  assert.equal(value(await current.observe('comments.yaml#comments/c100')).records.length, 2);
  await fs.writeFile(join(root, 'other.yaml'), 'schema: feedback-review\nmembers: []\n');
  const exhausted = await current.read('other.yaml');
  assert.equal(exhausted.ok, false); assert(exhausted.error.diagnostics.some(item => item.code === 'record_budget_exceeded'));
});

test('fresh reader decode reuse: a warmed interpretation never bypasses replacement, symlink or filesystem refusal', async t => {
  const {root, reader} = await fixture(t), anchor = reader();
  value(await anchor.observeRecord('comments.yaml#comments/c100'));
  const warmParses = parses;
  afterRead = async () => {
    await fs.rename(selected, join(root, 'previous.yaml'));
    await fs.writeFile(selected, 'schema: feedback-review\nmembers: []\n');
  };
  const replaced = await reader().observeRecord('comments.yaml#comments/c100');
  assert.equal(replaced.ok, false); assert(replaced.error.diagnostics.some(item => item.code === 'changed_resource'));
  assert.equal(parses, warmParses);
  await fs.rm(selected); await fs.symlink(join(root, 'previous.yaml'), selected);
  assert.equal((await reader().observeRecord('comments.yaml#comments/c100')).error.code, 'out_of_scope');
  assert.equal(parses, warmParses);
  await fs.rm(selected); await fs.rename(join(root, 'previous.yaml'), selected);
  refused = selected;
  const denied = await reader().observeRecord('comments.yaml#comments/c100');
  assert.equal(denied.error.code, 'io_error'); assert.equal(denied.error.diagnostics[0].code, 'EACCES');
  assert.equal(parses, warmParses);
});

test('fresh reader decode reuse: workspace owners and logical carrier namespaces remain independent', async t => {
  const source = 'schema: feedback-collection\ncomments:\n  c100: {content: A}\n';
  const {root, workspace, reader} = await fixture(t, source), anchor = reader();
  value(await anchor.observeRecord('comments.yaml#comments/c100'));
  const otherOwner = openFileFeedbackReader({...workspace}, options); t.after(() => otherOwner.close());
  assert.equal(value(await otherOwner.observeRecord('comments.yaml#comments/c100')).document.address, 'comments.yaml#comments/c100');
  assert.equal(parses, 2);
  await fs.writeFile(join(root, 'other.yaml'), source);
  const otherCarrier = value(await reader().observeRecord('other.yaml#comments/c100'));
  assert.equal(otherCarrier.document.address, 'other.yaml#comments/c100'); assert.equal(otherCarrier.carrier, 'other.yaml');
  assert.equal(parses, 3);
  await otherOwner.close();
  assert.equal(value(await anchor.observeRecord('comments.yaml#comments/c100')).document.content, 'A');
});
