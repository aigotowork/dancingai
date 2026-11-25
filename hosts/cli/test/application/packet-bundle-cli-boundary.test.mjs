import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import test, { after } from 'node:test';

const cli = resolve(process.env.PACKET_CLI_TEST_EXECUTABLE ?? fileURLToPath(import.meta.resolve('@dancingai/cli-host/cli')));
const { packetBundleOptions, resolvePacketBundleCommand } = await import(pathToFileURL(join(dirname(cli), 'packet-bundle.js')).href);
const samples = fileURLToPath(new URL('../../cli/examples/packet/v1/', import.meta.resolve('@icomment/sources')));
const processes = [];
const online = { ICOMMENT_CONFIG: '/missing/config.json', ICOMMENT_SESSION: '/missing/session.json', ICOMMENT_PACKET: 'ignored-online-packet', ICOMMENT_EXPORT_OUTPUT: '/missing/output', ICOMMENT_EXPORT_ALLOW_PARTIAL: 'invalid-online-value', ICOMMENT_EXPORT_PAGE_SIZE: '0' };

function execute(args, env = {}, script) {
  const clean = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('ICOMMENT_')));
  const result = spawnSync(process.execPath, script ? ['--input-type=module', '-e', script] : [cli, ...args], { encoding: 'utf8', timeout: 15000, env: { ...clean, NODE_NO_WARNINGS: '1', ...env } });
  if (result.error) throw result.error;
  let absent = false;
  try { process.kill(result.pid, 0); } catch (error) { absent = error.code === 'ESRCH'; }
  assert.equal(absent, true, `Child ${result.pid} must exit`);
  processes.push({ pid: result.pid, runtime: process.execPath, executable: cli, argv: args, probe: Boolean(script), exitCode: result.status, signal: result.signal, absent });
  return { ...result, json: () => JSON.parse(result.stdout.trim()) };
}

function guarded(args, env = {}, noSources = false) {
  const script = `import { registerHooks } from 'node:module';
    registerHooks({ resolve(specifier, context, next) {
      if (${noSources} && specifier.startsWith('@icomment/sources/cli')) throw Error('FORBIDDEN_SOURCES_LOAD');
      return next(specifier, context);
    }, load(url, context, next) {
      if (/\\/local\\/(runtime|plans|actions)\\.js$|\\/storage\\/|\\/application\\//.test(url)) throw Error('FORBIDDEN_ONLINE_LOAD: '+url);
      return next(url, context);
    }});
    const { main } = await import(${JSON.stringify(pathToFileURL(cli).href)});
    process.exitCode = await main(${JSON.stringify(args)});`;
  return execute(args, env, script);
}

function inputs(kind, args = [], env = {}) {
  const parsed = parseArgs({ args, tokens: true, options: { config: { type: 'string' }, session: { type: 'string' }, packet: { type: 'string' }, 'page-size': { type: 'string' }, ...packetBundleOptions } });
  return resolvePacketBundleCommand(kind, parsed.values, parsed.tokens.filter(token => token.kind === 'option').map(token => token.name), env);
}
const exportArgs = ['--config', '/config.json', '--session', '/init.json', '--packet', 'packet-1', '--output', '/new-bundle'];

test('presence resolution preserves typed defaults and explicit CLI precedence including false', () => {
  assert.deepEqual(inputs('export', exportArgs), { kind: 'export', configPath: '/config.json', sessionPath: '/init.json', request: { packetId: 'packet-1', outputDirectory: '/new-bundle', allowPartial: false, pageSize: 50, maxBytes: 67108864 } });
  const env = { ICOMMENT_CONFIG: '/env-config', ICOMMENT_SESSION: '/env-session', ICOMMENT_PACKET: 'env-packet', ICOMMENT_EXPORT_OUTPUT: '/env-output', ICOMMENT_EXPORT_ALLOW_PARTIAL: 'true', ICOMMENT_EXPORT_PAGE_SIZE: '2', ICOMMENT_PACKET_MAX_BYTES: '4096' };
  assert.equal(inputs('export', [], env).request.allowPartial, true);
  const result = inputs('export', [...exportArgs, '--no-allow-partial', '--page-size', '4', '--max-bytes', '8192'], env);
  assert.deepEqual(result.request, { packetId: 'packet-1', outputDirectory: '/new-bundle', allowPartial: false, pageSize: 4, maxBytes: 8192 });
  assert.equal(result.configPath, '/config.json');
  assert.equal(result.sessionPath, '/init.json');
  assert.equal(inputs('export', [...exportArgs, '--allow-partial'], { ICOMMENT_EXPORT_ALLOW_PARTIAL: 'invalid' }).request.allowPartial, true);
});

test('zero, empty, malformed, duplicate, unsupported and mutually exclusive values fail instead of falling back', () => {
  for (const args of [ ['--max-bytes', '0'], ['--max-bytes', '67108865'], ['--max-bytes='], ['--max-bytes', '1e3'], ['--page-size', '501'], ['--page-size', '-1'], ['--page-size', '0'], ['--allow-partial', '--no-allow-partial'], ['--allow-partial', '--allow-partial'], ['--output', '/duplicate'], ['--bundle', '/offline'], ['--allow-partial=false'] ]) assert.throws(() => inputs('export', [...exportArgs, ...args]));
  for (const [key, value] of Object.entries({ ICOMMENT_PACKET_MAX_BYTES: '', ICOMMENT_EXPORT_PAGE_SIZE: '0', ICOMMENT_EXPORT_ALLOW_PARTIAL: 'TRUE' })) assert.throws(() => inputs('export', exportArgs, { [key]: value }));
  for (const name of ['config', 'session', 'packet', 'output']) {
    const args = [...exportArgs]; args[args.indexOf(`--${name}`) + 1] = '';
    assert.throws(() => inputs('export', args, { ICOMMENT_CONFIG: '/fallback', ICOMMENT_SESSION: '/fallback', ICOMMENT_PACKET: 'fallback', ICOMMENT_EXPORT_OUTPUT: '/fallback' }));
  }
  assert.throws(() => inputs('inspect', ['--bundle', '/local', '--config', '/explicit']), /not applicable/);
  assert.throws(() => inputs('inspect', ['--bundle', '/local', '--session', '/explicit']), /not applicable/);
  assert.throws(() => inputs('inspect', ['--bundle', '/local', '--bundle', '/other']), /Duplicate/);
  assert.deepEqual(inputs('inspect', [], { ...online, ICOMMENT_PACKET_BUNDLE: '/local' }), { kind: 'inspect', request: { bundleDirectory: '/local', maxBytes: 67108864 } });
});

test('root and both new help paths run before Sources, configuration, plans and providers', () => {
  for (const args of [[], ['--help'], ['packet', 'export', '--help'], ['packet', 'inspect', '--help'], ['--config', '/missing', 'packet', 'export', '--session', '/missing', '--help'], ['packet', 'inspect', '--config', '/missing', '--max-bytes', '0', '--help']]) {
    const result = guarded(args, { ...online, ICOMMENT_PACKET_MAX_BYTES: 'invalid' }, true);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /^Usage: dancingai local\b/m);
    assert.match(result.stdout, /Examples:/);
    assert.match(result.stdout, /hosts\/cli\/docs\/local-cli\.md/);
    assert.equal(result.stderr, '');
  }
});

test('actual offline CLI consumes normal/partial/corrupt public samples with no online module loading', () => {
  for (const [sample, code, status] of [['normal', 0, 'complete'], ['gap', 2, 'partial'], ['corrupt', 1, 'corrupt']]) {
    const result = guarded(['packet', 'inspect', '--bundle', join(samples, sample)], online);
    assert.equal(result.status, code, result.stderr + result.stdout);
    assert.equal(result.json().status, status);
    assert.equal(result.json().domainWrites, 0);
  }
  const result = execute(['packet', 'inspect'], { ...online, ICOMMENT_PACKET_BUNDLE: join(samples, 'normal') });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.json().integrity, 'verified');
});

test('inapplicable selectors and malformed resolved values fail before helper or file access', () => {
  for (const args of [ ['packet', 'inspect', '--bundle', '/missing', '--config', '/missing'], ['--session', '/missing', 'packet', 'inspect', '--bundle', '/missing'], ['packet', 'inspect', '--bundle=', '--max-bytes', '0'], ['packet', 'export', ...exportArgs, '--page-size', '0'], ['packet', 'export', ...exportArgs, '--config', '/duplicate'] ]) {
    const result = guarded(args, online, true);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.doesNotMatch(result.stderr, /FORBIDDEN/);
  }
});

test('option values do not select another route and legacy commands do not gain ENV selectors', () => {
  for (const args of [['--config', 'packet', 'export', '--help'], ['packet', '--output', 'inspect', '--help']]) {
    const result = guarded(args, {}, true);
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /Unsupported command/);
    assert.doesNotMatch(result.stderr, /FORBIDDEN/);
    assert.equal(result.stdout, '');
  }
  const old = execute(['project'], online);
  assert.equal(old.status, 1);
  assert.match(old.stderr, /--config is required/);
  assert.equal(execute(['project', '--output', '/new'], online).status, 1);
});

function controlled({ code = 0, cleanup = 'ok', interrupt = false, throws = false, inspect = false, openFailure = false } = {}) {
  const report = inspect ? { status: code === 130 ? 'cancelled' : 'complete', integrity: code === 130 ? 'unverified' : 'verified', domainWrites: 0 } : { publicationStatus: code === 0 ? 'published-complete' : code === 2 ? 'published-partial' : 'not-published', integrity: code === 0 || code === 2 ? 'verified' : 'unverified', domainWrites: 0 };
  const runtime = `export async function readLocalConfiguration(){return {storage:{backend:"sqlite"},dataDir:"/controlled"}}; export function checkPlanConfiguration(){};
    export async function openHistoryPacketClient(){globalThis.opened=true; return ${openFailure ? '{ok:false,error:{code:"open-failed"}}' : `{ok:true,value:{client:{projectId:'p'},close:async()=>{await new Promise(r=>setTimeout(r,5));globalThis.closed=true;${cleanup === 'throw' ? 'throw Error("controlled cleanup")' : `return ${cleanup === 'fail' ? '{ok:false,error:{code:"close-failed"}}' : '{ok:true,value:undefined}'};`}}}}`}};`;
  const helpers = `async function run(request,context){if(!context.signal)throw Error('missing signal'); ${interrupt ? "process.emit('SIGINT');if(!context.signal.aborted)throw Error('signal not forwarded');" : ''} ${throws ? "throw Error('unexpected helper failure');" : `return {exitCode:${code},report:${JSON.stringify(report)}};`}}
    export const exportPacketBundle=run, inspectPacketBundle=run;`;
  const modules = { '../configuration.js': runtime, '../history-packet/index.js': runtime, './recovery.js': 'export async function readHistorySession(){return {scope:{projectId:"p"}}}', '@icomment/sources/cli/packet-bundle': helpers, '@icomment/sources/cli/packet-export': helpers };
  const args = inspect ? ['packet', 'inspect', '--bundle', '/controlled'] : ['packet', 'export', ...exportArgs];
  const script = `import assert from 'node:assert/strict'; import {registerHooks} from 'node:module';
    const modules=${JSON.stringify(modules)};
    registerHooks({resolve(s,c,next){if(Object.hasOwn(modules,s))return {url:'data:text/javascript,'+encodeURIComponent(modules[s]),shortCircuit:true};return next(s,c)}});
    const {main}=await import(${JSON.stringify(pathToFileURL(cli).href)});
    const before=process.listenerCount('SIGINT'); const code=await main(${JSON.stringify(args)});
    assert.equal(process.listenerCount('SIGINT'),before);
    assert.equal(Boolean(globalThis.opened),${!inspect});
    assert.equal(Boolean(globalThis.closed),${!inspect && !openFailure});
    process.exitCode=code;`;
  return { result: execute(args, {}, script), report };
}

test('structured helper results remain unchanged while close is awaited and cleanup changes only exit zero', () => {
  for (const code of [0, 1, 2, 130]) for (const cleanup of ['ok', 'fail', 'throw']) {
    const { result, report } = controlled({ code, cleanup });
    assert.equal(result.status, code === 0 && cleanup !== 'ok' ? 3 : code, result.stderr);
    assert.deepEqual(result.json(), report);
    if (cleanup === 'ok') assert.equal(result.stderr, ''); else assert.match(result.stderr, /cleanupError/);
  }
});

test('forwarded SIGINT preserves known publication, respects proven cancellation, and does not relabel thrown failures', () => {
  for (const code of [0, 2, 130]) {
    const { result, report } = controlled({ code, interrupt: true });
    assert.equal(result.status, code, result.stderr);
    assert.deepEqual(result.json(), report);
  }
  const unexpected = controlled({ interrupt: true, throws: true }).result;
  assert.equal(unexpected.status, 1);
  assert.match(unexpected.stderr, /unexpected helper failure/);
  const offline = controlled({ code: 130, inspect: true, interrupt: true }).result;
  assert.equal(offline.status, 130, offline.stderr);
  const unopened = controlled({ openFailure: true }).result;
  assert.equal(unopened.status, 1, unopened.stderr);
});

test('operating-system SIGINT reaches the actual public inspector and produces its cancellation report', { timeout: 15000 }, async () => {
  const original = import.meta.resolve('@icomment/sources/cli');
  const wrapper = `import * as actual from ${JSON.stringify(original)}; export const exportPacketBundle=actual.exportPacketBundle;
    export async function inspectPacketBundle(request,context){await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('OS SIGINT not received')),5000);context.signal.addEventListener('abort',()=>{clearTimeout(timer);resolve()},{once:true});process.stderr.write('packet-inspect-ready\\n')});return actual.inspectPacketBundle(request,context)}`;
  const args = ['packet', 'inspect', '--bundle', join(samples, 'normal')];
  const script = `import {registerHooks} from 'node:module';registerHooks({resolve(s,c,next){if(s==='@icomment/sources/cli/packet-bundle')return {url:'data:text/javascript,'+encodeURIComponent(${JSON.stringify(wrapper)}),shortCircuit:true};return next(s,c)}});
    const {main}=await import(${JSON.stringify(pathToFileURL(cli).href)});process.exitCode=await main(${JSON.stringify(args)});`;
  const result = await new Promise((fulfill, reject) => {
    const child = spawn(process.execPath, ['--input-type=module', '-e', script], { env: { ...process.env, NODE_NO_WARNINGS: '1' }, stdio: ['ignore', 'pipe', 'pipe'], timeout: 10000, killSignal: 'SIGKILL' });
    let stdout = '', stderr = '', sent = false;
    child.stdout.on('data', data => { stdout += data; });
    child.stderr.on('data', data => { stderr += data; if (!sent && stderr.includes('packet-inspect-ready\n')) { sent = true; child.kill('SIGINT'); } });
    child.on('error', reject);
    child.on('close', (code, signal) => {
      let absent = false;
      try { process.kill(child.pid, 0); } catch (error) { absent = error.code === 'ESRCH'; }
      processes.push({ pid: child.pid, runtime: process.execPath, executable: cli, argv: args, probe: 'actual public helper delayed until OS SIGINT; no result double', exitCode: code, signal, absent });
      fulfill({ code, stdout, stderr, sent, absent });
    });
  });
  assert.equal(result.sent, true); assert.equal(result.absent, true);
  assert.equal(result.code, 130, result.stderr + result.stdout);
  const report = JSON.parse(result.stdout);
  assert.equal(report.schemaVersion, 'icomment.cli-packet-inspect-report/1');
  assert.equal(report.status, 'cancelled'); assert.equal(report.integrity, 'unverified'); assert.equal(report.domainWrites, 0);
});

after(async () => {
  if (process.env.PACKET_CLI_RUN_DIR) await writeFile(join(process.env.PACKET_CLI_RUN_DIR, 'application-evidence.json'), JSON.stringify({ runtime: process.version, platform: process.platform, cli, evidenceKind: 'real CLI/filesystem checks plus explicitly controlled close/signal composition; not real-provider proof', processes }, null, 2) + '\n');
});
