/** @aiPurpose Run Vite/API in a disposable process and report loaded workspace modules to the build supervisor. */
import {registerHooks} from 'node:module';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {manualRefresh} from './dev-refresh.mjs';

const root = resolve(process.env.DANCINGAI_DEV_ROOT), application = process.env.DANCINGAI_DEV_APPLICATION;
function report(message) {if (process.connected) process.send(message, () => {});}
registerHooks({load(url, context, next) {
  if (url.startsWith('file:')) {
    const path = fileURLToPath(url);
    if (path.startsWith(root + '/packages/')) report({type: 'module', path});
  }
  return next(url, context);
}});
let app, closing = false, gate, release, watchLimit = false;
async function close() {if (closing) return; closing = true; release?.(); await app?.close(); if (process.connected) process.disconnect();}
for (const signal of ['SIGINT', 'SIGTERM', 'disconnect']) process.once(signal, () => {void close().catch(error => {console.error(error); process.exitCode = 1;});});
process.on('message', message => {
  if (message.type === 'building' && !gate) gate = new Promise(resolve => {release = resolve;});
  if (message.type === 'settled') {release?.(); gate = undefined; release = undefined;}
});
try {
  const {createServer} = await import('vite');
  app = await createServer({root: resolve(root, application), configFile: resolve(root, application, 'vite.config.mjs'), server: {hmr: process.env.DANCINGAI_DEV_HMR === '1', watch: {interval: 500}},
    plugins: [manualRefresh(), {name: 'dancingai-build-boundary', enforce: 'pre', configureServer(server) {
      server.watcher.on('error', error => {
        if (['EMFILE', 'ENOSPC'].includes(error.code)) {if (!watchLimit) {watchLimit = true; report({type: 'watch-limit'});}}
        else {console.error(error); void close(); process.exitCode = 1;}
      });
      server.middlewares.use((_request, _response, next) => {void (async () => {await gate; next();})().catch(next);});
    }}]});
  // Clear Node's ESM cache as well as Vite's transform cache on configuration changes.
  app.restart = async () => {report({type: 'restart'});};
  if (closing) await app.close();
  else {
    await app.listen();
    const address = app.config.server.origin ? new URL('/', app.config.server.origin).href : app.resolvedUrls?.network[0] ?? app.resolvedUrls?.local[0];
    console.log(JSON.stringify({application, page: address, workbench: address + 'dancingai/ui/', service: address + 'dancingai/'}));
    report({type: 'ready', address});
  }
} catch (error) {console.error(error); await close(); process.exitCode = 1;}
