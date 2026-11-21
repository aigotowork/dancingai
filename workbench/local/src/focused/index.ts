/** @aiPurpose Compose current directory feedback and independent original-history reading in one focused listener. */
import {configuredSources} from '../source-configuration.js';
import {openFocusedRecovery} from './recovery.js';
import type {FocusedRecoverySource} from './recovery.js';
export type {FocusedRecoverySource} from './recovery.js';
import {createServer} from 'node:http';
import {randomUUID} from 'node:crypto';
import {createLocalFeedbackBinding} from '@dancingai/api/local-feedback/node';
import type {LocalFeedbackRootOptions} from '@dancingai/api/local-feedback/node';
import {createSourceFilesBinding} from '@dancingai/api/local-source/node';
import {openFeedbackHistory} from '@dancingai/feedback/history-reading/node';
import type {FeedbackHistoryReader, OpenFeedbackHistory} from '@dancingai/feedback/history-reading';
import {createFeedbackHistoryBinding} from '@dancingai/api/feedback-history/node';
/** @aiPurpose Select independent current roots and original history copies. @aiUsage Assets must be preloaded before opening; root configuration never comes from the browser. History IDs must be distinct and stable for exact deep links. */
export type FocusedFeedbackOptions = {roots: readonly LocalFeedbackRootOptions[]; history: readonly OpenFeedbackHistory[]; recovery?: readonly FocusedRecoverySource[]; port?: number; sources?: readonly {id: string; label: string; directory: string; writable: boolean}[]; label?: string; assets?: ReadonlyMap<string, {contentType: string; body: Uint8Array}>};
/** @aiPurpose Open current services and bounded histories without old Feedback runtime, Project initialization or Inspection. @aiUsage Await close before releasing selected copies; shutdown stops admission and drains accepted calls. Original mutable source is not part of the normal entry graph. */
export async function openFocusedFeedbackWorkbench(options: FocusedFeedbackOptions) {
  const port = options.port ?? 0;
  const sources = await configuredSources(options.roots, options.sources);
  if (!Number.isSafeInteger(port) || port < 0 || port > 65535 || options.history.length > 16 || new Set(options.history.map(item => item.sourceId)).size !== options.history.length) throw new TypeError('Invalid focused listener or historical source selection.');
  const readers: FeedbackHistoryReader[] = [], instanceId = randomUUID();
  let origin: string | undefined;
  let current: Awaited<ReturnType<typeof createLocalFeedbackBinding>> | undefined;
  let recovery: Awaited<ReturnType<typeof openFocusedRecovery>> | undefined;
  const sourceFiles = createSourceFilesBinding({instanceId, sources, origin: () => origin});
  try {
    for (const input of options.history) {const result = await openFeedbackHistory(input); if (result.status !== 'available') throw new Error(`${input.sourceId}: ${result.reason}: ${result.description}`); readers.push(result.value);}
    recovery = await openFocusedRecovery(options.recovery ?? [], readers, instanceId);
    current = options.roots.length ? await createLocalFeedbackBinding({roots: options.roots}, () => origin, instanceId) : undefined;
    const history = createFeedbackHistoryBinding({readers, instanceId, origin: () => origin}), running = new Set<Promise<void>>();
    const assets = new Map(options.assets);
    let stopping = false, closing: Promise<void> | undefined;
    const server = createServer((request, response) => {
      if (stopping || running.size >= 32) {response.statusCode = 503; response.end(); request.resume(); return;}
      if (!origin || request.headers.host !== new URL(origin).host || request.headers.origin !== undefined && request.headers.origin !== origin || request.headers['sec-fetch-site'] === 'cross-site') {response.statusCode = 403; response.end(); request.resume(); return;}
      response.setHeader('cache-control', 'no-store'); response.setHeader('x-content-type-options', 'nosniff'); response.setHeader('referrer-policy', 'no-referrer');
      response.setHeader('content-security-policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'");
      const task = (async () => {
        if (await history.handle(request, response) || await recovery?.handle(request, response) || await current?.handle(request, response) || await sourceFiles.handle(request, response)) return;
        const pathname = new URL(request.url ?? '/', origin).pathname;
        if (pathname === '/api/governance/config' && request.method === 'GET') {response.setHeader('content-type', 'application/json; charset=utf-8'); response.end(JSON.stringify({version: 1, port, label: options.label ?? '文件工作区', sources})); return;}
        if (pathname === '/api/focused/session' && request.method === 'GET') {response.setHeader('content-type', 'application/json; charset=utf-8'); response.end(JSON.stringify({instanceId, current: options.roots.length > 0, sourceFiles: sources.length > 0, history: readers.length > 0, recovery: (options.recovery?.length ?? 0) > 0})); return;}
        const page = ['/', '/current', '/reviews', '/history', '/recovery', '/overview', '/feedback', '/contexts', '/inspection', '/files', '/resources', '/connections'].includes(pathname) || /^\/projects\/[^/]+\/(review|resources|verification|packets)(\/[^/]+)?\/?$/u.test(pathname);
        const asset = request.method === 'GET' ? assets.get(pathname) ?? (page ? assets.get('/index.html') : undefined) : undefined;
        response.statusCode = asset ? 200 : 404;
        if (asset) response.setHeader('content-type', asset.contentType);
        response.end(asset?.body); request.resume();
      })().catch(() => {if (!response.headersSent) response.statusCode = 503; if (!response.writableEnded) response.end(); request.resume();});
      running.add(task); void task.finally(() => running.delete(task));
    });
    server.requestTimeout = 15000; server.headersTimeout = 15000; server.keepAliveTimeout = 1000; server.maxHeadersCount = 32;
    await new Promise<void>((resolve, reject) => {server.once('error', reject); server.listen(port, '127.0.0.1', () => {const address = server.address(); if (!address || typeof address === 'string') {reject(new Error('Loopback listener unavailable.')); return;} origin = `http://127.0.0.1:${address.port}`; resolve();});});
    return {address: origin!, instanceId, close() {
      if (closing) return closing;
      stopping = true; current?.stopAdmission(); history.stopAdmission(); sourceFiles.stopAdmission();
      const transport = new Promise<void>((resolve, reject) => {server.close(error => error ? reject(error) : resolve()); server.closeIdleConnections();});
      closing = (async () => {await Promise.allSettled([...running]); await current?.whenDrained(); await current?.dispose(); await sourceFiles.dispose(); await history.dispose(); await recovery?.close(); await Promise.all(readers.map(reader => reader.close())); server.closeAllConnections(); await transport;})();
      return closing;
    }};
  } catch (error) {await sourceFiles.dispose(); await current?.dispose(); await recovery?.close(); await Promise.all(readers.map(reader => reader.close())); throw error;}
}
