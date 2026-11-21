import test from 'node:test';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
const dist = process.env.HARNESS_FEEDBACK_DIST ? pathToFileURL(process.env.HARNESS_FEEDBACK_DIST + '/') : new URL('../dist/', import.meta.url);
const {currentTargetDefinitions} = await import(new URL('bindings/files/query/target-relations.js', dist));
const {currentFileDefinitions} = await import(new URL('bindings/files/query/facade.js', dist));

const provider = currentTargetDefinitions({profiles: [], relationProviders: []}).relationProviders[0];
function freeze(value) {
  if (value && typeof value === 'object') {Object.values(value).forEach(freeze); Object.freeze(value);}
  return value;
}
// Capture the provider's helper calls; target resolution belongs to xschema and is
// checked separately through the actual public facade, never simulated here.
function project(metadata, names = provider.names, owner = 'notes.yaml', metadataOnly = false) {
  const resource = freeze({item: {path: owner, kind: 'file'}, metadataKnown: true, metadata,
    rawMetadata: structuredClone(metadata), ...(!metadataOnly ? {text: 'Complete original input.'} : {}), diagnostics: [], unavailable: []});
  const before = structuredClone(resource), emissions = [], issues = [];
  const requested = new Set(names);
  const accessed = new Set();
  const input = metadataOnly ? new Proxy(resource, {get(value, field) {
    accessed.add(field); assert.equal(field, 'metadata', 'Feedback project only needs canonical metadata');
    return Reflect.get(value, field);
  }}) : resource;
  provider.project(input, requested, Object.freeze({owner, subject: {path: owner}, metadata,
    targetPath: raw => raw,
    evidence: (field, raw) => ({source: owner, field, raw}),
    bad: (...args) => issues.push(args),
    add: (relation, from, to, evidence, targetSchema, attributes) => {
      const edge = {owner, item: {relation, from, to, evidence, attributes, resolution: 'resolved'}, diagnostics: [], omissions: []};
      if (targetSchema !== undefined) edge.targetSchema = targetSchema;
      emissions.push(edge); return edge;
    },
  }));
  assert.deepEqual(resource, before);
  if (metadataOnly) assert.deepEqual([...accessed], ['metadata']);
  assert.deepEqual([...requested], names);
  assert.ok(emissions.every(edge => provider.names.includes(edge.item.relation)));
  assert.ok(issues.every(([relation]) => provider.names.includes(relation)));
  return {emissions, issues};
}

test('Feedback metadata input preserves emissions without reading body, syntax or other observation fields', () => {
  const documents = [
    {schema: 'feedback-annotation', target: {ref: 'source.md'}, related: ['notes.yaml#comments/a'], resources: ['asset.yaml']},
    {schema: 'feedback-collection', comments: {a: {target: {ref: 'source.md'}, content: 'Authored YAML body.', thread: 'notes.yaml#comments/a',
      replies: {second: {content: 'Second.', sequence: 2, reply_to: 'notes.yaml#comments/a/replies/first'}, first: {content: 'First.', sequence: 1}}}}},
    {schema: 'feedback-response', reply_to: 'notes.yaml#comments/a', outputs: ['result.md']},
    {schema: 'feedback-review', members: ['notes.yaml#comments/a']},
    {schema: 'feedback-resource', location: {file: 'source.md'}},
    {schema: 'feedback-annotation', target: {ref: 42}, related: ['bad.yaml#wrong/field']},
    {schema: 'unrelated'}, undefined,
  ];
  for (const metadata of documents) assert.deepEqual(project(metadata, provider.names, 'notes.yaml', true), project(metadata));
});

test('maintained Feedback definitions declare only the exact seven-member relation surface', () => {
  const selected = currentFileDefinitions();
  assert.deepEqual(selected.relationSurfaces, [{name: 'feedback-relations', relations: provider.names, endpoints: 'feedback-endpoints'}]);
  assert.equal(provider.names.length, 7); assert.equal(new Set(provider.names).size, 7);
  assert.deepEqual(provider.surfaceSemantics, {projection: 'source-owned', check: {
    reads: ['feedback-response.reply-to'], writes: ['feedback-response.reply-to'],
  }});
  assert.equal(provider.projectDependencies, 'source');
  assert.equal(provider.input, 'metadata');
  assert.equal(selected.relationProviders.at(-1).input, 'metadata');
  const sql = (definitions, name) => definitions.views.find(view => view.name === name).query.sql;
  assert.match(sql(selected, 'current-edges'), /FROM "feedback-relations"/);
  assert.doesNotMatch(sql(selected, 'current-edges'), /LIKE|FROM relations/);
  for (const name of ['annotation', 'response', 'resource', 'review', 'collection']) assert.ok(sql(selected, 'current-sources').includes('FROM "feedback-' + name + '"'));
  assert.doesNotMatch(sql(selected, 'current-sources'), /resource_metadata|resource_entries/);
  assert.match(sql(selected, 'current-endpoints'), /FROM "feedback-endpoints"/);
  assert.doesNotMatch(sql(selected, 'current-sources'), /FROM resources(?:\s|$)/);
});

test('Feedback projection is deterministic, source-owned and emits its complete unit including embedded records', () => {
  const documents = [
    {schema: 'feedback-collection', comments: {a: {target: {kind: 'file', ref: 'source.md'},
      related: ['other.yaml', 'other.yaml'], resources: ['asset.yaml'],
      replies: {r1: {content: 'first', outputs: ['result.md']}, r2: {reply_to: 'notes.yaml#comments/a/replies/r1', content: 'nested'}}}}},
    {schema: 'feedback-review', members: ['notes.yaml#comments/a', 'notes.yaml#comments/a']},
    {schema: 'feedback-resource', location: {file: 'source.md'}},
    {schema: 'feedback-annotation', target: {ref: 123}, related: ['bad.yaml#wrong/field']},
  ];
  const baseline = documents.map(value => project(value));
  // Other invocations, extra vocabulary and a single requested member do not
  // change source-local output; all seven names are one indivisible unit.
  project({schema: 'unrelated', target: {ref: 'not-feedback.md'}});
  assert.deepEqual(documents.map(value => project(value, [...provider.names, 'md.references'])), baseline);
  assert.deepEqual(documents.map(value => project(value, [provider.names[0]])), baseline);
  assert.deepEqual(new Set(baseline.flatMap(value => value.emissions.map(edge => edge.item.relation))), new Set(provider.names));
  const embedded = baseline[0].emissions.filter(edge => edge.item.relation === 'feedback-response.reply-to');
  assert.deepEqual(embedded.map(edge => edge.item.attributes), [
    {record_address: 'notes.yaml#comments/a/replies/r1', target_address: 'notes.yaml#comments/a'},
    {record_address: 'notes.yaml#comments/a/replies/r2', target_address: 'notes.yaml#comments/a/replies/r1'},
  ]);
  assert.deepEqual(embedded[1].item.from, {path: 'notes.yaml', part: {field: ['comments', 'a', 'replies', 'r2']}});
  assert.deepEqual(embedded[1].item.evidence.field, ['comments', 'a', 'replies', 'r2', 'reply_to']);
  assert.equal(baseline[0].emissions.filter(edge => edge.item.relation === 'feedback-annotation.related').length, 2);
  assert.equal(baseline[1].emissions.length, 2);
  assert.equal(baseline[3].issues.length, 2);
});

test('Feedback check has only reply-to effects and keeps full-scope cross-carrier cycles', () => {
  const reply = (owner, parent) => project({schema: 'feedback-response', reply_to: parent}, provider.names, owner).emissions[0];
  const replies = [reply('left.yaml', 'right.yaml'), reply('right.yaml', 'left.yaml'), reply('good.yaml', 'root.yaml')];
  const unrelated = freeze({owner: 'source.md', item: {relation: 'md.references', from: {path: 'source.md'},
    to: {path: 'missing.md'}, resolution: 'missing'}, diagnostics: [{code: 'target_missing'}], omissions: []});
  const otherFeedback = freeze(project({schema: 'feedback-annotation', target: {ref: 'source.md'}}).emissions[0]);
  const full = [unrelated, replies[0], otherFeedback, replies[1], replies[2]], before = structuredClone(full);
  const selected = structuredClone([replies[0], otherFeedback, replies[1], replies[2]]);
  provider.check(full); provider.check(selected);
  assert.deepEqual(full.filter(edge => edge !== unrelated), selected);
  assert.deepEqual(full.map(edge => edge.item.relation), before.map(edge => edge.item.relation));
  assert.deepEqual(replies.map(edge => edge.item.resolution), ['invalid', 'invalid', 'resolved']);
  assert.deepEqual(replies.map(edge => edge.diagnostics.map(value => value.code)), [['reply_cycle'], ['reply_cycle'], []]);
  for (let index = 0; index < full.length; index++) {
    const actual = structuredClone(full[index]);
    actual.item.resolution = before[index].item.resolution;
    actual.diagnostics = before[index].diagnostics;
    assert.deepEqual(actual, before[index], 'Check preserves endpoints, membership, attributes, order and evidence');
  }
  assert.equal(full[0], unrelated); assert.equal(full[2], otherFeedback);
});
