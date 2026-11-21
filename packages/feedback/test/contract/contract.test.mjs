import assert from 'node:assert/strict';
import test from 'node:test';
import {z} from 'zod';
import {pathToFileURL} from 'node:url';
const dist = process.env.HARNESS_FEEDBACK_CONTRACT_DIST ? pathToFileURL(process.env.HARNESS_FEEDBACK_CONTRACT_DIST + '/') : new URL('../../dist/contract/', import.meta.url);
const {feedbackContract, currentDraftSchema, resourceImportInputSchema, currentDecisionResultSchema, queryErrorSchema, relationSchema, metadataSchema, currentRecordSummarySchema, coverageSchema, currentQueryObservationSchema, queryProvenanceSchema} = await import(new URL('index.js', dist));

test('every public operation exposes projectable input, output, admission and effect metadata', () => {
  const visit = (router, path = []) => Object.entries(router).flatMap(([key, item]) => {
    if (!item['~orpc']) return visit(item, [...path, key]);
    const def = item['~orpc'];
    assert.ok(def.meta.description, [...path, key].join('.'));
    assert.ok(['read', 'write'].includes(def.meta.effect));
    assert.equal(def.meta.idempotent, def.meta.effect === 'read');
    assert.deepEqual(def.meta.permissions, [`feedback:${def.meta.effect}`]);
    assert.ok(z.toJSONSchema(def.inputSchema, {io: 'input'}));
    assert.ok(z.toJSONSchema(def.outputSchema, {io: 'output'}));
    return [[...path, key].join('.')];
  });
  const operations = visit(feedbackContract);
  for (const required of ['records.create', 'records.remove', 'discussion.reply', 'resources.import', 'reviews.members', 'sharing.submit', 'shareResponses.import', 'importing.submit', 'decisions.decide', 'paths.handoff']) {
    assert.ok(operations.includes(required), required);
  }
});

test('native values preserve authored JSON extensions and reject malformed structural inputs', () => {
  const draft = {content: 'Read the source.', metadata: {schema: 'feedback-annotation', status: 'needs-evidence', target: {kind: 'directory', ref: '.'}, custom: {original: [1, null, true]}}};
  assert.deepEqual(currentDraftSchema.parse(draft), draft);
  assert.equal(currentDraftSchema.safeParse({...draft, metadata: {...draft.metadata, target: {kind: 'directory', ref: '.', selectors: []}}}).success, false);
  assert.equal(resourceImportInputSchema.safeParse({directory: '.', name: 'a.bin', mediaType: 'application/octet-stream', bytes: [256]}).success, false);
  assert.equal(resourceImportInputSchema.safeParse({directory: '.', name: 'a.bin', mediaType: 'application/octet-stream', bytes: [0, 255], maxBytes: 0}).success, false);
});

test('optional metadata and summary fields retain JSON values and omit absent values', () => {
  const common = {description: 'Detail', author: 'Reviewer', role: 'owner', created_at: '2026-11-04T00:00:00Z', tags: ['review'], custom: {retained: [1, null, true]}};
  const records = [
    {schema: 'feedback-annotation', status: 'open', target: {kind: 'directory', ref: '.'}, title: 'Review', priority: 'high', next_reply: 2, related: ['two.yaml'], resources: ['image.yaml']},
    {schema: 'feedback-response', reply_to: 'one.yaml', thread: 'one.yaml', sequence: 1, outputs: ['image.yaml']},
    {schema: 'feedback-resource', location: {file: 'image.png'}, name: 'image.png', mediaType: 'image/png', byteLength: 0, digest: `sha256:${'a'.repeat(64)}`, source: {ref: 'original'}},
    {schema: 'feedback-review', members: ['one.yaml']},
  ];
  for (const record of records) {
    assert.deepEqual(metadataSchema.parse(record), record);
    const metadata = {...record, ...common};
    assert.deepEqual(metadataSchema.parse(metadata), metadata);
    for (const key of Object.keys(metadata)) {
      assert.equal(metadataSchema.safeParse({...metadata, [key]: undefined}).success, false, `${record.schema}.${key}`);
    }
  }
  const summary = {kind: 'summary', address: 'one.yaml', schema: 'feedback-annotation', model: 'supported', omittedFields: []};
  assert.deepEqual(currentRecordSummarySchema.parse(summary), summary);
  const detailed = {...summary, fingerprint: 'observed', title: 'Review', description: 'Detail', status: 'open', author: 'Reviewer', role: 'owner', created_at: '2026-11-04T00:00:00Z', resourceCount: 0, preview: {text: 'Review', truncated: false}, target: {kind: 'directory', ref: '.', address: '.', resolution: 'resolved'}, applicability: 'scope'};
  assert.deepEqual(currentRecordSummarySchema.parse(detailed), detailed);
  for (const key of Object.keys(detailed)) {
    assert.equal(currentRecordSummarySchema.safeParse({...detailed, [key]: undefined}).success, false, key);
  }
  assert.equal(currentRecordSummarySchema.safeParse({...detailed, target: {...detailed.target, ref: undefined}}).success, false);
  const projection = z.toJSONSchema(currentRecordSummarySchema);
  assert.equal(projection.required.includes('fingerprint'), false);
  assert.equal(projection.properties.fingerprint.type, 'string');
});

test('handling failures preserve independent saved and unknown steps', () => {
  const result = {ok: false, effect: 'unknown', error: {code: 'io_error', message: 'Status outcome unknown'}, steps: [
    {kind: 'record', address: 'handling.yaml', effect: 'saved'},
    {kind: 'status', address: 'annotation.yaml', effect: 'unknown', error: {code: 'io_error', message: 'Status outcome unknown'}},
  ]};
  assert.deepEqual(currentDecisionResultSchema.parse(result), result);
});

test('query subjects retain structured path/part identity and finite attempt details', () => {
  const subject = {path: 'notes.yaml', part: {field: ['comments', 'c100']}};
  const result = {error: {code: 'input_limit', message: 'Required input refused', subject,
    attempt: {capability: 'metadata', limit: {name: 'max_file_bytes', maximum: 42, unit: 'bytes', scope: 'source'}, physical: {readBytes: 43}}}};
  assert.deepEqual(queryErrorSchema.parse(result), result);
  for (const capability of ['entry', 'format']) {
    const attempt = {...result, error: {...result.error, attempt: {...result.error.attempt, capability}}};
    assert.deepEqual(queryErrorSchema.parse(attempt), attempt);
  }
  const relation = {from: subject, relation: 'feedback.target', to: {path: 'target.md', part: {heading: 2}}, resolution: 'resolved', evidence: {source: 'notes.yaml', raw: 'target.md#example', field: ['target', 'ref']}, depth: 1};
  assert.deepEqual(relationSchema.parse(relation), relation);
});

test('remote unknown outcome is declared with the original operation and JSON request', () => {
  const originalRequest = {address: 'one.yaml', patch: {content: 'Original proposed edit', metadata: {set: {custom: [1, null, true]}}}};
  const data = {path: ['feedback', 'records', 'edit'], originalRequest};
  for (const procedure of [feedbackContract.records.edit, feedbackContract.resources.import, feedbackContract.decisions.decide]) {
    const declaration = procedure['~orpc'].errorMap.OUTCOME_UNKNOWN;
    assert.equal(declaration.status, 500);
    assert.deepEqual(declaration.data.parse(data), data);
    assert.equal(declaration.data.safeParse({path: ['feedback'], originalRequest: () => {}}).success, false);
    assert.ok(z.toJSONSchema(declaration.data));
  }
});


test('query wire values preserve selection and publication evidence without Context lifetime aliases', () => {
  const selection = {include: ['notes'], exclude: []};
  const publication = {index: {workspace: 'workspace', formatRevision: '1'}, incarnation: 'first', generation: 3};
  const reference = {publication, bindingRevision: 'binding', planId: 'plan', id: 'evidence'};
  const provenance = {kind: 'query-input-reference', tables: ['feedback-annotation'], reference};
  assert.deepEqual(queryProvenanceSchema.parse(provenance), provenance);
  assert.equal(queryProvenanceSchema.safeParse({...provenance, reference: {kind: 'context-inputs', contextId: 'old', epoch: 'old', generation: 3, scopeKey: 'old', dependencyKey: 'old'}}).success, false);
  const coverage = {selection, complete: true, truncated: true, observation: 'per-file', formats: [], omissions: [],
    ignore: {policy: 'standard', sources: []}, freshness: 'metadata-validated', change_detection: 'filesystem'};
  assert.deepEqual(coverageSchema.parse(coverage), coverage);
  assert.equal(coverageSchema.safeParse({...coverage, selection: undefined, scope: selection}).success, false);
  const counts = {total: 0, requested: 0, available: 0, notRequested: 0, notApplicable: 0, unavailable: 0};
  const observation = {read: 'current-observation', publication, logicalProjectionBytes: 42, invalidationRevision: 1, stale: false,
    receipt: {contextId: 'context', epoch: 'epoch', generation: 3, verification: 'reconcile', selection, publication,
      startedAt: '2026-11-05T00:00:00Z', completedAt: '2026-11-05T00:00:00Z', invalidationStart: 1, invalidationEnd: 1,
      sourceComplete: true, sourceCount: 0, work: {source: {}, projection: {}}},
    evidence: {selection, publication, demand: {discovery: true, completeSource: false, inputs: [{select: {kind: 'scope'}, capabilities: ['entry', 'format']}], relations: false}, generation: 3,
      discovery: 'complete', requirements: 'complete', content: 'not-observed', pending: 0, sources: 0,
      capabilities: {entry: {...counts, total: 2, requested: 2, available: 2}, format: {...counts, total: 2, requested: 2, available: 1, unavailable: 1}, presence: counts, metadata: counts, text: counts, markdown: counts, identity: counts}, reasons: [{code: 'unavailable', count: 1, capability: 'format'}], omittedReasons: 0},
    inputReference: reference};
  assert.deepEqual(currentQueryObservationSchema.parse(observation), observation);
  for (const capability of ['entry', 'format']) {
    const incomplete = structuredClone(observation); delete incomplete.evidence.capabilities[capability];
    assert.equal(currentQueryObservationSchema.safeParse(incomplete).success, false);
  }
  assert.equal(currentQueryObservationSchema.safeParse({...observation, publication: undefined, basis: 'last-complete'}).success, false);
});
