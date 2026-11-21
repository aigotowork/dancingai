/** @aiPurpose Own watched builds and restart only the server whose loaded modules changed. */
import {fork} from 'node:child_process';
import {watch} from 'chokidar';
import {stat, readdir} from 'node:fs/promises';
import {once} from 'node:events';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {order, acquireBuildLock, run} from './build.mjs';
import {repository, packageInputs, generatedInput, recoverPublication} from './dev-build.mjs';

async function terminate(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  const exited = once(child, 'exit'); child.kill('SIGTERM');
  const timeout = setTimeout(() => child.kill('SIGKILL'), 10000); timeout.unref();
  try {await exited;} finally {clearTimeout(timeout);}
}
/** @aiUsage Start once per checkout; close waits for owned children and releases this session's lock. */
export async function startDevelopment({root = repository, names = order, application = 'playground', serverEntry = fileURLToPath(new URL('./dev-server.mjs', import.meta.url)), log = console.log} = {}) {
  const release = await acquireBuildLock(root), targets = [], loaded = new Set();
  let watcher, polling = ['1', 'true'].includes(process.env.CHOKIDAR_USEPOLLING);
  let server, builder, timer, building, closing, prepared = false, restart = false;
  let pending = new Set(), failed = new Set(), pendingPaths = new Set();
  function send(message) {if (server?.connected) server.send(message);}
  function schedule(name, path) {pending.add(name); if (path) pendingPaths.add(path); clearTimeout(timer); timer = setTimeout(() => {void pump();}, 250);}
  async function startServer() {
    loaded.clear();
    server = fork(serverEntry, [], {cwd: root, env: {...process.env, DANCINGAI_DEV_ROOT: root, DANCINGAI_DEV_APPLICATION: application, ...(polling ? {CHOKIDAR_USEPOLLING: '1'} : {})}, stdio: ['ignore', 'inherit', 'inherit', 'ipc']});
    const child = server;
    const ready = new Promise((resolve, reject) => {
      child.on('message', message => {if (message.type === 'ready') resolve();});
      child.once('error', reject);
      child.once('exit', code => reject(Error(`Server startup ended (${code}).`)));
    });
    child.on('message', message => {
      if (message.type === 'module') loaded.add(message.path);
      if (message.type === 'restart') {restart = true; schedule('configuration');}
      if (message.type === 'watch-limit' && !polling) {
        polling = true; restart = true;
        log('[dev] Vite watcher limit reached; restarting with polling (500ms).');
        schedule('configuration');
      }
    });
    child.on('exit', (code, signal) => {
      if (server !== child || closing) return;
      server = undefined;
      log(`[dev] Server stopped (${signal ?? code}). Correct the error; the next edit retries startup.`);
    });
    log(`[dev] Server process ${child.pid}`);
    await ready;
  }
  async function compile(changed) {
    if (names.includes('cli') && (!prepared || changed.includes('cli'))) {
      const directory = join(root, 'packages/cli/src');
      for (const entry of await readdir(directory, {recursive: true, withFileTypes: true})) {
        if (entry.isFile() && /\.[cm]?js$/.test(entry.name)) await run(process.execPath, ['--check', join(entry.parentPath, entry.name)], root);
      }
    }
    if (closing) throw Error('Development session closing.');
    return new Promise((resolve, reject) => {
      let result;
      builder = fork(fileURLToPath(new URL('./dev-build.mjs', import.meta.url)), [JSON.stringify({root, names, changed, initial: !prepared, application})], {stdio: ['ignore', 'inherit', 'inherit', 'ipc']});
      builder.on('message', message => {if (message.type === 'built') result = message.result;});
      builder.on('error', reject);
      builder.on('exit', (code, signal) => {builder = undefined; if (code === 0 && result) resolve(result); else reject(Error(`Build ended (${signal ?? code}); restoring previous outputs.`));});
    });
  }
  async function pump() {
    if (closing || building) return;
    clearTimeout(timer);
    const changed = new Set([...failed, ...pending]); pending = new Set();
    restart ||= changed.has('configuration') || changed.has('dependencies');
    restart ||= [...pendingPaths].some(path => loaded.has(path)); pendingPaths = new Set();
    building = (async () => {
      send({type: 'building'});
      log(`[dev] Updating ${changed.size ? [...changed].join(', ') : 'initial dependencies'}`);
      try {
        const result = await compile([...changed]); prepared = true; failed.clear();
        restart ||= result.changed.some(path => loaded.has(path));
        if (pending.size || closing) return;
        if (restart && server) {const child = server; server = undefined; await terminate(child);}
        if (!server && !closing) await startServer();
        restart = false; send({type: 'settled'});
        log('[dev] Ready. Refresh the page to read current code.');
      } catch (error) {
        await recoverPublication(root);
        failed = changed; send({type: 'settled'});
        log(`[dev] ${error.message} Watching for corrections.`);
      }
    })();
    try {await building;} finally {building = undefined; if (pending.size && !closing) void pump();}
  }
  function observe(path, name) {targets.push({path, name});}
  async function watchInputs() {
    return new Promise((ready, reject) => {
      let switching = false;
      function start() {
        const current = watch(targets.map(target => target.path), {ignoreInitial: true, usePolling: polling, interval: 500, ignored: path => generatedInput(path)});
        watcher = current;
        current.on('all', (_event, path) => {
          const target = targets.find(target => path === target.path || path.startsWith(target.path + '/'));
          if (target) schedule(target.name, path);
        });
        current.once('ready', ready);
        current.on('error', error => {
          if (current !== watcher) return;
          if (!polling && ['EMFILE', 'ENOSPC'].includes(error.code) && !switching) {
            switching = true; polling = true;
            log('[dev] Native watcher limit reached; using polling (500ms).');
            current.removeAllListeners('ready');
            void current.close().then(() => {switching = false; start(); if (prepared) schedule('dependencies');}, reject);
          } else if (!switching) {reject(error); log(`[dev] Watch failed: ${error.message}`); void session.close(); process.exitCode = 1;}
        });
      }
      start();
    });
  }
  const session = {
    async close() {
      if (closing) return closing;
      closing = (async () => {
        clearTimeout(timer); await watcher?.close();
        await terminate(builder); await building;
        await terminate(server); await release();
      })();
      return closing;
    },
  };
  try {
    for (const name of names) {
      const directory = join(root, 'packages', name);
      for (const file of ['package.json', 'tsconfig.json']) observe(join(directory, file), name);
      for (const input of packageInputs(name).filter(path => !path.includes('.'))) {
        const path = join(directory, input); if (await stat(path).catch(() => undefined)) observe(path, name);
      }
    }
    for (const file of ['package.json', 'pnpm-lock.yaml']) observe(join(root, file), 'dependencies');
    const workbench = join(root, 'workbench/src'); if (await stat(workbench).catch(() => undefined)) observe(workbench, 'workbench');
    observe(join(root, application, 'vite.config.mjs'), 'configuration');
    await watchInputs();
    if (application === 'examples/reading-room') pending.add('workbench');
    session.ready = pump();
    return session;
  } catch (error) {await session.close(); throw error;}
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let session;
  const stop = () => {void session?.close().catch(error => {console.error(error); process.exitCode = 1;});};
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, stop);
  try {session = await startDevelopment({application: process.argv.includes('--reading-room') ? 'examples/reading-room' : 'playground'});}
  catch (error) {console.error(error.message); process.exitCode = 1;}
}
