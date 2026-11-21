/** Query-owned checks run against the private facade and xschema's registered SQL. */
import assert from 'node:assert/strict';
import test from 'node:test';
import {DatabaseSync} from 'node:sqlite';
import {mkdtemp, mkdir, writeFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join, dirname} from 'node:path';
import {openQueryContext} from '@icomment/xschema/contexts';
import {pathToFileURL} from 'node:url';
import {fileFeedbackDirectory} from '@dancingai/feedback/storage/files';
const dist = process.env.HARNESS_FEEDBACK_DIST ? pathToFileURL(process.env.HARNESS_FEEDBACK_DIST + '/') : new URL('../dist/', import.meta.url);
const {currentFileDefinitions, currentFileQueries} = await import(new URL('bindings/files/query/facade.js', dist));
const {readRow} = await import(new URL('bindings/files/query/read.js', dist));
const selection = {include: ['.'], exclude: []};
const policy = {ignore: 'none', denied: [], symlinks: 'observe-only'};
const coverage = () => ({selection, complete: true, truncated: false, omissions: [], observation: 'per-file', formats: [], ignore: {policy: 'none', sources: []}, freshness: 'metadata-validated', change_detection: 'filesystem'});
const queryResult = (items = []) => ({items, coverage: coverage(), diagnostics: []});
const body = (path, fingerprint = 'indexed') => ({state: 'valid', fingerprint, record: {address: path, metadata: {schema: 'feedback-annotation', status: 'open', target: {kind: 'file', ref: 'source.txt'}}, content: 'Direct source body'}});
const row = (path, metadata = body(path).record.metadata) => ({path, carrier: path.split('#')[0], kind: 'file', model: 'supported', fingerprint: 'indexed', metadata: JSON.stringify(metadata)});
const directPort = changes => ({read: async address => ({...queryResult([body(address)]), relations: {validity: 'valid'}}),
  reviewMembers: async () => ({...queryResult(), relations: {validity: 'valid'}}),
  hydrate: async (address, fingerprint) => ({...queryResult([body(address, fingerprint)]), relations: {validity: 'unchecked'}}), ...changes});
const input = {workspace: '/unused-private-query-fixture', selection};
const value = result => {assert.ok(!result.error, JSON.stringify(result)); return result;};
const definitions = currentFileDefinitions();
const recordsView = definitions.views.find(view => view.name === 'current-records');
const viewSql = name => definitions.views.find(view => view.name === name).query.sql;
const summary = path => ({path, carrier: path.split('#')[0], kind: 'file', model: 'supported', fingerprint: 'indexed', schema: 'feedback-annotation', status: 'open', target_kind: 'file', target_ref: 'source.txt'});
function sqlFixture(t, paths) {
  const db = new DatabaseSync(':memory:'); t.after(() => db.close());
  db.exec('CREATE TABLE "current-data"(path TEXT, carrier TEXT, metadata TEXT, fingerprint TEXT, model TEXT, kind TEXT)');
  const insert = db.prepare('INSERT INTO "current-data" VALUES (?, ?, ?, ?, ?, ?)');
  for (const entry of paths) {
    const record = typeof entry === 'string' ? row(entry) : row(entry.path, {schema: entry.schema});
    insert.run(record.path, record.carrier, record.metadata, record.fingerprint, record.model, record.kind);
  }
  db.exec('CREATE VIEW "current-summary-data" AS ' + viewSql('current-summary-data'));
  const query = db.prepare(recordsView.query.sql + '\nLIMIT :limit');
  return (parameters = {}) => query.all({address: '', schema: '', directory: '', recursive: 0, locations: '[]', limit: 1000, ...parameters});
}

test('storage-owner SQL matches canonical placement including prefixes, resource descriptors and embedded records', t => {
  const locations = [{directory: '.icomments', filename_prefix: ''}, {directory: '.', filename_prefix: '.note-'},
    {directory: 'notes', filename_prefix: 'n-'}, {directory: '.meta/notes', filename_prefix: 'x-'},
    {directory: 'wide_100%', filename_prefix: 'p_'}];
  const paths = ['root.yaml', '.note-root.md', '.icomments/comments.yaml#comments/c100', '.icomments/resources/image.yaml',
    'docs/plain.yaml', 'docs/.icomments/comments.yaml#comments/c100', 'docs/.icomments/comments.yaml#comments/c100/replies/r1',
    'docs/.icomments/resources/blob.yaml', 'docs/.note-inline.md', 'docs/resources/.note-image.yaml', 'docs/resources/arbitrary.yaml',
    'docs/notes/n-comment.md', 'docs/notes/arbitrary.yaml', 'docs/notes/resources/blob.yaml',
    'docs/.meta/notes/x-comment.yaml', 'docs/.meta/notes/n-other.yaml', 'docs/.meta/notes/resources/blob.yaml',
    'docs/sub/.icomments/child.yaml', 'docs-old/.icomments/other.yaml', 'docs/.icomments-extra/sibling.yaml',
    'wide_100%/p_note.yaml', 'wide_100%/resources/arbitrary.yaml', 'wideX100Z/p_note.yaml'];
  const query = sqlFixture(t, paths);
  const owner = path => fileFeedbackDirectory({locations}, path);
  const directories = new Set(['.', 'docs', 'docs/sub', 'notes', 'docs-old', ...paths.map(owner)]);
  for (const directory of directories) for (const recursive of [0, 1]) {
    const expected = paths.filter(path => owner(path) === directory || recursive && (directory === '.' || owner(path).startsWith(directory + '/'))).sort();
    const actual = query({directory, recursive, locations: JSON.stringify(locations)}).map(record => record.path);
    assert.deepEqual(actual, expected, JSON.stringify({directory, recursive}));
  }
  assert.deepEqual(query().map(record => record.path), [...paths].sort());
});

test('SQL applies owner and schema selection before the result limit and preserves exact address reads', t => {
  const query = sqlFixture(t, ['aaa/outside.yaml', {path: 'docs/.icomments/a-review.yaml', schema: 'feedback-review'},
    'docs/.icomments/z-one.yaml', 'docs/.icomments/z-two.yaml', 'docs/deep/.icomments/child.yaml']);
  const locations = JSON.stringify([{directory: '.icomments', filename_prefix: ''}]);
  const parameters = {directory: 'docs', schema: 'feedback-annotation', limit: 1, locations};
  assert.deepEqual(query(parameters).map(record => record.path), ['docs/.icomments/z-one.yaml']);
  assert.deepEqual(query({...parameters, recursive: 1, limit: 10}).map(record => record.path), ['docs/.icomments/z-one.yaml', 'docs/.icomments/z-two.yaml', 'docs/deep/.icomments/child.yaml']);
  assert.equal(query({address: 'docs/.icomments/a-review.yaml', limit: 1})[0].path, 'docs/.icomments/a-review.yaml');
});

test('exact reads and review members delegate without touching the maintained observer', async () => {
  const directCalls = [];
  const direct = directPort({read: async (...args) => {directCalls.push(['read', ...args]); return {error: {code: 'missing_file', message: 'Missing exact carrier'}};},
    reviewMembers: async (...args) => {directCalls.push(['members', ...args]); return {error: {code: 'denied', message: 'Denied exact carrier'}};}});
  const queries = currentFileQueries(input, () => {throw new Error('Exact read must not query');}, direct);
  assert.equal((await queries.read('known.yaml', {limit: 5})).error.code, 'missing_file');
  assert.equal((await queries.reviewMembers('review.yaml')).error.code, 'denied');
  assert.deepEqual(directCalls, [['read', 'known.yaml', {limit: 5}], ['members', 'review.yaml', undefined]]);
});

test('summaries pass selection to the maintained view and preserve input evidence without body reads', async () => {
  const calls = [], hydrated = [];
  const observation = {receipt: {contextId: 'retained', generation: 3}, stale: true, evidence: {requirements: 'incomplete'}};
  const observed = {...queryResult([{values: summary('docs/.icomments/hit.yaml')}]), observation,
    provenance: {kind: 'query-input-reference', reference: {kind: 'context-inputs'}},
    inputQuality: {diagnostics: 4, omissions: 2, omittedDiagnostics: 3, omittedOmissions: 1}};
  observed.coverage.complete = false; observed.coverage.truncated = true;
  observed.coverage.omissions.push({reason: 'stale_source', subject: {path: 'elsewhere.yaml'}});
  observed.diagnostics.push({code: 'source_issue', message: 'Preserve the original source diagnostic', subject: {path: 'elsewhere.yaml'}});
  const selection = {directory: 'docs', recursive: true, locations: [{directory: '.icomments', filename_prefix: ''}]};
  const queries = currentFileQueries({...input, storageSelection: selection}, async (...args) => {calls.push(args); return observed;},
    directPort({hydrate: async (address, fingerprint) => {hydrated.push([address, fingerprint]); return {...queryResult([body(address, fingerprint)]), relations: {validity: 'unchecked'}};}}));
  const result = value(await queries.summaries({kind: 'records', schema: 'feedback-annotation'}, {limit: 1}));
  assert.equal(calls.length, 1); assert.equal(calls[0][0], 'current-records');
  assert.deepEqual(calls[0][1], {address: '', schema: 'feedback-annotation', limit: 1, directory: 'docs', recursive: 1, locations: JSON.stringify(selection.locations)});
  assert.deepEqual(hydrated, []); assert.equal(result.items[0].kind, 'summary');
  assert.deepEqual(result.observations, [observation]); assert.deepEqual(result.provenance, observed.provenance);
  assert.deepEqual(result.inputQuality, observed.inputQuality); assert.equal(result.coverage.complete, false); assert.equal(result.coverage.truncated, true);
  assert.deepEqual(result.coverage.omissions, observed.coverage.omissions); assert.deepEqual(result.diagnostics, observed.diagnostics);
  assert.equal(result.relations.validity, 'unchecked');
});

test('maintained observer failures return unchanged without fallback or body work', async () => {
  const failure = {error: {code: 'input_limit', message: 'Maintained discovery budget reached'}};
  const queries = currentFileQueries(input, async () => failure, directPort({hydrate: async () => {throw new Error('No hit to hydrate');}}));
  assert.deepEqual(await queries.summaries({kind: 'records'}), failure);
  assert.deepEqual(await queries.forFile('source.txt'), failure);
});

test('YAML hits hydrate by fingerprint and never use a projected body after source refusal', async () => {
  const calls = [], projected = row('comments.yaml#comments/c100');
  projected.metadata = JSON.stringify({...body('x').record.metadata, content: 'Old projected YAML body'});
  const queries = currentFileQueries(input, async () => queryResult([{values: projected}]), directPort({hydrate: async (...args) => {
    calls.push(args); return {...queryResult([{state: 'unavailable', address: args[0], reason: 'stale_observation'}]),
      diagnostics: [{code: 'stale_observation', message: 'Carrier changed'}], relations: {validity: 'unchecked'}};
  }}));
  const result = value(await queries.forFile('source.txt'));
  assert.deepEqual(calls, [['comments.yaml#comments/c100', 'indexed']]);
  assert.equal(result.items[0].read.state, 'unavailable'); assert.equal(result.coverage.complete, false);
  assert.equal(result.coverage.omissions[0].reason, 'stale_observation');
  assert.equal(JSON.stringify(result).includes('Old projected YAML body'), false);
  assert.ok(JSON.parse(projected.metadata).content);
});

test('missing indexed fingerprints refuse hydration and invalid indexed models stay invalid', async () => {
  const unversioned = {...row('comment.md'), fingerprint: null};
  assert.equal((await readRow(unversioned, {hydrate: async () => {throw new Error('No version to bind');}})).read.reason, 'unversioned_source');
  const invalid = await readRow({...row('comment.md'), model: 'invalid'}, directPort());
  assert.equal(invalid.read.state, 'invalid'); assert.equal(invalid.read.document.content, 'Direct source body');
});

test('annotation mapping retains relation validity independently from readable bodies', async () => {
  const projected = {...row('comment.yaml'), target_kind: 'directory', target_model: null, target_metadata: null,
    edge: JSON.stringify({relation: 'feedback-annotation.target', from: {path: 'comment.yaml'}, to: {path: 'source.txt'},
      resolution: 'resolved', evidence: {source: 'comment.yaml', raw: 'source.txt'}})};
  const queries = currentFileQueries(input, async () => queryResult([{values: projected}]), directPort());
  const result = value(await queries.forFile('source.txt'));
  assert.equal(result.items[0].read.state, 'valid'); assert.equal(result.items[0].target.resolution, 'invalid');
  assert.equal(result.relations.validity, 'invalid'); assert.ok(result.diagnostics.some(diagnostic => diagnostic.code === 'wrong_target_kind'));
});

test('reply results from a different owner version stay omitted with original stale evidence', async () => {
  const queries = currentFileQueries(input, async name => queryResult([{values: name === 'current-records' ? row('owner.yaml') :
    {...row('reply.yaml', {schema: 'feedback-response', reply_to: 'owner.yaml'}), owner_fingerprint: 'changed'}}]), directPort());
  const result = value(await queries.responses('owner.yaml'));
  assert.deepEqual(result.items, []); assert.equal(result.coverage.complete, false); assert.equal(result.relations.validity, 'incomplete');
  assert.ok(result.diagnostics.some(diagnostic => diagnostic.code === 'stale_observation'));
});

test('discussion keeps direct body available when reverse query refuses', async () => {
  const queries = currentFileQueries(input, async () => ({error: {code: 'input_limit', message: 'Cannot discover external replies'}}), directPort());
  const result = await queries.discussion('owner.yaml');
  assert.equal(value(result.record).items[0].record.content, 'Direct source body'); assert.equal(result.responses.error.code, 'input_limit');
});


test('required-facts Context executes the registered directory query before limiting and reuses its accepted generation', async t => {
  const root = await mkdtemp(join(tmpdir(), 'current-query-owner-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  for (const path of ['aaa/outside.yaml', 'docs/.icomments/one.yaml', 'docs/sub/.icomments/two.yaml', 'docs-old/.icomments/other.yaml']) {
    await mkdir(dirname(join(root, path)), {recursive: true});
    await writeFile(join(root, path), JSON.stringify({...body(path).record.metadata, content: 'Source ' + path}));
  }
  const context = value(await openQueryContext(root, {boundary: selection, policy, definitions: currentFileDefinitions(), observation: 'required-facts', evidence: 'reference', accounting: 'partition-payload-v1', population: 'query'}));
  t.after(() => context.close());
  const parameters = {address: '', schema: 'feedback-annotation', directory: 'docs', recursive: 1,
    locations: JSON.stringify([{directory: '.icomments', filename_prefix: ''}]), limit: 1};
  const first = value(await context.queryView('current-records', {selection, parameters, consistency: {kind: 'indexed', onMissing: 'prepare', maintenance: 'none'}}));
  assert.equal(first.kind, 'result');
  assert.deepEqual(first.result.items.map(item => item.values.path), ['docs/.icomments/one.yaml']);
  assert.equal(first.result.coverage.truncated, true);
  assert.match(first.result.items[0].values.fingerprint, /^sha256:[a-f0-9]{64}$/);
  const second = value(await context.queryView('current-records', {selection, parameters, consistency: {kind: 'indexed', onMissing: 'prepare', maintenance: 'none'}}));
  assert.equal(second.kind, 'result'); assert.equal(second.receipt.generation, first.receipt.generation);
  assert.deepEqual(second.result.items, first.result.items);
});


test('missing or invalid reply owners fail directly before any reverse-index observation', async () => {
  for (const read of [{state: 'unavailable', address: 'owner.yaml', reason: 'missing_file'},
    {state: 'invalid', document: {address: 'owner.yaml', metadata: {}, content: 'Invalid owner'}}]) {
    const queries = currentFileQueries(input, () => {throw new Error('Owner refusal must not open the index');},
      directPort({read: async () => ({...queryResult([read]), relations: {validity: 'unchecked'}})}));
    const result = await queries.responses('owner.yaml');
    assert.equal(result.error.code, read.reason ?? 'invalid_document');
  }
});

for (const method of ['forFile', 'forProject', 'fileContext', 'responses']) {
  test(`${method} bounds combined Markdown bodies and stops hydration after the first overflowing entry`, async () => {
    const maximum = 4000, hydrated = [];
    const observation = {receipt: {contextId: 'retained', generation: 7}, stale: true, evidence: {requirements: 'complete'}};
    const projected = ['one.md', 'two.md', 'three.md'].map(path => ({values: {...row(path),
      target_kind: 'file', target_model: 'supported', target_metadata: JSON.stringify(body('owner.yaml').record.metadata), owner_fingerprint: 'indexed',
      edge: JSON.stringify({relation: method === 'responses' ? 'feedback-response.reply-to' : 'feedback-annotation.target',
        from: {path}, to: {path: 'source.txt'}, resolution: 'resolved', evidence: {source: path, raw: 'source.txt'}})}}));
    const observed = {...queryResult(projected), observation, provenance: {kind: 'query-input-reference', reference: {kind: 'context-inputs', generation: 7}}};
    const queries = currentFileQueries({...input, budgets: {max_result_bytes: maximum}}, async () => observed,
      directPort({hydrate: async (address, fingerprint) => {
        hydrated.push(address);
        const read = body(address, fingerprint); read.record.content = '文'.repeat(600);
        const result = {...queryResult([read]), relations: {validity: 'unchecked'}};
        assert.ok(Buffer.byteLength(JSON.stringify(result)) < maximum, 'Every individual Markdown read fits');
        return result;
      }}));
    const result = value(await queries[method](...(['forFile', 'fileContext'].includes(method) ? ['source.txt'] : method === 'responses' ? ['owner.yaml'] : [])));
    assert.equal(result.items.length, 1); assert.deepEqual(hydrated, ['one.md', 'two.md']);
    assert.ok(Buffer.byteLength(JSON.stringify(result)) <= maximum);
    assert.equal(result.coverage.complete, false); assert.equal(result.coverage.truncated, true);
    assert.ok(result.diagnostics.some(entry => entry.code === 'result_limit'));
    assert.ok(result.coverage.omissions.some(entry => entry.reason === 'result_limit'));
    assert.deepEqual(result.observations, [observation]); assert.deepEqual(result.provenance, observed.provenance);
    assert.equal(result.relations.validity, 'incomplete');
  });
}

test('aggregate budget counts growing direct diagnostics and refuses excessive indexed evidence before hydration', async () => {
  const hydrated = [], maximum = 3000;
  const queries = currentFileQueries({...input, budgets: {max_result_bytes: maximum}}, async () => queryResult(['one.md', 'two.md', 'three.md'].map(path => ({values: row(path)}))),
    directPort({hydrate: async address => {hydrated.push(address); return {...queryResult([body(address)]), relations: {validity: 'unchecked'},
      diagnostics: [{code: 'source_detail', message: 'x'.repeat(1400), subject: {path: address}}]};}}));
  const result = value(await queries.forFile('source.txt'));
  assert.equal(result.items.length, 1); assert.deepEqual(hydrated, ['one.md', 'two.md']);
  assert.ok(Buffer.byteLength(JSON.stringify(result)) <= maximum); assert.equal(result.coverage.truncated, true);
  assert.equal(result.diagnostics.filter(entry => entry.code === 'source_detail').length, 1);
  const large = currentFileQueries({...input, budgets: {max_result_bytes: 1000}}, async () => ({...queryResult([{values: row('one.md')}]),
    diagnostics: [{code: 'indexed_detail', message: 'x'.repeat(2000)}]}), directPort({hydrate: async () => {throw new Error('Base evidence already exceeds the budget');}}));
  assert.equal((await large.summaries({kind: 'records'})).error.code, 'result_limit');
});

test('three real Markdown carriers fit individually while the explicit body query stays within one aggregate budget', async t => {
  const {resolveFileFeedbackWorkspace} = await import('@dancingai/feedback/storage/files');
  const {withDirectReader} = await import(new URL('bindings/files/direct.js', dist));
  const root = await mkdtemp(join(tmpdir(), 'current-query-hydrated-budget-'));
  t.after(() => rm(root, {recursive: true, force: true}));
  const maximum = 32 * 1024, hydrated = [], content = '意'.repeat(6000);
  await writeFile(join(root, 'source.txt'), 'Target source');
  for (const path of ['one.md', 'two.md', 'three.md']) {
    const source = '---\nschema: feedback-annotation\nstatus: open\ntarget: {kind: file, ref: source.txt}\n---\n' + content;
    assert.ok(Buffer.byteLength(source) < maximum);
    await writeFile(join(root, path), source);
  }
  const budgets = {max_result_bytes: maximum};
  const workspace = await resolveFileFeedbackWorkspace({cwd: root, workspaceRoot: root, configFile: false});
  const context = value(await openQueryContext(root, {boundary: selection, policy, definitions: currentFileDefinitions(), budgets, observation: 'required-facts', evidence: 'reference', accounting: 'partition-payload-v1', population: 'query'}));
  t.after(() => context.close());
  let indexed;
  const answer = await withDirectReader({workspace, readingScope: {...selection, ignore: policy.ignore}, queryInput: {budgets}}, direct => {
    const queries = currentFileQueries({workspace: root, selection, budgets}, async (name, parameters, selected) => {
      const response = value(await context.queryView(name, {selection: selected, parameters, consistency: {kind: 'indexed', onMissing: 'prepare', maintenance: 'none'}}));
      assert.equal(response.kind, 'result');
      const {kind, result, ...observation} = response;
      indexed = {...structuredClone(result), observation}; return indexed;
    }, {...direct, hydrate: async (...args) => {hydrated.push(args[0]); return direct.hydrate(...args);}});
    return queries.forFile('source.txt');
  });
  const result = value(answer);
  assert.equal(result.items.length, 1); assert.equal(result.items[0].read.record.content, content);
  assert.equal(hydrated.length, 2, 'The third Markdown body is not read');
  assert.ok(Buffer.byteLength(JSON.stringify(result)) <= maximum);
  assert.equal(result.coverage.complete, false); assert.equal(result.coverage.truncated, true);
  assert.ok(result.coverage.omissions.some(entry => entry.reason === 'result_limit'));
  assert.deepEqual(result.observations, [indexed.observation]); assert.deepEqual(result.provenance, indexed.provenance);
});

function summaryFixture(t, records, targets = []) {
  const db = new DatabaseSync(':memory:'); t.after(() => db.close());
  db.exec('CREATE TABLE "current-data"(path TEXT, carrier TEXT, metadata TEXT, fingerprint TEXT, model TEXT, kind TEXT); CREATE TABLE "current-edges"(from_path TEXT, to_path TEXT, relation TEXT, data TEXT); CREATE TABLE "current-endpoints"(path TEXT, kind TEXT, model TEXT, metadata TEXT)');
  for (const entry of records) {
    const metadata = entry.metadata ?? body(entry.path).record.metadata;
    db.prepare('INSERT INTO "current-data" VALUES(?,?,?,?,?,?)').run(entry.path, entry.path.split('#')[0], JSON.stringify(metadata), 'indexed', entry.model ?? 'supported', 'file');
    if (entry.to) db.prepare('INSERT INTO "current-edges" VALUES(?,?,?,?)').run(entry.path, entry.to, 'feedback-annotation.target', JSON.stringify({resolution: entry.resolution ?? 'resolved', evidence: {raw: metadata.target?.ref, large: 'x'.repeat(50000)}}));
  }
  for (const target of targets) db.prepare('INSERT INTO "current-endpoints" VALUES(?,?,?,?)').run(target.path, target.kind ?? 'file', target.model ?? 'unmodeled', target.metadata ? JSON.stringify(target.metadata) : null);
  db.exec('CREATE VIEW "current-summary-data" AS ' + viewSql('current-summary-data'));
  const calls = [];
  const queries = currentFileQueries(input, async (name, parameters) => {
    calls.push(name);
    return queryResult(db.prepare(viewSql(name) + '\nLIMIT :limit').all(parameters).map(values => ({values})));
  }, directPort(Object.fromEntries(['read', 'reviewMembers', 'hydrate'].map(name => [name, () => {throw new Error('Summary performed direct ' + name);}]))));
  return {db, queries, calls};
}

test('summary SQL bounds Unicode fields, large YAML content and targets before mapping without hydrating Markdown', async t => {
  const metadata = {...body('x').record.metadata, content: '😀'.repeat(100000), description: '😀'.repeat(513), status: 's'.repeat(257), author: 'a'.repeat(256), role: 'r'.repeat(257), created_at: 'd'.repeat(65),
    target: {kind: 'file', ref: '界'.repeat(6000)}, resources: ['one', 'two'], unknown: {large: 'x'.repeat(50000)}};
  const {db, queries} = summaryFixture(t, [{path: 'large.yaml', metadata}, {path: 'markdown.md'},
    {path: 'invalid.yaml', model: 'invalid', metadata: {schema: 'feedback-response', outputs: 'malformed'}}]);
  const projected = db.prepare(viewSql('current-records')).all({schema: '', address: '', directory: '', recursive: 0, locations: '[]'});
  assert.ok(Buffer.byteLength(JSON.stringify(projected)) < 5000);
  for (const row of projected) for (const field of ['metadata', 'data', 'content', 'edge', 'target_metadata', 'resources', 'comments', 'replies', 'unknown']) assert.equal(field in row, false, field);
  const result = value(await queries.summaries({kind: 'records'}));
  const large = result.items.find(item => item.address === 'large.yaml');
  assert.equal(large.kind, 'summary'); assert.deepEqual(large.preview, {text: '😀'.repeat(160), truncated: true});
  assert.equal(large.author, 'a'.repeat(256)); assert.equal(large.status, undefined); assert.equal(large.resourceCount, 2);
  assert.deepEqual(large.omittedFields, ['description', 'status', 'role', 'created_at', 'preview', 'target.ref']);
  assert.deepEqual(large.target, {kind: 'file', resolution: 'unchecked'});
  assert.equal(result.items.find(item => item.address === 'markdown.md').preview, undefined);
  const invalid = result.items.find(item => item.address === 'invalid.yaml');
  assert.equal(invalid.model, 'invalid'); assert.equal(invalid.resourceCount, undefined);
  assert.equal(result.coverage.complete, true); assert.equal(result.relations.validity, 'unchecked');
});

test('annotation summaries retain target resolution and applicability without transporting edge or endpoint metadata', async t => {
  const annotation = (path, kind, ref, extra = {}) => ({path, metadata: {...body(path).record.metadata, target: {kind, ref}}, to: ref, ...extra});
  const {db, queries} = summaryFixture(t, [annotation('good.yaml', 'file', 'source.txt'), annotation('wrong.yaml', 'directory', 'source.txt'),
    annotation('missing.yaml', 'file', 'future.txt', {resolution: 'missing'}), annotation('unscanned.yaml', 'file', 'denied.txt', {resolution: 'unscanned'}),
    annotation('scope.yaml', 'directory', '.'), annotation('resource.yaml', 'resource', 'asset.yaml'), {path: 'undeclared.yaml', metadata: {schema: 'feedback-annotation', status: 'open'}}],
  [{path: 'source.txt'}, {path: '.', kind: 'directory'}, {path: 'asset.yaml', model: 'invalid', metadata: {schema: 'feedback-resource', secret: 'x'.repeat(50000)}}]);
  const projected = db.prepare(viewSql('current-annotation-summaries')).all({mode: 'all', target: ''});
  assert.ok(Buffer.byteLength(JSON.stringify(projected)) < 10000);
  for (const row of projected) for (const key of ['metadata', 'edge', 'target_metadata', 'to_path']) assert.equal(key in row, false);
  const all = value(await queries.summaries({kind: 'annotations', match: 'all'}));
  const byAddress = Object.fromEntries(all.items.map(item => [item.address, item]));
  assert.deepEqual(byAddress['good.yaml'].target, {kind: 'file', ref: 'source.txt', address: 'source.txt', resolution: 'resolved'});
  assert.equal(byAddress['wrong.yaml'].target.resolution, 'invalid'); assert.equal(byAddress['wrong.yaml'].target.address, undefined);
  assert.equal(byAddress['missing.yaml'].target.resolution, 'missing'); assert.equal(byAddress['missing.yaml'].target.address, undefined);
  assert.equal(byAddress['unscanned.yaml'].target.resolution, 'unscanned'); assert.equal(byAddress['resource.yaml'].target.resolution, 'invalid');
  assert.equal(byAddress['undeclared.yaml'].target.resolution, 'invalid'); assert.equal(all.relations.validity, 'invalid');
  assert.ok(all.diagnostics.some(item => item.code === 'wrong_target_kind')); assert.ok(all.diagnostics.some(item => item.code === 'wrong_reference_schema'));
  const context = value(await queries.summaries({kind: 'annotations', match: 'context', file: 'source.txt'}));
  assert.deepEqual(context.items.map(item => [item.address, item.applicability]), [['good.yaml', 'direct'], ['scope.yaml', 'scope']]);
});

test('directory summaries select normalized target relations before limiting with segment and root semantics', async t => {
  const annotation = (path, directory, extra = {}) => ({path, metadata: {...body(path).record.metadata,
    target: {kind: 'directory', ref: './authored-relative-reference'}}, to: directory, ...extra});
  const {queries} = summaryFixture(t, [annotation('a-other.yaml', 'apps/foobar'), annotation('b-root.yaml', '.'),
    annotation('c-own.yaml', 'apps/foo'), annotation('d-child.yaml', 'apps/foo/child'), annotation('e-wildcard.yaml', 'apps/foo_100%'),
    annotation('f-missing.yaml', 'apps/foo/missing', {resolution: 'missing'}), annotation('g-unscanned.yaml', 'apps/foo/unscanned', {resolution: 'unscanned'}),
    {path: 'legacy.yaml', metadata: {...body('legacy.yaml').record.metadata, target: {kind: 'file', ref: 'apps/foo'}}, to: 'apps/foo'},
    {path: 'undeclared.yaml', metadata: {schema: 'feedback-annotation', status: 'open'}}],
    ['.', 'apps/foo', 'apps/foo/child', 'apps/foobar', 'apps/foo_100%'].map(path => ({path, kind: 'directory'})));
  const query = (directory, match = 'directory', limit) => queries.summaries({kind: 'annotations', match, directory}, {limit});
  const exact = value(await query('apps/foo', 'directory', 1));
  assert.deepEqual(exact.items.map(item => item.address), ['c-own.yaml']);
  assert.equal(exact.items[0].target.address, 'apps/foo'); // authored text is not interpreted by a consumer
  const subtree = value(await query('apps/foo', 'subtree'));
  assert.deepEqual(subtree.items.map(item => item.address), ['c-own.yaml', 'd-child.yaml', 'f-missing.yaml', 'g-unscanned.yaml']);
  assert.deepEqual(subtree.items.slice(2).map(item => item.target.resolution), ['missing', 'unscanned']);
  assert.ok(subtree.items.slice(2).every(item => item.target.address === undefined));
  assert.deepEqual(value(await query('.')).items.map(item => item.address), ['b-root.yaml']);
  assert.equal(value(await query('.', 'subtree')).items.length, 7);
  assert.deepEqual(value(await query('apps/foo_100%', 'subtree')).items.map(item => item.address), ['e-wildcard.yaml']);
});

test('directory query validation and partial observation evidence retain the original query contract', async () => {
  const calls = [];
  const observed = {...queryResult(), observation: {receipt: {contextId: 'directory-query', generation: 2}, stale: true, evidence: {requirements: 'incomplete'}}};
  observed.coverage.complete = false;
  observed.coverage.omissions.push({reason: 'unscanned', subject: {path: 'denied'}});
  observed.diagnostics.push({code: 'input_limit', message: 'Discovery incomplete'});
  const queries = currentFileQueries(input, async (...args) => {calls.push(args); return observed;}, directPort());
  for (const directory of ['', './apps', '../apps', '/apps', 'apps#comments/c100', 'apps//foo', null, 5]) {
    assert.equal((await queries.summaries({kind: 'annotations', match: 'directory', directory})).error?.code, 'invalid_request');
  }
  assert.equal(calls.length, 0);
  const result = value(await queries.summaries({kind: 'annotations', match: 'subtree', directory: '.'}, {limit: 2}));
  assert.deepEqual(calls[0].slice(0, 2), ['current-annotation-summaries', {mode: 'subtree', target: '.', limit: 2}]);
  assert.deepEqual(result.observations, [observed.observation]); assert.deepEqual(result.coverage, observed.coverage);
  assert.deepEqual(result.diagnostics, observed.diagnostics); assert.equal(result.relations.validity, 'incomplete');
});

test('summary projection omits an oversized exact resolved target rather than clipping its identity', async t => {
  const target = 'folder/' + '界'.repeat(6000);
  const {queries} = summaryFixture(t, [{path: 'large-target.yaml', to: target}], [{path: target}]);
  const result = value(await queries.summaries({kind: 'annotations', match: 'all'}));
  assert.equal(result.items[0].target.resolution, 'resolved'); assert.equal(result.items[0].target.address, undefined);
  assert.deepEqual(result.items[0].omittedFields, ['target.address']); assert.equal(result.coverage.complete, true);
});

test('summary envelope stays bounded while preserving accepted items and indexed evidence', async () => {
  const rows = Array.from({length: 10}, (_,index) => ({values: {...summary('record-' + index + '.yaml'), preview: '😀'.repeat(160), preview_truncated: 1}}));
  const queries = currentFileQueries({...input, budgets: {max_result_bytes: 2200}}, async () => queryResult(rows),
    directPort({hydrate: () => {throw new Error('Summary cannot hydrate');}}));
  const result = value(await queries.summaries({kind: 'records'}));
  assert.ok(result.items.length > 0 && result.items.length < rows.length); assert.ok(Buffer.byteLength(JSON.stringify(result)) <= 2200);
  assert.equal(result.coverage.truncated, true); assert.ok(result.coverage.omissions.some(item => item.reason === 'result_limit'));
});

test('embedded NUL cannot bypass SQL display length bounds', async t => {
  const {queries} = summaryFixture(t, [{path: 'invalid.yaml', model: 'invalid', metadata: {...body('x').record.metadata,
    status: 's\0' + 'x'.repeat(50000), content: 'p\0' + 'x'.repeat(50000)}}]);
  const result = value(await queries.summaries({kind: 'records'}));
  assert.equal(result.items[0].status, undefined); assert.equal(result.items[0].preview, undefined);
  assert.deepEqual(result.items[0].omittedFields, ['status', 'preview']); assert.ok(Buffer.byteLength(JSON.stringify(result)) < 2000);
});

test('real maintained summary query discovers arbitrary carriers and fragments without direct body reads', async t => {
  const root = await mkdtemp(join(tmpdir(), 'current-query-summary-')); t.after(() => rm(root, {recursive: true, force: true}));
  const put = async (path, text) => {await mkdir(dirname(join(root, path)), {recursive: true}); await writeFile(join(root, path), text);};
  const content = '😀'.repeat(50000);
  await put('source.txt', 'Ordinary exact target');
  await put('arbitrary/deep/comment.md', '---\nschema: feedback-annotation\nstatus: open\ntarget: {kind: file, ref: ../../source.txt}\n---\n' + content);
  await put('arbitrary/collection.yaml', JSON.stringify({schema: 'feedback-collection', comments: {c100: {status: 'open', content,
    target: {kind: 'file', ref: '../source.txt'}, replies: {r1: {content: 'Embedded reply'}}}}}));
  await put('invalid.yaml', JSON.stringify({schema: 'feedback-annotation', target: {kind: 'file', ref: 'source.txt'}, content: 'No required status'}));
  for (let index = 0; index < 30; index++) await put('unrelated/f-' + index + '.txt', 'Not metadata');
  const context = value(await openQueryContext(root, {boundary: selection, policy, definitions, observation: 'required-facts', accounting: 'partition-payload-v1', population: 'query', evidence: 'reference',
    limits: {max_sources: 15}, discovery: {max_entries: 100, max_input_bytes: 1024 * 1024}, budgets: {max_result_bytes: 32 * 1024}}));
  t.after(() => context.close());
  const observations = [];
  const queries = currentFileQueries({workspace: root, selection, budgets: {max_result_bytes: 32 * 1024}}, async (name, parameters, selected) => {
    const response = value(await context.queryView(name, {selection: selected, parameters, consistency: {kind: 'indexed', onMissing: 'prepare', maintenance: 'none'}})); assert.equal(response.kind, 'result');
    const {kind, result, ...observation} = response; observations.push(observation); return {...result, observation};
  }, directPort(Object.fromEntries(['read', 'hydrate', 'reviewMembers'].map(name => [name, () => {throw new Error('Summary called ' + name);}]))));
  const records = value(await queries.summaries({kind: 'records'}, {limit: 20}));
  assert.deepEqual(records.items.map(item => item.address), ['arbitrary/collection.yaml#comments/c100', 'arbitrary/collection.yaml#comments/c100/replies/r1', 'arbitrary/deep/comment.md', 'invalid.yaml']);
  assert.equal(records.items[0].preview.text, '😀'.repeat(160)); assert.equal(records.items[0].preview.truncated, true);
  assert.equal(records.items.find(item => item.address.endsWith('.md')).preview, undefined);
  assert.equal(records.items.find(item => item.address === 'invalid.yaml').model, 'invalid');
  assert.ok(records.items.every(item => /^sha256:/.test(item.fingerprint))); assert.ok(Buffer.byteLength(JSON.stringify(records)) < 32 * 1024);
  const annotations = value(await queries.summaries({kind: 'annotations', match: 'file', file: 'source.txt'}, {limit: 20}));
  assert.equal(annotations.items.length, 3); assert.ok(annotations.items.every(item => item.target.resolution === 'resolved' && item.target.address === 'source.txt'));
  assert.ok(observations.length === 2); assert.ok(annotations.diagnostics.some(item => item.code === 'invalid_model'));
});

test('physical collection endpoints and logical fragments remain distinct target identities', t => {
  const db = new DatabaseSync(':memory:'); t.after(() => db.close());
  db.exec('CREATE TABLE "feedback-endpoints"(path TEXT, kind TEXT, model TEXT, fingerprint TEXT, metadata TEXT, state TEXT)');
  const metadata = {schema: 'feedback-collection', comments: {c100: {status: 'open', target: {kind: 'file', ref: 'source.txt'}, replies: {r1: {content: 'Reply'}}}}};
  const insert = db.prepare('INSERT INTO "feedback-endpoints" VALUES(?,?,?,?,?,?)');
  insert.run('collection.yaml', 'file', 'supported', 'sha', JSON.stringify(metadata), 'present');
  insert.run('missing.txt', null, null, null, null, 'missing'); insert.run('unscanned.txt', null, null, null, null, 'unscanned');
  insert.run('ordinary.txt', 'file', 'unmodeled', null, null, 'present');
  const rows = db.prepare(viewSql('current-endpoints')).all();
  assert.deepEqual(rows.map(row => row.path).sort(), ['collection.yaml', 'collection.yaml#comments/c100', 'collection.yaml#comments/c100/replies/r1', 'ordinary.txt']);
  assert.equal(JSON.parse(rows.find(row => row.path === 'collection.yaml').metadata).schema, 'feedback-collection');
  assert.equal(JSON.parse(rows.find(row => row.path.endsWith('/r1')).metadata).reply_to, 'collection.yaml#comments/c100');
});

test('malformed JavaScript summary selections refuse before observer or direct work', async () => {
  const queries = currentFileQueries(input, () => {throw new Error('Invalid selection reached the observer');},
    directPort(Object.fromEntries(['read', 'hydrate', 'reviewMembers'].map(name => [name, () => {throw new Error('Invalid selection called ' + name);}]))));
  for (const selection of [null, undefined, false, 5, 'records', [], {}, {kind: 'unknown'},
    {kind: 'records', schema: null}, {kind: 'records', schema: 'unknown'}, {kind: 'records', schema: []},
    {kind: 'annotations'}, {kind: 'annotations', match: null}, {kind: 'annotations', match: []}, {kind: 'annotations', match: 'unknown'},
    {kind: 'annotations', match: 'file'}, {kind: 'annotations', match: 'context', file: null},
    {kind: 'annotations', match: 'file', file: 7}, {kind: 'annotations', match: 'context', file: {}},
    {kind: 'annotations', match: 'file', file: ''}, {kind: 'annotations', match: 'file', file: '../outside.txt'},
    {kind: 'annotations', match: 'all', file: 'unexpected.txt'}, {kind: 'annotations', match: 'project', file: 'unexpected.txt'}]) {
    const response = await queries.summaries(selection);
    assert.equal(response.error?.code, 'invalid_request', JSON.stringify(selection));
  }
});
