#!/usr/bin/env node
import {parseArgs} from 'node:util';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {StringDecoder} from 'node:string_decoder';
import {openRemoteApiClient} from '@dancingai/api/sdk';
import {parseServiceEndpoint} from '@dancingai/api/service';
import {apiContract} from '@dancingai/api/contract';
import {openPageConsumer} from './consumer.mjs';

const help = 'node bot.mjs --endpoint URL --space ID --adapter ./my-adapter.mjs [--stdin] [--once] [--input JSON]\n' +
  'SDK watch is the default. --stdin accepts dancingai feedback watch JSONL and uses the same public detail Client.\n' +
  '--once consumes at most one page. DANCINGAI_TOKEN authenticates Feedback only.\n';

// Pull only when the current page has finished. No readline event queue drains
// the producer while a dispatch is pending. The caller retains its input stream.
async function* jsonLines(input, signal) {
  const decoder = new StringDecoder('utf8'); let pending = '';
  while (!signal.aborted) {
    const newline = pending.indexOf('\n');
    if (newline >= 0) {
      const line = pending.slice(0, newline); pending = pending.slice(newline + 1);
      if (Buffer.byteLength(line) > 20 * 1024 * 1024) throw new Error('JSONL line exceeds the example 20 MiB input budget');
      yield line; continue;
    }
    if (Buffer.byteLength(pending) > 20 * 1024 * 1024) throw new Error('JSONL line exceeds the example 20 MiB input budget');
    const chunk = input.read();
    if (chunk !== null) {pending += decoder.write(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)); continue;}
    if (input.readableEnded) {pending += decoder.end(); if (pending.trim()) yield pending; return;}
    if (input.destroyed) throw input.errored ?? new Error('JSONL input closed before EOF');
    await new Promise((yes, no) => {
      const finish = error => {
        input.removeListener('readable', ready); input.removeListener('end', ready); input.removeListener('close', ready); input.removeListener('error', failed);
        signal.removeEventListener('abort', ready); error ? no(error) : yes();
      };
      const ready = () => finish(), failed = error => finish(error);
      input.once('readable', ready); input.once('end', ready); input.once('close', ready); input.once('error', failed);
      signal.addEventListener('abort', ready, {once: true});
      if (signal.aborted || input.readableEnded || input.readableLength) ready();
    });
  }
}

/** Caller owns signals/streams. Importing this module starts no connection. */
export async function runBot(argv, {env = process.env, stdin = process.stdin, stdout = process.stdout, stderr = process.stderr, signal} = {}) {
  const {values, positionals} = parseArgs({args: argv, allowPositionals: true, options: {
    endpoint: {type: 'string'}, space: {type: 'string'}, adapter: {type: 'string'}, input: {type: 'string'},
    stdin: {type: 'boolean'}, once: {type: 'boolean'}, help: {type: 'boolean'},
  }});
  const write = async (stream, value) => {
    const failed = () => {}; stream.on('error', failed);
    try {await new Promise((yes, no) => {stream.write(value, error => error ? no(error) : yes());});}
    finally {stream.removeListener('error', failed);}
  };
  if (values.help) {await write(stdout, help); return 0;}
  if (positionals.length || !values.endpoint || !values.space || !values.adapter) throw new TypeError(help);
  const endpoint = parseServiceEndpoint(values.endpoint).url;
  const input = apiContract.portable.feedback.observeCurrent['~orpc'].inputSchema.parse({spaceId: values.space, ...JSON.parse(values.input ?? '{}')});
  if (input.spaceId !== values.space) throw new TypeError('Input space conflicts with --space');
  const adapter = await import(pathToFileURL(resolve(values.adapter)).href);
  const stop = new AbortController(), combined = signal ? AbortSignal.any([signal, stop.signal]) : stop.signal;
  const connection = await openRemoteApiClient({endpoint, spaceId: values.space, ...(env.DANCINGAI_TOKEN ? {token: env.DANCINGAI_TOKEN} : {})});
  let watch;
  try {
    const consumer = await openPageConsumer({client: connection.client, endpoint, spaceId: values.space, selection: input.selection, adapter, signal: combined, verifyBinding: Boolean(values.stdin),
      onEvent: value => write(stdout, JSON.stringify(value) + '\n')});
    const consume = async page => {await consumer.consumePage(page); if (values.once) stop.abort();};
    if (values.stdin) {
      for await (const line of jsonLines(stdin, combined)) {
        if (combined.aborted) break;
        if (!line.trim()) continue;
        await consume(JSON.parse(line));
        if (combined.aborted) break;
      }
    } else {
      const {watchCurrentFeedback} = await import('@dancingai/api/sdk/watch');
      watch = watchCurrentFeedback({client: connection.client, input, signal: combined, onPage: consume,
        onDiagnostic: diagnostic => write(stderr, JSON.stringify(diagnostic.kind === 'transport-error'
          ? {kind: diagnostic.kind, code: diagnostic.error?.code ?? 'READ_FAILED'} : diagnostic) + '\n')});
      await watch.done;
    }
    return signal?.aborted ? 130 : 0;
  } catch (error) {
    if (combined.aborted && error?.code !== 'DISPATCH_UNKNOWN') return signal?.aborted ? 130 : 0;
    throw error;
  } finally {
    stop.abort();
    await watch?.close().catch(() => {});
    await connection.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const stop = new AbortController(), interrupt = () => stop.abort();
  process.once('SIGINT', interrupt); process.once('SIGTERM', interrupt);
  runBot(process.argv.slice(2), {signal: stop.signal}).then(code => {process.exitCode = code;}).catch(error => {
    process.stderr.write(JSON.stringify({code: error?.code ?? 'BOT_FAILED', error: error.message, ...(error?.key ? {key: error.key} : {})}) + '\n');
    process.exitCode = error?.code === 'EPIPE' ? 141 : 1;
  }).finally(() => {process.removeListener('SIGINT', interrupt); process.removeListener('SIGTERM', interrupt);});
}
