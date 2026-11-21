import assert from 'node:assert/strict';
import test from 'node:test';
import { oc, type as typeOnly } from '@orpc/contract';
import { z } from 'zod';
import { cliFieldSchema, describeContract, projectCLI } from '../dist/index.js';

test('native schema, errors and metadata drive the CLI projection', () => {
  const router = { feedback: { read: oc
    .meta({ effect: 'read', permissions: ['feedback:read'], cli: { command: ['feedback', 'show'], arguments: [{ field: 'id', positional: true }] } })
    .route({ method: 'GET', path: '/feedback/{id}', summary: 'Read feedback' })
    .errors({ NOT_FOUND: { status: 404, data: z.object({ id: z.string() }) } })
    .input(z.object({ id: z.string().min(1), limit: z.number().int().min(1).default(10) }))
    .output(z.object({ body: z.string(), complete: z.boolean().default(true) })),
  } };
  const description = describeContract(router);
  assert.deepEqual(description.diagnostics, []);
  const [operation] = description.operations;
  assert.equal(operation.id, 'feedback.read');
  assert.equal(operation.inputSchema.properties.id.minLength, 1);
  assert.equal(operation.inputSchema.required.includes('limit'), false);
  assert.equal(operation.outputSchema.required.includes('complete'), true);
  assert.equal(operation.errors[0].dataSchema.properties.id.type, 'string');
  assert.equal(operation.route.method, 'GET');
  const [command] = projectCLI(description);
  assert.deepEqual(command.command, ['feedback', 'show']);
  assert.deepEqual(command.path, ['feedback', 'read']);
  assert.equal(command.arguments[0].positional, true);
  assert.deepEqual(command.permissions, ['feedback:read']);
});

test('omitted input, exclusions and sorted operation traversal derive defaults', () => {
  const description = describeContract({
    z: oc.meta({ effect: 'write', cli: false }).output(z.object({ ok: z.boolean() })),
    a: oc.meta({ effect: 'read' }).output(z.object({ ok: z.boolean() })),
  });
  assert.deepEqual(description.operations.map(operation => operation.id), ['a', 'z']);
  assert.deepEqual(projectCLI(description).map(command => command.command), [['a']]);
  assert.deepEqual(projectCLI(description)[0].inputSchema, {type: 'object', properties: {}, additionalProperties: false});
});

test('custom refinements and explicit notes retain projection limitations', () => {
  const description = describeContract({ write: oc
    .meta({ effect: 'write', projectionNotes: [{ direction: 'input', path: 'count', message: 'Must be an allowed count for this account.' }] })
    .input(z.object({ count: z.number().min(1).refine(value => value % 3 === 0) }))
    .output(z.object({ saved: z.boolean() })),
  });
  assert.ok(description.diagnostics.some(item => item.code === 'custom-refinement'));
  assert.ok(description.diagnostics.some(item => item.code === 'projection-note'));
  assert.equal(description.operations[0].inputSchema.properties.count.minimum, 1);
});

test('literal dots in existing Inspection method keys preserve native client paths', () => {
  const description = describeContract({ inspection: { 'server.list_sessions': oc.meta({ effect: 'read' }).input(z.object({})).output(z.object({})) } });
  assert.deepEqual(description.diagnostics, []);
  assert.deepEqual(projectCLI(description)[0].path, ['inspection', 'server.list_sessions']);
  const collision = describeContract({ 'a.b': oc.output(z.object({})), a: { b: oc.output(z.object({})) } });
  assert.ok(collision.diagnostics.some(item => item.code === 'operation-id-collision'));
});

test('unrepresentable results and type-only schemas fail explicitly', () => {
  const description = describeContract({
    transform: oc.meta({ effect: 'read' }).input(z.object({})).output(z.string().transform(value => value.length)),
    typeOnly: oc.meta({ effect: 'read' }).input(typeOnly()).output(z.object({})),
    undefinedParams: oc.meta({ effect: 'read' }).input(z.object({ params: z.undefined() })).output(z.object({})),
  });
  assert.ok(description.diagnostics.some(item => item.code === 'unrepresentable-schema' && item.location === 'output'));
  assert.ok(description.diagnostics.some(item => item.code === 'unsupported-schema' && item.location === 'input'));
  assert.ok(description.diagnostics.some(item => item.operationId === 'undefinedParams' && item.code === 'unrepresentable-schema' && item.location === 'input'));
  assert.equal(description.operations.find(operation => operation.id === 'transform').outputSchema, undefined);
  assert.throws(() => projectCLI(description), /JSON Schema|Zod 4/);
});

test('no-parameter native methods project omitted params without inventing wire values', () => {
  const description = describeContract({ inspection: { 'server.list_sessions': oc
    .meta({ effect: 'read', cli: { command: ['runtime', 'sessions'] } })
    .input(z.strictObject({}))
    .output(z.object({ sessions: z.array(z.object({ id: z.string() })) })),
  } });
  assert.deepEqual(description.diagnostics, []);
  assert.equal(projectCLI(description)[0].inputField, undefined);
});

test('CLI name collisions and nonexistent fields fail', () => {
  const input = z.object({ id: z.string() });
  const output = z.object({ ok: z.boolean() });
  const collision = describeContract({
    one: oc.meta({ effect: 'read', cli: { command: ['same'] } }).input(input).output(output),
    two: oc.meta({ effect: 'read', cli: { command: ['same'] } }).input(input).output(output),
  });
  assert.throws(() => projectCLI(collision), /Duplicate CLI command/);
  assert.throws(() => projectCLI(describeContract({ bad: oc.meta({ effect: 'read', cli: { arguments: [{ field: 'missing' }] } }).input(input).output(output) })), /Unknown CLI input field/);
});

test('nested CLI positional fields preserve canonical Inspection envelopes', () => {
  const description = describeContract({ inspection: { state: oc
    .meta({ effect: 'read', cli: { inputField: 'params', arguments: [{ field: 'params.componentId', positional: true }] } })
    .input(z.object({ sessionId: z.string().optional(), params: z.object({ componentId: z.string() }) }))
    .output(z.object({ value: z.unknown() })),
  } });
  assert.equal(projectCLI(description)[0].arguments[0].field, 'params.componentId');
  assert.equal(projectCLI(description)[0].inputField, 'params');
  assert.throws(() => projectCLI(describeContract({ bad: oc.meta({ cli: { inputField: 'id' } }).input(z.object({ id: z.string() })) })), /existing object field/);
});


test('CLI object unions retain strict native branches and branch-specific argument constraints', () => {
  const params = z.union([
    z.strictObject({kind: z.literal('inventory'), technical: z.boolean().optional()}),
    z.strictObject({kind: z.literal('summary'), componentId: z.string().min(1)}),
    z.strictObject({kind: z.literal('detail'), componentId: z.string().min(1)}),
  ]);
  const input = z.strictObject({sessionId: z.string(), params});
  const description = describeContract({exploration: oc
    .meta({effect: 'read', cli: {inputField: 'params', arguments: [{field: 'params.componentId', positional: true}]}})
    .input(input).output(z.object({})),
  });
  const before = structuredClone(description.operations[0].inputSchema);
  const [command] = projectCLI(description);
  assert.deepEqual(command.inputSchema, before);
  assert.equal(command.inputField, 'params');
  assert.equal(command.inputSchema.properties.params.anyOf.length, 3);
  assert.ok(command.inputSchema.properties.params.anyOf.every(branch => branch.additionalProperties === false));
  const component = cliFieldSchema(command.inputSchema, 'params.componentId');
  assert.equal(component.type, 'string');
  assert.equal(component.anyOf.length, 2);
  assert.ok(component.anyOf.every(branch => branch.minLength === 1));
  assert.equal(cliFieldSchema(command.inputSchema, 'params.technical').type, 'boolean');
  assert.equal(cliFieldSchema(command.inputSchema, 'params.missing'), undefined);
  assert.equal(input.safeParse({sessionId: 'original', params: {kind: 'inventory'}}).success, true);
  assert.equal(input.safeParse({sessionId: 'original', params: {kind: 'detail', componentId: 'original'}}).success, true);
  assert.equal(input.safeParse({sessionId: 'original', params: {kind: 'inventory', componentId: 'injected'}}).success, false);
  assert.equal(input.safeParse({sessionId: 'original', params: {kind: 'summary', componentId: ''}}).success, false);
});

test('CLI oneOf field views preserve overlapping values and ambiguous scalar types', () => {
  const inputSchema = {type: 'object', properties: {params: {oneOf: [
    {type: 'object', properties: {kind: {const: 'one', type: 'string'}, count: {type: 'integer', minimum: 1}, value: {type: 'string', minLength: 1}}, additionalProperties: false},
    {type: 'object', properties: {kind: {const: 'two', type: 'string'}, count: {type: 'integer', maximum: 10}, value: {type: 'integer'}}, additionalProperties: false},
  ]}}};
  const description = describeContract({union: oc.meta({effect: 'read', cli: {inputField: 'params'}}).input(z.object({params: z.object({})}))});
  description.operations[0].inputSchema = inputSchema;
  const [command] = projectCLI(description);
  const count = cliFieldSchema(command.inputSchema, 'params.count');
  assert.equal(count.type, 'integer');
  assert.deepEqual(count.anyOf, [{type: 'integer', minimum: 1}, {type: 'integer', maximum: 10}]);
  assert.equal(count.oneOf, undefined);
  const value = cliFieldSchema(command.inputSchema, 'params.value');
  assert.equal(value.type, undefined);
  assert.deepEqual(value.anyOf, [{type: 'string', minLength: 1}, {type: 'integer'}]);
  assert.equal(command.inputSchema, inputSchema);
});

test('CLI rejects non-object union destinations and unsupported reference/intersection lookups', () => {
  for (const params of [z.union([z.strictObject({id: z.string()}), z.string()]), z.union([z.strictObject({id: z.string()}), z.null()])]) {
    assert.throws(() => projectCLI(describeContract({mixed: oc.meta({effect: 'read', cli: {inputField: 'params'}}).input(z.object({params}))})), /existing object field/);
  }
  for (const params of [{$ref: '#/$defs/params'}, {allOf: [{type: 'object'}]}]) {
    const schema = {type: 'object', properties: {params}};
    assert.throws(() => cliFieldSchema(schema, 'params.id'), /Unsupported CLI schema lookup.*\$ref and allOf/);
    const description = describeContract({unsupported: oc.meta({effect: 'read', cli: {inputField: 'params'}}).input(z.object({params: z.object({})}))});
    description.operations[0].inputSchema = schema;
    assert.throws(() => projectCLI(description), /Unsupported CLI schema lookup/);
  }
});

test('CLI retains complete recursive reference and intersection leaves without traversing them', () => {
  const response = {$ref: '#/$defs/json', description: 'Complete original response'};
  const constrained = {allOf: [{$ref: '#/$defs/json'}, {type: 'object', required: ['message']}]};
  const inputSchema = {type: 'object', properties: {response, constrained}, $defs: {json: {anyOf: [
    {type: 'null'}, {type: 'string'}, {type: 'array', items: {$ref: '#/$defs/json'}},
    {type: 'object', additionalProperties: {$ref: '#/$defs/json'}},
  ]}}};
  const original = structuredClone(inputSchema);
  assert.equal(cliFieldSchema(inputSchema, 'response'), response);
  assert.equal(cliFieldSchema(inputSchema, 'constrained'), constrained);
  assert.throws(() => cliFieldSchema(inputSchema, 'response.message'), /Unsupported CLI schema lookup/);
  assert.throws(() => cliFieldSchema(inputSchema, 'constrained.message'), /Unsupported CLI schema lookup/);
  const description = describeContract({response: oc
    .meta({effect: 'write', cli: {arguments: [{field: 'response'}]}})
    .input(z.object({response: z.json()})).output(z.object({})),
  });
  description.operations[0].inputSchema = inputSchema;
  const [command] = projectCLI(description);
  assert.equal(command.inputSchema, inputSchema);
  assert.equal(cliFieldSchema(command.inputSchema, 'response'), response);
  assert.deepEqual(command.inputSchema, original);
});

test('native recursive JSON operation leaves remain available alongside unrelated commands', () => {
  const responseInput = z.strictObject({response: z.json()});
  const description = describeContract({
    discover: oc.meta({effect: 'read'}).input(z.strictObject({})).output(z.object({})),
    shareResponses: {response: oc.meta({effect: 'write', cli: {arguments: [{field: 'response'}]}}).input(responseInput).output(z.object({}))},
  });
  const commands = projectCLI(description);
  assert.equal(commands.length, 2);
  const command = commands.find(item => item.operationId === 'shareResponses.response');
  assert.equal(cliFieldSchema(command.inputSchema, 'response'), command.inputSchema.properties.response);
  assert.equal(responseInput.safeParse({response: {nested: [{message: 'Original', values: [true, null, 3]}]}}).success, true);
  assert.equal(responseInput.safeParse({response: {invalid: () => 'not JSON'}}).success, false);
});
