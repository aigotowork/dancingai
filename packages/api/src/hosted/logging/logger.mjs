import {randomUUID} from 'node:crypto';

const codes = new Set([
  'invalid-port', 'https-origin-required', 'public-origin-required', 'hosted-durable-profile-required',
  'invalid-portable-configuration', 'invalid-projects', 'invalid-project', 'absolute-storage-required',
  'workbench-route-conflict', 'loopback-origin-port-mismatch',
  'empty-target-root-required', 'distinct-store-required', 'portable-project-not-configured',
  'unauthenticated', 'expired', 'forbidden', 'not-found', 'unavailable', 'invalid-input', 'conflict',
  'review-terminal', 'limit-exceeded', 'cancelled', 'commit-unknown', 'corrupt-storage',
  'host', 'origin', 'resource-unavailable', 'method', 'invalid-request', 'content-type', 'body-limit',
  'invalid-json', 'invalid-logical-key', 'closed', 'busy',
  'ENOENT', 'EACCES', 'EPERM', 'EADDRINUSE', 'EADDRNOTAVAIL', 'ENOSPC', 'EMFILE', 'ENFILE',
  'ECONNRESET', 'EPIPE', 'ETIMEDOUT', 'ABORT_ERR', 'ERR_MODULE_NOT_FOUND', 'ERR_DLOPEN_FAILED',
  'ERR_INVALID_ARG_TYPE', 'ERR_INVALID_ARG_VALUE', 'ERR_SERVER_NOT_RUNNING',
  'SQLITE_BUSY', 'SQLITE_LOCKED', 'SQLITE_CORRUPT', 'SQLITE_NOTADB', 'SQLITE_CANTOPEN', 'SQLITE_FULL', 'SQLITE_IOERR',
]);
const errorTypes = new Set(['Error', 'TypeError', 'RangeError', 'ReferenceError', 'SyntaxError', 'URIError',
  'AggregateError', 'AbortError', 'ServerServiceError', 'Refusal']);
const sourceRoots = [
  /^file:\/\/\/opt\/inspection\/((?:run|admin|smoke)\.mjs|scripts\/health\.mjs)$/,
  /\/(apps\/api\/hosted\/[A-Za-z0-9_./-]+)$/,
  /\/(products\/inspection-central\/[A-Za-z0-9_./-]+)$/,
  /\/(capabilities\/(?:inspection|feedback)\/[A-Za-z0-9_./-]+)$/,
  /\/(packages\/(?:hosted|host|server|feedback|core|clients|storage|context|events|protocol|shared|trace|xschema)\/[A-Za-z0-9_./-]+)$/,
  /\/node_modules\/((?:@harness|@dancingai|@icomment)\/[A-Za-z0-9_./-]+)$/,
  /\/node_modules\/(better-sqlite3\/[A-Za-z0-9_./-]+)$/,
];

/** Keep diagnostic categories and source locations; never serialize Error message, cause or absolute paths. */
export function safeErrorContext(error) {
  const frames = [];
  if (typeof error?.stack === 'string') for (const line of error.stack.split('\n').slice(1, 25)) {
    if (!/^\s+at /.test(line)) continue;
    const location = /(?:\(|\s)((?:file:\/\/\/|\/|node:)[^()\s]+):(\d+):(\d+)\)?$/.exec(line);
    if (!location) continue;
    const [, path, row, column] = location;
    const source = /^node:[A-Za-z0-9_./-]+$/.test(path) ? path : sourceRoots.map(root => root.exec(path)?.[1]).find(Boolean);
    if (source && source.length <= 180 && !source.split('/').includes('..')) frames.push(`${source}:${row}:${column}`);
    if (frames.length === 6) break;
  }
  return {errorType: errorTypes.has(error?.name) ? error.name : 'Error',
    code: codes.has(error?.code) ? error.code : 'internal', ...(frames.length ? {frames} : {})};
}

/** Synchronous logger port. A broken sink must not change admission, writes or cleanup. */
export const protectLogger = logger => event => {try {logger(event);} catch {}};
export function createJsonLogger({component = 'hosted-api', stdout = process.stdout, stderr = process.stderr} = {}) {
  return protectLogger(event => {
    const line = JSON.stringify({...event, timestamp: new Date().toISOString(), component, pid: process.pid}) + '\n';
    (event.level === 'error' || event.level === 'warn' ? stderr : stdout).write(line);
  });
}

// Categories are finite; dynamic path segments, query strings and request headers never enter a log.
export function routeCategory(rawUrl) {
  let path;
  try {path = new URL(rawUrl, 'http://localhost').pathname;} catch {return 'unknown';}
  if (path === '/health') return 'health';
  if (path === '/runtime') return 'ws.runtime';
  if (path === '/client') return 'ws.client';
  if (path.startsWith('/api/v1/context/')) return 'context';
  if (path.startsWith('/api/v1/feedback-service/')) return 'feedback-service';
  if (path === '/api/v1/connection-tickets') return 'connection-ticket';
  if (path.startsWith('/api/feedback/')) return 'feedback';
  if (path.startsWith('/api/records/')) return 'saved-record';
  if (path.startsWith('/records/')) return 'record-page';
  if (path === '/' || path === '/index.html' || path.startsWith('/assets/') || path.startsWith('/hosted-assets/')) return 'static';
  if (path === '/devtools' || path.startsWith('/devtools/')) return 'devtools';
  if (path.startsWith('/api/v1/')) return 'inspection';
  return 'unknown';
}
export const elapsed = start => Math.round((performance.now() - start) * 1000) / 1000;
const requestContexts = new WeakMap();
export function requestContext(request) {
  const existing = requestContexts.get(request);
  if (existing) return existing;
  const context = {requestId: randomUUID(), route: routeCategory(request.url),
    method: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'CONNECT', 'TRACE'].includes(request.method) ? request.method : 'OTHER'};
  requestContexts.set(request, context);
  return context;
}
export function observeRequest(request, response, log) {
  const context = requestContext(request), start = performance.now();
  response.setHeader('x-request-id', context.requestId);
  let completed = false;
  const complete = () => {
    if (completed) return;
    completed = true;
    const status = response.writableFinished ? response.statusCode : 499;
    if (context.route === 'health' && status >= 200 && status < 300) return;
    log({level: status >= 500 ? 'error' : status >= 400 ? 'warn' : 'info', event: 'http.request', ...context,
      status, durationMs: elapsed(start), outcome: response.writableFinished ? 'completed' : 'aborted'});
  };
  response.once('finish', complete); response.once('close', complete);
  return context;
}
