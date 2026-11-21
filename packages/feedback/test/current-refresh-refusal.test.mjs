/** Directed owner control-flow counterexamples; controlled views distinguish one pending force from ordinary later failures. */
import assert from 'node:assert/strict';
import test, {mock} from 'node:test';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
const dist = process.env.HARNESS_FEEDBACK_DIST ? pathToFileURL(process.env.HARNESS_FEEDBACK_DIST + '/') : new URL('../dist/', import.meta.url);

const selection = {include: ['.'], exclude: []};
const failure = {error: {code: 'controlled_view_error', message: 'This view failed independently.'}};
const accepted = {kind: 'result', result: {items: [], provenance: {kind: 'query-inputs', tables: [], sources: []}}, publication: null, invalidationRevision: 0, stale: false, receipt: {selection, publication: null, generation: 1}};
let scene;
mock.module('@icomment/xschema/contexts', {namedExports: {openQueryContext: async () => ({
  inspect: () => ({lifecycle: scene.closed ? 'closed' : 'open', generation: 1, invalidationRevision: 0, quality: 'observed'}),
  queryView: async (name, input) => {
    scene.calls.push({name, consistency: input.consistency.kind});
    const next = scene.results.shift(); assert.ok(next, 'Unexpected extra view execution');
    if (next.error?.code === 'closed') scene.closed = true;
    return next;
  },
  close: async () => {scene.closed = true;},
})}});
mock.module(new URL('bindings/files/query/facade.js', dist).href, {namedExports: {
  currentFileDefinitions: () => ({}),
  currentFileQueries: (_input, observe, direct) => ({fileContext: async () => {
    assert.equal(typeof direct.hydrate, 'function'); assert.equal(typeof direct.read, 'function');
    const values = [];
    for (const name of ['first', 'second', 'third']) values.push(await observe(name, {}, selection));
    return values;
  }}),
}});
mock.module('@icomment/xschema/access', {namedExports: {openPathAccess: async (_root, options) => {
  assert.ok(options.selection); assert.equal(options.sourcePolicy.symlinks, 'observe-only');
  return {async check() {throw new Error('This observer fixture must not read direct inputs.');}, async close() {}};
}}});
const {createFeedback} = await import(new URL('node.js', dist));

for (const item of [
  {name: 'ordinary first failure leaves later views independent', results: [failure, accepted, accepted], expectedCalls: ['current', 'current', 'indexed'], failed: [0]},
  {name: 'pending force failure is retained without later view retry', refresh: 'force', results: [failure], expectedCalls: ['current'], failed: [0, 1, 2]},
  {name: 'successful force leaves later ordinary failures independent', refresh: 'force', results: [accepted, failure, accepted], expectedCalls: ['current', 'indexed', 'indexed'], failed: [1]},
  {name: 'pending force terminal refusal survives the closed Context guard', refresh: 'force', results: [{error: {code: 'closed', message: 'The forced attempt ended.'}}], expectedCalls: ['current'], failed: [0, 1, 2]},
]) test(item.name, async () => {
  scene = {calls: [], results: [...item.results], closed: false};
  const root = await mkdtemp(join(tmpdir(), 'feedback-refusal-'));
  const owner = await createFeedback({storage: {kind: 'files'}, cwd: root, workspaceRoot: root, configFile: false});
  try {
    const answers = await owner.service.queries.fileContext('source.md', {refresh: item.refresh});
    assert.deepEqual(scene.calls.map(value => value.consistency), item.expectedCalls);
    assert.deepEqual(answers.flatMap((answer, i) => answer.error ? [i] : []), item.failed);
    assert.equal(scene.results.length, 0);
    if (item.failed.length === 3) assert.ok(answers.every(value => value === answers[0]));
  } finally {await owner.close(); await rm(root, {recursive: true, force: true});}
  assert.equal(scene.closed, true);
});
