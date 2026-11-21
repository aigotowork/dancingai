import test from 'node:test';
import assert from 'node:assert/strict';
import {createDesignReader, readDesignMarkers, designAttributes} from '@dancingai/inspection-contracts/design-context';
import {context, fixture} from './fixture.mjs';

const query = overrides => ({context, ...overrides});
test('one reusable design reads at distinct use-sites and instances with its intended flow and resources', () => {
  const reader = createDesignReader(fixture());
  assert.equal(reader.validation.status, 'valid');
  for (const target of [{kind:'use-site', id:'confirm-header'}, {kind:'use-site', id:'confirm-footer'}, {kind:'instance', id:'instance-header'}, {kind:'instance', id:'instance-footer'}]) {
    const result = reader.read(query({targets:[target]}));
    assert.equal(result.status, 'ready');
    assert.deepEqual(result.subjects.map(subject => subject.id), ['component.confirm']);
    assert.equal(result.bindings.length, 1);
    assert.equal(result.scenarios[0].id, 'scenario.confirm');
    assert.equal(result.processes[0].id, 'process.checkout');
    assert.equal(result.resources[0].id, 'resource.confirm');
    assert.ok(result.relationships.some(edge => edge.kind === 'uses'));
  }
});
test('explicit multi-subject and multiple-target associations are ready, with repeated subjects deduplicated', () => {
  const reader = createDesignReader(fixture());
  const page = reader.read(query({targets:[{kind:'page', id:'checkout'}]}));
  assert.equal(page.status, 'ready');
  assert.deepEqual(page.subjects.map(subject => subject.id), ['site.shop', 'page.checkout']);
  const repeated = reader.read(query({targets:[{kind:'use-site', id:'confirm-header'}, {kind:'use-site', id:'confirm-footer'}]}));
  assert.equal(repeated.status, 'ready');
  assert.equal(repeated.subjects.length, 1);
  assert.equal(repeated.bindings.length, 2);
});
test('several admitted records for one target are ambiguous even alongside a direct known subject', () => {
  const input = fixture();
  input.bindings.bindings.push({...input.bindings.bindings[0], id:'conflict'});
  const result = createDesignReader(input).read(query({subjectIds:['component.confirm'], targets:[{kind:'use-site', id:'confirm-header'}]}));
  assert.equal(result.status, 'ambiguous');
  assert.equal(result.subjects.length, 0);
  assert.deepEqual(result.bindings.map(binding => binding.id), ['header', 'conflict']);
});
test('project, revision, document and page fences do not invent associations', () => {
  const reader = createDesignReader(fixture());
  for (const [changes, status] of [[{projectId:'other'}, 'mismatch'], [{revision:'older'}, 'stale']]) {
    const result = reader.read({context:{...context, ...changes}, subjectIds:['component.confirm']});
    assert.equal(result.status, status);
    assert.equal(result.subjects.length, 0);
  }
  assert.equal(reader.read(query({bindingIds:['other-document']})).status, 'mismatch');
  assert.equal(reader.read({context:{...context, pageId:'other'}, bindingIds:['header']}).status, 'mismatch');
  assert.equal(reader.read({context:{...context, pageId:'other'}, targets:[{kind:'use-site', id:'confirm-header'}]}).status, 'missing');
  assert.equal(reader.read({context:{...context, documentId:'missing'}, targets:[{kind:'use-site', id:'confirm-header'}]}).status, 'missing');
  const {pageId, ...noPage} = context;
  assert.equal(reader.read({context:noPage, bindingIds:['header']}).status, 'mismatch');
});
test('missing, partial, unavailable and invalid inputs remain explicit', () => {
  const reader = createDesignReader(fixture());
  assert.equal(reader.read(query({subjectIds:['unknown']})).status, 'missing');
  const partial = reader.read(query({subjectIds:['component.confirm', 'unknown'], targets:[{kind:'definition', id:'confirm-header'}]}));
  assert.equal(partial.status, 'partial');
  assert.equal(partial.subjects.length, 1);
  assert.deepEqual(partial.issues.map(issue => issue.code), ['missing_subject', 'missing_target']);
  assert.equal(reader.read(query({})).status, 'missing');
  assert.equal(reader.read({context:{projectId:context.projectId}}).status, 'invalid');
  assert.equal(reader.read(query({targets:[{kind:'not-a-target', id:'x'}]})).status, 'invalid');
  assert.equal(createDesignReader(undefined).read(query({})).status, 'unavailable');
  assert.equal(createDesignReader({manifest:{schemaVersion:2}}).read(query({})).status, 'invalid');
});
test('reader owns an immutable snapshot rather than mutable author or result references', () => {
  const input = fixture();
  const reader = createDesignReader(input);
  input.manifest.subjects.find(subject => subject.id === 'component.confirm').title = 'Mutated source';
  input.bindings.bindings[0].subjectIds[0] = 'site.shop';
  const result = reader.read(query({bindingIds:['header']}));
  assert.equal(result.subjects[0].title, 'Confirm purchase');
  assert.throws(() => { result.subjects[0].title = 'Mutated result'; }, TypeError);
  assert.throws(() => { reader.validation.value.manifest.revision = 'changed'; }, TypeError);
  assert.equal(reader.read(query({bindingIds:['header']})).subjects[0].title, 'Confirm purchase');
});
test('HTML and generated selectors share marker semantics and never inherit ancestor identity', () => {
  const selection = {subjectIds:['component.confirm', 'component.confirm'], bindingIds:['header'], targets:[{kind:'use-site', id:'confirm-header'}, {kind:'instance', id:'instance-header'}]};
  const attributes = designAttributes(selection);
  const found = readDesignMarkers({getAttribute: name => attributes[name] ?? null});
  assert.deepEqual(found.subjectIds, ['component.confirm']);
  assert.deepEqual(found.bindingIds, ['header']);
  assert.deepEqual(found.targets, selection.targets);
  assert.equal(createDesignReader(fixture()).read(query(found)).status, 'ready');
  assert.deepEqual(readDesignMarkers({getAttribute: () => null}), {subjectIds:[], bindingIds:[], targets:[]});
  assert.throws(() => designAttributes({subjectIds:['two words']}), TypeError);
});

test('publication-only catalog reads authored site/page knowledge without document metadata or bindings', () => {
  const {manifest} = fixture();
  const reader = createDesignReader({manifest});
  const request = {projectId:manifest.projectId, revision:manifest.revision, subjectIds:['site.shop', 'page.checkout']};
  const result = reader.readSubjects(request);
  assert.equal(result.status, 'ready');
  assert.deepEqual(result.subjects.map(subject => subject.id), ['site.shop', 'page.checkout']);
  assert.deepEqual(result.bindings, []);
  assert.equal(result.processes[0].id, 'process.checkout');
  assert.equal(reader.readSubjects({...request, revision:'older'}).status, 'stale');
  assert.equal(reader.readSubjects({...request, projectId:'other'}).status, 'mismatch');
  assert.equal(reader.readSubjects({...request, subjectIds:['unknown']}).status, 'missing');
  assert.equal(reader.readSubjects({...request, targets:[{kind:'page', id:'checkout'}]}).status, 'invalid');
  assert.equal(createDesignReader(undefined).readSubjects(request).status, 'unavailable');
  assert.equal(reader.read({context:{projectId:manifest.projectId, revision:manifest.revision}, subjectIds:['site.shop']}).status, 'invalid');
});
