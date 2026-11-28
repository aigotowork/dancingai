import {parseArgs} from 'node:util';
import {createReadStream} from 'node:fs';
import {cliFieldSchema} from '@dancingai/service-contract';

const hostOptions = {
  help: {type: 'boolean', short: 'h'}, connection: {type: 'string'}, endpoint: {type: 'string'},
  'connection-config': {type: 'string'}, origin: {type: 'string'}, space: {type: 'string'},
  project: {type: 'string'}, input: {type: 'string'}, 'token-env': {type: 'string'},
  'native-token-env': {type: 'string'}, 'client-origin': {type: 'string'},
};
const projectOptions = Object.fromEntries(['help', 'connection', 'endpoint', 'origin', 'connection-config', 'input', 'token-env']
  .map(key => [key, hostOptions[key]]));
const byteLimit = 20 * 1024 * 1024;
const forbidden = new Set(['__proto__', 'prototype', 'constructor']);

export async function writeOutput(stream, value) {
  if (stream.destroyed || stream.writableEnded) throw Object.assign(new Error('Output pipe closed'), {code: 'EPIPE'});
  if (typeof stream.once !== 'function') {await stream.write(value); return;}
  let failed, closed;
  try {
    await new Promise((resolveWrite, reject) => {
      failed = reject; closed = () => reject(Object.assign(new Error('Output pipe closed'), {code: 'EPIPE'}));
      stream.once('error', failed); stream.once('close', closed);
      stream.write(value, error => error ? reject(error) : resolveWrite());
    });
  } finally {if (failed) stream.removeListener('error', failed); if (closed) stream.removeListener('close', closed);}
}

/** Read only the explicitly selected input; never acquire a provider for help. */
export async function readJSONInput(spec, stdin = process.stdin) {
  if (spec === undefined) return {};
  let raw = spec;
  if (spec === '-' || spec.startsWith('@')) {
    const chunks = []; let size = 0;
    for await (const chunk of spec === '-' ? stdin : createReadStream(spec.slice(1))) {
      const bytes = Buffer.from(chunk); size += bytes.length;
      if (size > byteLimit) throw new TypeError('JSON input exceeds 20 MiB');
      chunks.push(bytes);
    }
    raw = new TextDecoder('utf-8', {fatal: true}).decode(Buffer.concat(chunks));
  } else if (Buffer.byteLength(raw) > byteLimit) throw new TypeError('JSON input exceeds 20 MiB');
  const value = JSON.parse(raw);
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('JSON input must be an object');
  return value;
}

function optionName(field) { return field.replace(/[A-Z]/g, letter => '-' + letter.toLowerCase()).replaceAll('.', '-'); }
function bindings(command) {
  const explicit = command.arguments ?? [];
  const fields = new Set([...Object.keys(command.inputSchema.properties ?? {}), ...explicit.map(argument => argument.field)]);
  return [...fields].map(field => {
    const declared = explicit.find(argument => argument.field === field);
    const name = declared?.name ?? optionName(field);
    const schema = cliFieldSchema(command.inputSchema, field);
    if (!schema) throw new TypeError('Unknown CLI input field ' + command.operationId + ':' + field);
    return {field, name: Object.hasOwn(hostOptions, name) ? 'arg-' + name : name,
      positional: declared?.positional === true, schema,
      description: declared?.description};
  });
}
function optionsFor(command) {
  return {...(command.options ?? {}), ...Object.fromEntries(bindings(command).filter(binding => !binding.positional).map(binding => [binding.name,
    {type: binding.schema.type === 'boolean' && binding.schema.$ref === undefined && binding.schema.allOf === undefined ? 'boolean' : 'string'}]))};
}
function setField(input, field, value) {
  const parts = field.split('.'); let target = input;
  if (parts.some(part => !part || forbidden.has(part))) throw new TypeError('Invalid argument field');
  for (const part of parts.slice(0, -1)) {
    if (!Object.hasOwn(target, part)) target[part] = {};
    if (!target[part] || typeof target[part] !== 'object' || Array.isArray(target[part])) throw new TypeError('Conflicting ' + field + ' arguments');
    target = target[part];
  }
  const key = parts.at(-1);
  if (Object.hasOwn(target, key) && JSON.stringify(target[key]) !== JSON.stringify(value)) throw new TypeError('Conflicting ' + field + ' arguments');
  Object.defineProperty(target, key, {value, enumerable: true, configurable: true, writable: true});
}
function envelopeInput(input, command) {
  if (!command.inputField) return input;
  const outer = command.inputSchema.properties ?? {};
  for (const key of Object.keys(input)) {
    if (Object.hasOwn(outer, key)) continue;
    setField(input, command.inputField + '.' + key, input[key]);
    delete input[key];
  }
  if (!Object.hasOwn(input, command.inputField)) setField(input, command.inputField, {});
  return input;
}
function argumentValue(value, schema, field) {
  if (value === undefined) return value;
  // A terminal reference/intersection is a valid JSON value boundary. The native
  // complete input validates it; this host does not dereference or rewrite it.
  if (schema.$ref !== undefined || schema.allOf !== undefined) return JSON.parse(value);
  const type = schema.type;
  if (type === 'string') return value;
  if (type === 'number' || type === 'integer') {
    if (typeof value !== 'string' || !value.trim() || !Number.isFinite(Number(value)) || type === 'integer' && !Number.isSafeInteger(Number(value))) throw new TypeError(field + ' must be a finite ' + type);
    return Number(value);
  }
  if (type === 'boolean') {
    if (value === true || value === 'true') return true;
    if (value === false || value === 'false') return false;
    throw new TypeError(field + ' must be true or false');
  }
  if (type === 'object' || type === 'array' || schema.anyOf || schema.oneOf || Array.isArray(type)) {
    // Values with several representations use explicit JSON; native contract validation is authoritative.
    return JSON.parse(value);
  }
  return value;
}

export function commandHelp(commands, executable = 'dancingai', prefix = [], profile) {
  const selected = commands.filter(command => prefix.every((part, index) => command.command[index] === part));
  const lines = profile === 'project' ? [
    `${executable} [--endpoint URL] [--connection-config FILE] [--input JSON|@FILE|-] COMMAND`,
    'Portable project Feedback and Context. Set DANCINGAI_ENDPOINT to the project URL and DANCINGAI_TOKEN to its token.',
    'Select a config with --connection-config FILE or DANCINGAI_CONNECTION_CONFIG. @FILE is also accepted.',
    'Use --token-env NAME to select another token variable or --connection remote to select remote mode explicitly.',
  ] : [`${executable} [--connection local|remote] [--connection-config FILE] [--input JSON|@FILE|-] COMMAND`,
    'JSON output. --endpoint / DANCINGAI_ENDPOINT selects a project endpoint, such as https://service.example/projects/my-project/.',
    'Credentials: --token-env NAME for Feedback and --native-token-env NAME for native Inspection.'];
  lines.push('Commands:', '  catalog  Contract-derived commands and input/output schemas.');
  for (const command of selected) {
    const args = bindings(command).filter(binding => binding.positional).map(binding => '[' + binding.field + ']');
    lines.push('  ' + [...command.command, ...args].join(' ') + (command.description ? '  ' + command.description : ''));
    if (prefix.length && command.command.length === prefix.length) {
      for (const binding of bindings(command).filter(binding => !binding.positional)) {
        const required = command.inputSchema.required?.includes(binding.field) ? 'required' : 'optional';
        lines.push('    --' + binding.name + ' ' + (binding.schema.type ?? 'JSON') + ' (' + required + ')' + (binding.description ?? binding.schema.description ? '  ' + (binding.description ?? binding.schema.description) : ''));
      }
      if (command.help) lines.push(command.help);
    }
  }
  lines.push('Writes are sent once. Domain refused/partial/unknown results retain their original meaning.');
  return lines.join('\n') + '\n';
}

/** Bind contract-derived commands to a borrowed official Client; composition owns admission/lifetime. */
export async function runContractCli(argv, {commands, openConnection, env = process.env, stdin = process.stdin, stdout = process.stdout,
  stderr = process.stderr, executable = 'dancingai', signal, profile} = {}) {
  const connectionFlags = profile === 'project' ? projectOptions : hostOptions;
  const initial = parseArgs({args: [...argv], allowPositionals: true, tokens: true, strict: false, options: connectionFlags});
  if (initial.positionals[0] === 'catalog' && !initial.values.help) {
    if (initial.positionals.length !== 1 || initial.tokens.some(token => token.kind === 'option')) throw new TypeError('catalog takes no arguments');
    await writeOutput(stdout, JSON.stringify(commands) + '\n'); return 0;
  }
  // Parse against each projected signature so identical option names can have
  // different types in different operations (e.g. directory as text or boolean).
  const matches = commands.flatMap(command => {
    const options = {...connectionFlags, ...optionsFor(command)};
    try {
      const parsed = parseArgs({args: [...argv], allowPositionals: true, tokens: true, strict: false, options});
      return command.command.every((part, index) => parsed.positionals[index] === part) ? [{command, parsed}] : [];
    } catch {return [];}
  }).sort((left, right) => right.command.command.length - left.command.command.length);
  const command = matches[0]?.command;
  if (initial.values.help || argv.length === 0) {
    await writeOutput(stdout, commandHelp(commands, executable, command?.command ?? initial.positionals, profile)); return 0;
  }
  if (!command) throw new TypeError('Unknown command');
  const selected = parseArgs({args: [...argv], allowPositionals: true, tokens: true, strict: true, options: {...connectionFlags, ...optionsFor(command)}});
  const seen = new Set();
  for (const token of selected.tokens) {
    if (token.kind !== 'option') continue;
    if (seen.has(token.name)) throw new TypeError('Duplicate --' + token.name);
    seen.add(token.name);
  }
  const fields = bindings(command), positional = fields.filter(binding => binding.positional);
  const operands = selected.positionals.slice(command.command.length);
  if (operands.length > positional.length) throw new TypeError('Too many command arguments');
  const input = envelopeInput(await readJSONInput(selected.values.input, stdin), command);
  for (const [index, binding] of positional.entries()) {
    if (operands[index] !== undefined) setField(input, binding.field, argumentValue(operands[index], binding.schema, binding.field));
  }
  for (const binding of fields.filter(binding => !binding.positional)) {
    if (selected.values[binding.name] !== undefined) setField(input, binding.field, argumentValue(selected.values[binding.name], binding.schema, binding.field));
  }
  signal?.throwIfAborted();
  const connection = await openConnection(selected.values, env);
  let completed, code = 0, failed = false;
  try {
    signal?.throwIfAborted();
    const prepared = connection.prepareInput ? await connection.prepareInput(command.path, input) : input;
    if (command.execute) {
      code = await command.execute({connection, input: prepared, values: selected.values, env, stdin, stdout, stderr, signal});
    } else {
      let operation = connection.client, parent;
      for (const part of command.path) {
        if (forbidden.has(part) || operation == null) throw new TypeError('Invalid contract operation path');
        parent = operation; operation = operation[part];
      }
      if (typeof operation !== 'function') throw new TypeError('Client does not implement ' + command.operationId);
      completed = await Reflect.apply(operation, parent, [prepared, signal ? {signal} : undefined]);
      await writeOutput(stdout, JSON.stringify(completed === undefined ? null : completed) + '\n');
    }
  } catch (error) {
    failed = true;
    if (completed !== undefined && error instanceof Error) error.completed = completed;
    throw error;
  }
  finally {
    try { await connection.close(); }
    catch (error) {
      await writeOutput(stderr, JSON.stringify({cleanupError: error instanceof Error ? error.message : String(error), ...(completed === undefined ? {} : {completed})}) + '\n');
      if (!failed) code = 3;
    }
  }
  return code;
}
