import test from 'node:test';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {oc} from '@orpc/contract';
import {z} from 'zod';
const entry = process.env.SERVICE_CONTRACT_ENTRY ? pathToFileURL(process.env.SERVICE_CONTRACT_ENTRY) : new URL('../dist/index.js', import.meta.url);
const {describeContract, projectCLI} = await import(entry.href);

test('strict owner converter reaches input, native output and errors', () => {
  const checked = z.custom(value => typeof value === 'string').register(z.globalRegistry, {jsonSchema: {type: 'string', minLength: 1}});
  const procedure = oc.meta({effect: 'read'}).errors({INVALID: {data: z.strictObject({reason: checked})}}).input(z.strictObject({value: checked})).output(checked);
  assert.throws(() => projectCLI(describeContract({check: procedure})), /represent|Custom/i);
  const directions = [];
  const options = {convert(schema, io) {
    directions.push(io);
    return z.toJSONSchema(schema, {io, unrepresentable: ({zodSchema}) => z.globalRegistry.get(zodSchema)?.jsonSchema ?? 'throw',
      override: ({jsonSchema}) => {delete jsonSchema.jsonSchema;}});
  }};
  const description = describeContract({check: procedure}, options);
  assert.deepEqual(description.diagnostics, []);
  assert.equal(projectCLI(description)[0].inputSchema.properties.value.type, 'string');
  assert.equal(description.operations[0].outputSchema.type, 'string');
  assert.equal(description.operations[0].errors[0].dataSchema.properties.reason.minLength, 1);
  assert.deepEqual(directions, ['input', 'output', 'output']);
});

test('converter failure remains an error diagnostic, never an empty-schema fallback', () => {
  const procedure = oc.input(z.strictObject({})).output(z.string());
  const description = describeContract({check: procedure}, {convert() {throw new Error('Unresolved owner schema');}});
  assert.equal(description.diagnostics.filter(item => item.severity === 'error').length, 2);
  assert.throws(() => projectCLI(description), /Unresolved owner schema/);

});
