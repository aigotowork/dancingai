import test from 'node:test';
import assert from 'node:assert/strict';
import {validateDesignManifest, validateDesignBindingIndex, validateDesignPublication, designPublicationSchema} from '@dancingai/inspection-contracts/design-context';
import {fixture} from './fixture.mjs';

test('authored expectations, cyclic intended recovery and namespaced extensions survive publication', () => {
  const input = fixture();
  const result = validateDesignPublication(input);
  assert.equal(result.status, 'valid');
  assert.deepEqual(result.value, input);
  assert.notEqual(result.value, input);
  assert.equal(result.value.manifest.processes[0].steps.find(step => step.id === 'retry').nextStepIds[0], 'confirm');
  assert.equal(validateDesignManifest(input.manifest).status, 'valid');
  assert.equal(validateDesignBindingIndex(input.bindings, input.manifest).status, 'valid');
  assert.equal(validateDesignPublication({manifest:input.manifest}).status, 'valid');
});
const invalidCases = [
  ['unsupported version', p => {p.manifest.schemaVersion = 2;}],
  ['unknown core field', p => {p.manifest.inferredDesign = true;}],
  ['whitespace identity', p => {p.manifest.subjects[0].id = 'two words';}],
  ['duplicate subject identity', p => {p.manifest.subjects.push(p.manifest.subjects[0]);}],
  ['missing resource', p => {p.manifest.subjects[0].resourceIds = ['missing'];}],
  ['missing scenario', p => {p.manifest.subjects[0].scenarioIds = ['missing'];}],
  ['missing process', p => {p.manifest.subjects[0].processIds = ['missing'];}],
  ['scenario without expectations', p => {p.manifest.scenarios[0].then = [];}],
  ['scenario missing subject', p => {p.manifest.scenarios[0].subjectIds = ['missing'];}],
  ['process missing entry', p => {p.manifest.processes[0].entryStepIds = ['missing'];}],
  ['process missing successor', p => {p.manifest.processes[0].steps[0].nextStepIds = ['missing'];}],
  ['process missing scenario', p => {p.manifest.processes[0].steps[0].scenarioId = 'missing';}],
  ['duplicate process step', p => {p.manifest.processes[0].steps.push(p.manifest.processes[0].steps[0]);}],
  ['relationship missing endpoint', p => {p.manifest.relationships[0].to = 'missing';}],
  ['executable resource URL', p => {p.manifest.resources[0].url = 'javascript:alert(1)';}],
  ['unsupported resource URL', p => {p.manifest.resources[0].url = 'file:///private/design.md';}],
  ['non-namespaced extension', p => {p.manifest.extensions = {custom:true};}],
  ['non-JSON extension', p => {p.manifest.extensions = {'org.example.number':NaN};}],
  ['binding project mismatch', p => {p.bindings.projectId = 'other';}],
  ['binding revision mismatch', p => {p.bindings.revision = 'older';}],
  ['binding dangling subject', p => {p.bindings.bindings[0].subjectIds = ['missing'];}],
  ['duplicate binding ID', p => {p.bindings.bindings.push(p.bindings.bindings[0]);}],
  ['duplicate subject reference', p => {p.bindings.bindings[0].subjectIds = ['component.confirm', 'component.confirm'];}],
];
for (const [name, change] of invalidCases) test(`reject ${name} through schema and public validator`, () => {
  const input = fixture(); change(input);
  const result = validateDesignPublication(input);
  assert.equal(result.status, 'invalid');
  assert.ok(result.issues.length);
  assert.ok(result.issues.every(issue => issue.path.startsWith('/') && issue.message));
  assert.equal(designPublicationSchema.safeParse(input).success, false);
});
test('semantic scalar issue paths point at the actual reference value', () => {
  const input = fixture(); input.manifest.processes[0].steps[0].scenarioId = 'missing';
  const result = validateDesignPublication(input);
  assert.equal(result.status, 'invalid');
  assert.ok(result.issues.some(issue => issue.path === '/manifest/processes/0/steps/0/scenarioId'));
});
test('an absent binding index is not accepted as a valid explicit index', () => {
  const {manifest} = fixture();
  assert.equal(validateDesignBindingIndex(undefined, manifest).status, 'invalid');
});
