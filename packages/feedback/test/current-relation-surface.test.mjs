import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, writeFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createFeedback} from '@dancingai/feedback/node';
import {openQueryContext} from '@icomment/xschema/contexts';
import {currentFileDefinitions} from '../dist/bindings/files/query/facade.js';

const good = value => {assert.ok(!value.error, JSON.stringify(value)); return value;};
const plans = answer => answer.observations.flatMap(value => value.evidence.demand.relationPlans ?? []);
const annotation = (ref, kind = 'file') => ({schema: 'feedback-annotation', status: 'open', content: 'Review.', target: {kind, ref}});

test('selected relation facade preserves navigation, embedded order, cycles, typed targets and strong bodies with closure quality', async t => {
  const root = await mkdtemp(join(tmpdir(), 'feedback-relation-surface-'));
  let owner;
  const put = (name, value) => writeFile(join(root, name), typeof value === 'string' ? value : JSON.stringify(value));
  try {
    await put('source.ts', 'export const value = 1;');
    await put('unrelated.md', '[Missing](unrelated-missing.md)');
    await put('a.yaml', annotation('source.ts'));
    await put('directory.yaml', annotation('.', 'directory'));
    await put('resource.yaml', {schema: 'feedback-resource', location: {file: 'source.ts'}});
    await put('typed.yaml', annotation('resource.yaml', 'resource'));
    await put('wrong.yaml', annotation('a.yaml', 'resource'));
    await put('missing.yaml', annotation('thread.yaml#comments/absent', 'resource'));
    await put('thread.yaml', {schema: 'feedback-collection', comments: {a: {
      ...annotation('source.ts'), replies: {
        second: {content: 'Second.', sequence: 2, reply_to: 'thread.yaml#comments/a/replies/first'},
        first: {content: 'First.', sequence: 1},
        duplicate: {content: 'Duplicate.', sequence: 2},
      },
    }}});
    await put('review.yaml', {schema: 'feedback-review', status: 'open', content: 'Review.', members: ['a.yaml', './a.yaml']});
    for (const [name, parent] of [['left.yaml', 'right.yaml'], ['right.yaml', 'left.yaml']]) {
      await put(name, {schema: 'feedback-response', reply_to: parent, content: 'Cycle.'});
    }
    const markdown = body => '---\nschema: feedback-annotation\nstatus: open\ntarget: {kind: file, ref: source.ts}\n---\n' + body;
    await put('comment.md', markdown('Original body.'));
    const input = {cwd: root, workspaceRoot: root, configFile: false};
    owner = await createFeedback({...input, storage: {kind: 'files'}});
    const selected = owner, answer = good(await selected.service.queries.summaries({kind: 'annotations', match: 'all'}));
    const requested = plans(answer); assert.ok(requested.length);
    for (const plan of requested) {
      assert.equal(plan.output.name, 'feedback-relations'); assert.equal(plan.mode, 'declared');
      assert.equal(plan.providerInput, 'metadata');
      assert.equal(plan.output.members.length, 7); assert.deepEqual(new Set(plan.closure), new Set(plan.output.members));
      assert.deepEqual(plan.fallback, []);
    }
    assert.ok(answer.observations.some(value => value.evidence.relations?.length));
    const targets = new Map(answer.items.map(item => [item.address, item.target]));
    assert.equal(targets.get('a.yaml').address, 'source.ts'); assert.equal(targets.get('directory.yaml').address, '.');
    assert.equal(targets.get('typed.yaml').resolution, 'resolved');
    assert.equal(targets.get('wrong.yaml').resolution, 'invalid'); assert.equal(targets.get('missing.yaml').resolution, 'missing');
    const mentions = value => JSON.stringify(value.coverage.omissions).includes('unrelated-missing.md');
    assert.equal(mentions(answer), false);
    assert.equal(answer.coverage.complete, false, 'Unrequested content and actual missing field remain visible');
    assert.ok(answer.coverage.omissions.length);
    const discussion = await selected.service.queries.discussion('thread.yaml#comments/a');
    good(discussion.record); good(discussion.responses);
    assert.equal(discussion.record.direct.kind, 'direct');
    assert.deepEqual(discussion.record.embeddedResponses.map(item => item.address), discussion.responses.items.map(item => item.address));
    assert.deepEqual(discussion.responses.items.map(item => item.read.record.metadata.sequence), [1, 2, 2]);
    assert.ok(discussion.responses.items.some(item => item.replyTo.attributes.target_address === 'thread.yaml#comments/a/replies/first'));
    assert.ok(discussion.responses.diagnostics.some(item => item.code === 'duplicate_sequence'));
    const members = good(await selected.service.queries.reviewMembers('review.yaml'));
    assert.deepEqual(members.items.map(item => item.position), [0, 1]);
    assert.ok(members.diagnostics.some(item => item.code === 'duplicate_reference'));
    const cycle = good(await selected.service.queries.read('left.yaml'));
    assert.ok(cycle.diagnostics.some(item => item.code === 'reply_cycle'));
    assert.equal(cycle.relations.validity, 'invalid');
    await owner.close(); owner = await createFeedback({...input, storage: {kind: 'files'}});
    const bodies = owner;
    good(await bodies.service.queries.forFile('source.ts'));
    const before = good(await bodies.service.queries.summaries({kind: 'annotations', match: 'all'})).items.find(item => item.address === 'comment.md');
    assert.equal(before.kind, 'summary'); assert.ok(before.fingerprint);
    assert.equal(good(await bodies.service.queries.read('comment.md')).items[0].record.content, 'Original body.');
    await put('comment.md', markdown('Changed body.'));
    assert.equal(good(await bodies.service.queries.read('comment.md')).items[0].record.content, 'Changed body.');
    const summary = good(await bodies.service.queries.summaries({kind: 'annotations', match: 'all'})).items.find(item => item.address === 'comment.md');
    assert.equal(summary.fingerprint, before.fingerprint);
    const stale = good(await bodies.service.queries.forFile('source.ts')).items.find(item => item.address === 'comment.md');
    assert.equal(stale.read.state, 'unavailable'); assert.equal(stale.read.reason, 'stale_observation');
    await owner.invalidate({kind: 'paths', paths: ['comment.md']});
    assert.equal(good(await bodies.service.queries.read('comment.md')).items[0].record.content, 'Changed body.');
    assert.equal(good(await bodies.service.queries.forFile('source.ts')).items.find(item => item.address === 'comment.md').read.record.content, 'Changed body.');
    await put('broken.yaml', 'schema: feedback-annotation\ntarget: [\n');
    await owner.invalidate({kind: 'paths', paths: ['broken.yaml']});
    const broken = good(await bodies.service.queries.summaries({kind: 'annotations', match: 'all'}));
    assert.ok(JSON.stringify({diagnostics: broken.diagnostics, omissions: broken.coverage.omissions}).includes('broken.yaml'));
    assert.equal(broken.coverage.complete, false);
    t.diagnostic(JSON.stringify({selectedPlans: requested, targets: [...targets].map(([address, target]) => ({address, resolution: target.resolution, target: target.address})),
      selectedUnrelatedOmission: mentions(answer),
      replyOrder: discussion.responses.items.map(item => ({address: item.address, sequence: item.read.record.metadata.sequence, parent: item.replyTo.attributes.target_address})),
      duplicateSequence: true, duplicateMember: true, crossCarrierCycle: cycle.relations.validity,
      bodyVersionRejectedThenRefreshed: true, malformedMetadataPreserved: true}));
  } finally {await owner?.close(); await rm(root, {recursive: true, force: true});}
});

test('an uncertified unrelated provider forces full fallback and can affect selected Feedback rows', async t => {
  const root = await mkdtemp(join(tmpdir(), 'feedback-relation-fallback-'));
  let context;
  try {
    await writeFile(join(root, 'a.yaml'), JSON.stringify(annotation('source.md')));
    await writeFile(join(root, 'source.md'), '[Target](target.md)');
    await writeFile(join(root, 'target.md'), 'Target.');
    const definitions = currentFileDefinitions();
    const extra = {name: 'feedback-test-audit', revision: '1', names: ['audit.flag'], projectDependencies: 'source', project() {}, check(edges) {
      if (edges.some(edge => edge.item.relation === 'md.references')) {
        for (const edge of edges) if (edge.item.relation === 'feedback-annotation.target') {
          edge.item.resolution = 'invalid'; edge.diagnostics.push({code: 'external_check', message: 'Cross-family check.'});
        }
      }
    }};
    context = good(await openQueryContext(root, {boundary: {include: ['.'], exclude: []}, policy: {ignore: 'none', denied: [], symlinks: 'observe-only'}, observation: 'required-facts',
      population: 'query', accounting: 'partition-payload-v1',
      definitions: {...definitions, relationProviders: [...definitions.relationProviders, extra]}}));
    const result = good(await context.query({query: {op: 'sql', sql: 'SELECT relation, resolution FROM "feedback-relations"'}, consistency: {kind: 'current', verification: 'changes'}}));
    assert.equal(result.kind, 'result');
    assert.deepEqual(result.result.items.map(item => item.values), [{relation: 'feedback-annotation.target', resolution: 'invalid'}]);
    const plan = result.evidence.demand.relationPlans[0];
    assert.equal(plan.mode, 'full-fallback'); assert.ok(plan.fallback.length); assert.ok(plan.closure.includes('md.references'));
    assert.equal(plan.providerInput, 'complete');
    assert.ok(result.result.diagnostics.some(item => item.code === 'external_check'));
    t.diagnostic(JSON.stringify({plan, frames: result.evidence.relations, rows: result.result.items, diagnostics: result.result.diagnostics}));
  } finally {await context?.close(); await rm(root, {recursive: true, force: true});}
});
