import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, rm, writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Readable, Writable} from 'node:stream';
import {runContractCli} from '../src/command.mjs';
import {connectionOptions} from '../src/connection.mjs';

const invoke = {
  operationId: 'inspection.component.invoke_operation', path: ['inspection', 'component.invoke_operation'],
  command: ['runtime', 'invoke'], description: 'Invoke a discovered operation once.', effect: 'write', permissions: [],
  inputField: 'params', arguments: [{field: 'sessionId', positional: true}, {field: 'params.componentId', positional: true}],
  inputSchema: {type: 'object', properties: {sessionId: {type: 'string'}, params: {type: 'object', properties: {
    componentId: {type: 'string'}, operationId: {type: 'string'}, confirmed: {type: 'boolean'}, args: {type: 'array'},
  }}}},
};
const read = {operationId: 'feedback.read', path: ['feedback', 'read'], command: ['feedback', 'read'],
  description: 'Read feedback.', effect: 'read', permissions: [], arguments: [{field: 'id', positional: true}],
  inputSchema: {type: 'object', properties: {id: {type: 'string'}, limit: {type: 'integer'}, recursive: {type: 'boolean'}}}};
const commands = [invoke, read];
function sink() {let text = ''; return {write(value) {text += value;}, get text() {return text;}};}

test('help and catalog do not read input, configure connections or acquire providers', async () => {
  const stdin = {async *[Symbol.asyncIterator]() {throw new Error('stdin must stay unread');}};
  const openConnection = async () => {throw new Error('must remain offline');};
  const stdout = sink();
  assert.equal(await runContractCli(['--help', '--input', '-', 'runtime', 'invoke'], {commands, stdin, stdout, openConnection}), 0);
  assert.match(stdout.text, /runtime invoke/);
  const catalog = sink();
  await runContractCli(['catalog'], {commands, stdout: catalog, openConnection});
  assert.deepEqual(JSON.parse(catalog.text), commands);
});

test('same command uses only connection configuration to select local or remote', async () => {
  for (const mode of ['local', 'remote']) {
    let calls = 0, closed = false;
    const stdout = sink();
    const code = await runContractCli(['--connection', mode, '--input', '-', 'runtime', 'invoke', 'session', 'component'], {
      commands, stdout, env: {}, stdin: Readable.from(['{"operationId":"increment","args":[2],"confirmed":false}']),
      openConnection: async values => {
        assert.equal(values.connection, mode);
        return {client: {inspection: {'component.invoke_operation': async input => {
          calls++; assert.deepEqual(input, {sessionId: 'session', params: {componentId: 'component', operationId: 'increment', args: [2], confirmed: false}});
          return {state: 'unknown', originalRequest: input};
        }}}, close: async () => {closed = true;}};
      },
    });
    assert.equal(code, 0); assert.equal(calls, 1); assert.equal(closed, true);
    assert.equal(JSON.parse(stdout.text).state, 'unknown');
  }
});

test('input conflicts, extra operands and duplicate flags fail before acquiring a connection', async () => {
  let opens = 0;
  const openConnection = async () => {opens++; throw new Error('not reached');};
  for (const argv of [
    ['feedback', 'read', 'one', 'extra'], ['feedback', 'read', 'one', '--limit', '1.5'],
    ['feedback', 'read', 'one', '--limit', '1', '--limit', '2'],
    ['feedback', 'read', 'one', '--input', '{"id":"two"}'],
    ['runtime', 'invoke', 'session', 'component', '--input', '{"componentId":"other","params":{"componentId":"original"}}'],
  ]) await assert.rejects(runContractCli(argv, {commands, openConnection}));
  assert.equal(opens, 0);
});

test('schema options retain numeric and boolean values; admission preparation is borrowed', async () => {
  let closed = false;
  await runContractCli(['feedback', 'read', 'record', '--limit', '3', '--recursive'], {commands, stdout: sink(),
    openConnection: async () => ({
      prepareInput: async (path, input) => {assert.deepEqual(path, ['feedback', 'read']); return {...input, spaceId: 'admitted'};},
      client: {feedback: {read: async input => {assert.deepEqual(input, {id: 'record', limit: 3, recursive: true, spaceId: 'admitted'}); return input;}}},
      close: async () => {closed = true;},
    }),
  });
  assert.equal(closed, true);
});

test('failed writes run once and close failure preserves a known completed result', async () => {
  let calls = 0, closes = 0;
  await assert.rejects(runContractCli(['runtime', 'invoke', 'session', 'component'], {commands, stdout: sink(),
    openConnection: async () => ({client: {inspection: {'component.invoke_operation': async () => {calls++; throw new Error('lost response');}}}, close: async () => {closes++;}}),
  }), /lost response/);
  assert.equal(calls, 1); assert.equal(closes, 1);
  const stdout = sink(), stderr = sink();
  assert.equal(await runContractCli(['feedback', 'read', 'id'], {commands, stdout, stderr,
    openConnection: async () => ({client: {feedback: {read: async () => ({state: 'saved'})}}, close: async () => {throw new Error('close failed');}}),
  }), 3);
  assert.deepEqual(JSON.parse(stdout.text), {state: 'saved'});
  assert.equal(JSON.parse(stderr.text).completed.state, 'saved');
});

test('remote configuration skips local workspace acquisition and never mixes connection modes', async () => {
  const local = async () => {throw new Error('must not read local workspace');};
  const config = await connectionOptions({connection: 'remote', origin: 'https://central.example'}, {}, local);
  assert.equal(config.mode, 'remote');
  assert.equal(config.projectId, undefined);
  await assert.rejects(connectionOptions({connection: 'local', origin: 'https://central.example'}, {}, local), /requires a remote/);
});

test('legacy feedback variables require an explicit credential selection and never choose the endpoint', async () => {
  const legacy = {FEEDBACK_ENDPOINT: 'https://unused.example/', FEEDBACK_TOKEN: 'legacy-value'};
  await assert.rejects(connectionOptions({}, legacy), /Select --connection local/);
  const endpoint = 'https://central.example/team/';
  assert.deepEqual(await connectionOptions({endpoint}, legacy), {mode: 'remote', endpoint});
  assert.deepEqual(await connectionOptions({endpoint, 'token-env': 'FEEDBACK_TOKEN'}, {...legacy, DANCINGAI_TOKEN: 'other-value'}),
    {mode: 'remote', endpoint, token: legacy.FEEDBACK_TOKEN});
});

test('an explicit config selects the target ahead of env and below explicit address flags', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'dancingai-connection-'));
  t.after(() => rm(dir, {recursive:true, force:true}));
  const path = join(dir, 'connection with spaces.json');
  const endpoint = 'https://config.example/projects/demo/';
  const origin = 'https://env.example/';
  await writeFile(path, JSON.stringify({endpoint, projectId:'demo', tokenEnv:'DEMO_TOKEN'}));
  const env = {DANCINGAI_ORIGIN:origin, DANCINGAI_PROJECT:'env', DANCINGAI_TOKEN:'default', DEMO_TOKEN:'selected'};
  for (const source of [path, '@' + path]) {
    assert.deepEqual(await connectionOptions({'connection-config':source}, env),
      {mode:'remote', endpoint, projectId:'demo', token:'selected'});
    assert.deepEqual(await connectionOptions({}, {...env, DANCINGAI_CONNECTION_CONFIG:source}),
      {mode:'remote', origin, projectId:'env', token:'selected'});
  }
  const explicit = {'connection-config':path, origin:'https://flag.example/', project:'flag', 'token-env':'OTHER_TOKEN'};
  assert.deepEqual(await connectionOptions(explicit, {...env, OTHER_TOKEN:'override'}),
    {mode:'remote', origin:explicit.origin, projectId:'flag', token:'override'});
  await assert.rejects(connectionOptions({...explicit, endpoint}, env), /not both/);
  await assert.rejects(connectionOptions({'connection-config':path}, {...env, DEMO_TOKEN:''}),
    {code:'missing-project-token', message:/DEMO_TOKEN/});
  await assert.rejects(connectionOptions({'connection-config':'@'}, env), /requires FILE/);
  await assert.rejects(connectionOptions({'connection-config':join(dir, 'missing.json')}, env), {code:'ENOENT'});
});

test('a field name can be text in one operation and boolean in another', async () => {
  const operations = ['string', 'boolean'].map(type => ({...read, path: ['feedback', type], command: ['feedback', type], arguments: [],
    inputSchema: {type: 'object', properties: {directory: {type}}}}));
  await runContractCli(['--directory', 'research', 'feedback', 'string'], {commands: operations, stdout: sink(),
    openConnection: async () => ({client: {feedback: {string: async input => {assert.deepEqual(input, {directory: 'research'}); return input;}}}, close: async () => {}}),
  });
});

test('an asynchronous output failure retains the known result and still closes the connection', async () => {
  let closed = false;
  const stdout = new Writable({write(_chunk, _encoding, callback) {callback(new Error('broken output'));}});
  await assert.rejects(runContractCli(['feedback', 'read', 'id'], {commands, stdout,
    openConnection: async () => ({client: {feedback: {read: async () => ({state: 'saved'})}}, close: async () => {closed = true;}}),
  }), error => error.message === 'broken output' && error.completed.state === 'saved');
  assert.equal(closed, true);
});

test('object unions retain scalar field parsing and the original envelope schema', async () => {
  for (const combinator of ['anyOf', 'oneOf']) {
    const descriptor = {...invoke, command: ['runtime', 'explore'],
      arguments: [{field: 'sessionId', positional: true}, {field: 'params.offset', positional: true},
        {field: 'params.label'}, {field: 'params.recursive'}, {field: 'params.selection'}],
      inputSchema: {type: 'object', properties: {sessionId: {type: 'string'}, params: {[combinator]: [
        {type: 'object', properties: {mode: {type: 'string', const: 'inventory'}, offset: {type: 'integer', minimum: 0},
          label: {type: 'string', minLength: 1}, recursive: {type: 'boolean'}, selection: {type: 'string'}}, additionalProperties: false},
        {type: 'object', properties: {mode: {type: 'string', const: 'detail'}, offset: {type: 'integer', minimum: 10},
          label: {type: 'string', pattern: '^detail'}, recursive: {type: 'boolean'}, selection: {type: 'integer'}}, additionalProperties: false},
      ]}}},
    };
    const originalSchema = structuredClone(descriptor.inputSchema);
    await runContractCli(['runtime', 'explore', 'session', '12', '--params-label', 'detail row', '--params-recursive',
      '--params-selection', '"selected"', '--input', '{"mode":"inventory"}'], {
      commands: [descriptor], stdout: sink(), openConnection: async () => ({
        client: {inspection: {'component.invoke_operation': async input => {
          assert.deepEqual(input, {sessionId: 'session', params: {mode: 'inventory', offset: 12, label: 'detail row', recursive: true, selection: 'selected'}});
          return input;
        }}}, close: async () => {},
      }),
    });
    assert.deepEqual(descriptor.inputSchema, originalSchema);
    await assert.rejects(runContractCli(['runtime', 'explore', 'session', '12', '--params-selection', 'unquoted'], {
      commands: [descriptor], openConnection: async () => {throw new Error('must not acquire a connection');},
    }), SyntaxError);
  }
});

test('recursive JSON leaves do not block unrelated commands and parse as explicit JSON', async () => {
  for (const schema of [{$ref: '#/$defs/json'}, {allOf: [{$ref: '#/$defs/json'}, {type: 'object'}]}]) {
    const descriptor = {...read, path: ['feedback', 'preview'], command: ['feedback', 'preview'], arguments: [],
      inputSchema: {type: 'object', properties: {response: schema}, $defs: {json: {anyOf: [
        {type: 'null'}, {type: 'boolean'}, {type: 'number'}, {type: 'string'},
        {type: 'array', items: {$ref: '#/$defs/json'}}, {type: 'object', additionalProperties: {$ref: '#/$defs/json'}},
      ]}}}};
    const discover = {...read, path: ['discover'], command: ['discover'], arguments: [], inputSchema: {type: 'object', properties: {}}};
    const sessions = {...discover, path: ['sessions'], command: ['runtime', 'sessions']};
    const commands = [descriptor, discover, sessions];
    for (const argv of [['discover'], ['runtime', 'sessions']]) {
      let calls = 0;
      await runContractCli(argv, {commands, stdout: sink(), openConnection: async () => ({
        client: {discover: async () => {calls++; return {server: {id: 'selected'}};}, sessions: async () => {calls++; return []; }},
        close: async () => {},
      })});
      assert.equal(calls, 1);
    }
    const response = {replies: [{content: 'original', material: [1, null, true]}]};
    await runContractCli(['feedback', 'preview', '--response', JSON.stringify(response)], {
      commands, stdout: sink(), openConnection: async () => ({
        client: {feedback: {preview: async input => {assert.deepEqual(input.response, response); return input;}}}, close: async () => {},
      }),
    });
    await assert.rejects(runContractCli(['feedback', 'preview', '--response', '{malformed'], {
      commands, openConnection: async () => {throw new Error('must not acquire a connection');},
    }), SyntaxError);
    const traversed = {...descriptor, arguments: [{field: 'response.child'}]};
    await assert.rejects(runContractCli(['feedback', 'preview'], {
      commands: [traversed], openConnection: async () => {throw new Error('must not acquire a connection');},
    }), /Unsupported CLI schema lookup/);
  }
});

test('intersections encountered during dotted traversal retain explicit diagnostics', async () => {
  const descriptor = {...read, arguments: [{field: 'id.child', positional: true}],
    inputSchema: {type: 'object', properties: {id: {allOf: [{type: 'object', properties: {child: {type: 'string'}}}]}}}};
  await assert.rejects(runContractCli(['feedback', 'read', 'record'], {
      commands: [descriptor], openConnection: async () => {throw new Error('must not acquire a connection');},
  }), /Unsupported CLI schema lookup/);
});

test('a terminal boolean intersection consumes an explicit JSON value', async () => {
  const descriptor = {...read, arguments: [], inputSchema: {type: 'object', properties: {
    confirmed: {type: 'boolean', allOf: [{const: false}]},
  }}};
  await runContractCli(['feedback', 'read', '--confirmed', 'false'], {
    commands: [descriptor], stdout: sink(), openConnection: async () => ({
      client: {feedback: {read: async input => {assert.deepEqual(input, {confirmed: false}); return input;}}}, close: async () => {},
    }),
  });
});
