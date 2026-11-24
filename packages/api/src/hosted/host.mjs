import {createServer} from 'node:http';
import {isPrivateNetworkOrigin} from '@dancingai/inspection-contracts/protocol';
import {createHostedComposition} from './composition.mjs';
import {createManagedComposition} from './managed.mjs';
import {Refusal, json} from './http.mjs';
import {createServiceLocator} from '../service/build-source.js';
import {createJsonLogger, protectLogger, safeErrorContext, observeRequest, requestContext, elapsed} from './logging/logger.mjs';
export {registerHostedNativeProject} from './account-native.mjs';
export {inspectHostedAccountMigration} from './account-migration.mjs';

/** Own the central listener and transport lifetime; the listener-free composition owns providers. */
export async function createHostedApi(options) {
  const log = protectLogger(options?.logger ?? createJsonLogger()), started = performance.now();
  let stage = 'configuration', composition, accepting = false, closing;
  const startup = value => {stage = value; log({level: 'info', event: 'host.startup', stage});};
  const pending = new Set(), sockets = new Set();
  const host = options.host ?? '127.0.0.1', port = options.port ?? 0;
  let publicOrigin = options.publicOrigin;
  const server = createServer((request, response) => {
    const context = observeRequest(request, response, log), start = performance.now();
    if (!accepting) {context.code = 'closed'; request.resume(); return json(response, 503, {state: 'refused', code: 'closed'});}
    if (pending.size >= composition.limits.maxPendingRequests) {context.code = 'busy'; request.resume(); return json(response, 429, {state: 'refused', code: 'busy'});}
    const work = (async () => {
      if (options.portable && request.method === 'GET' && request.url === '/.well-known/inspection' && request.headers.host === new URL(publicOrigin).host) {
        json(response, 200, createServiceLocator([composition.endpoint])); return;
      }
      if (!await composition.handleRequest(request, response)) {request.resume(); json(response, 404, {state: 'refused', code: 'not-found'});}
    })().catch(error => {
      log({level: 'error', event: 'http.error', ...context, ...safeErrorContext(error), stage: 'dispatch', status: 503, durationMs: elapsed(start)});
      json(response, 503, {state: 'unknown', code: 'unavailable'});
    }).finally(() => pending.delete(work));
    pending.add(work);
  });
  server.on('error', error => log({level: 'error', event: 'listener.error', stage: accepting ? 'serving' : 'listen', ...safeErrorContext(error)}));
  server.on('upgrade', async (request, socket, head) => {
    const context = requestContext(request), start = performance.now(); sockets.add(socket);
    socket.on('error', error => log({level: 'error', event: 'ws.error', ...context, ...safeErrorContext(error), stage: 'transport', durationMs: elapsed(start)}));
    socket.once('close', hadError => {sockets.delete(socket); log({level: hadError ? 'warn' : 'info', event: 'ws.closed', ...context, durationMs: elapsed(start), hadError});});
    try {
      const delegated = accepting && await composition.handleUpgrade(request, socket, head);
      log({level: delegated ? 'info' : 'warn', event: 'ws.upgrade', ...context, outcome: delegated ? 'delegated' : 'rejected', durationMs: elapsed(start)});
      if (!delegated || !accepting) socket.destroy();
    } catch (error) {log({level: 'error', event: 'ws.error', ...context, ...safeErrorContext(error), stage: 'upgrade', durationMs: elapsed(start)}); socket.destroy();}
  });
  const close = reason => closing ??= (async () => {
    const start = performance.now(); accepting = false;
    log({level: 'info', event: 'host.stopping', reason, pendingRequests: pending.size, sockets: sockets.size});
    try {
      const stopped = server.listening ? new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())) : Promise.resolve();
      server.closeIdleConnections();
      // Closing composition first cancels real observations and native sockets.
      const result = await Promise.allSettled([...(composition ? [composition.close()] : []), ...pending]);
      await stopped;
      const failed = result.find(item => item.status === 'rejected'); if (failed) throw failed.reason;
      log({level: 'info', event: 'host.closed', durationMs: elapsed(start), pendingRequests: pending.size, sockets: sockets.size});
    } catch (error) {log({level: 'error', event: 'host.shutdown_failed', stage: 'shutdown', durationMs: elapsed(start), ...safeErrorContext(error)}); throw error;}
  })();
  try {
    startup('configuration');
    if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Refusal('invalid-port');
    if (publicOrigin) {
      const parsed = new URL(publicOrigin);
      const loopback = parsed.protocol === 'http:' && ['127.0.0.1', '::1'].includes(host) && ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname);
      const developmentLan = options.developmentLan === true && isPrivateNetworkOrigin(publicOrigin) && parsed.hostname === host;
      if (parsed.origin !== publicOrigin || parsed.protocol !== 'https:' && !loopback && !developmentLan) throw new Refusal('https-origin-required');
    } else if (!['127.0.0.1', '::1'].includes(host)) throw new Refusal('public-origin-required');
    startup('listen');
    await new Promise((resolve, reject) => {server.once('error', reject); server.listen(port, host, () => {server.off('error', reject); resolve();});});
    const address = server.address(); publicOrigin ??= `http://${host === '::1' ? '[::1]' : host}:${address.port}`;
    if (new URL(publicOrigin).protocol === 'http:' && Number(new URL(publicOrigin).port || 80) !== address.port) throw new Refusal('loopback-origin-port-mismatch');
    composition = await (options.managed ? createManagedComposition : createHostedComposition)({...options, publicOrigin, logger: log}, startup);
    server.maxConnections = composition.limits.maxConnections; server.requestTimeout = composition.limits.requestTimeoutMs;
    server.headersTimeout = composition.limits.requestTimeoutMs; server.maxHeadersCount = 64; server.keepAliveTimeout = 1000;
    accepting = true;
    log({level: 'info', event: 'host.ready', stage: 'ready', port: address.port, projectCount: composition.projectCount ?? options.projects.length, portable: Boolean(options.portable || options.managed), durationMs: elapsed(started)});
    return {url: publicOrigin, endpoint: composition.endpoint, service: composition.service, close: () => close('requested')};
  } catch (error) {
    try {await close('startup-failure');} catch {}
    log({level: 'error', event: 'host.startup_failed', stage, durationMs: elapsed(started), ...safeErrorContext(error)}); throw error;
  }
}
