/** @aiPurpose Serve original saved-record protocols from the same borrowed owners at the configured mount. */
import {readFile} from 'node:fs/promises';
import {validateFeedbackRequest, validateFeedbackResponse} from '../validators.mjs';
import {dispatchFeedback, writes} from '../feedback.mjs';
import {Refusal, json, readJson, logicalKey, bytes, MAX_BYTES} from '../http.mjs';
import {safeErrorContext, requestContext, elapsed, protectLogger} from '../logging/logger.mjs';
import {renderRecordPage} from '../record-page.mjs';
import {parseServiceEndpoint, createServiceLayout} from '../../service/build-source.js';

export function createSavedRecordBinding({endpoint: selected, inspection, projects, authenticate, logger}) {
  const endpoint = parseServiceEndpoint(selected), layout = createServiceLayout(endpoint);
  const pending = new Set(), log = protectLogger(logger ?? (() => {})); let stopped = false;
  const routes = ['records/', 'hosted-assets/', 'api/feedback/', 'api/records/'].map(suffix => ({path: endpoint.basePath + suffix, match: 'prefix'}));
  return {routes,
    async handle(request, response) {
      const url = new URL(request.url, endpoint.origin);
      if (!routes.some(route => url.pathname.startsWith(route.path))) return false;
      const relative = '/' + url.pathname.slice(endpoint.basePath.length);
      const project = /^(?:\/records\/(?:feedback|inspection)|\/api\/feedback\/v1\/projects|\/api\/records\/inspection)\/([^/]+)/.exec(relative);
      if (project && !projects.has(decodeURIComponent(project[1]))) return false;
      if (stopped) {request.resume(); json(response, 503, {state: 'refused', code: 'closed'}); return true;}
      const task = dispatch(request, response, url); pending.add(task);
      try {await task;} finally {pending.delete(task);} return true;
    },
    stopAdmission() {stopped = true;},
    async whenDrained() {while (pending.size) await Promise.allSettled([...pending]);},
    async dispose() {stopped = true; await this.whenDrained();},
  };
  async function dispatch(request, response, url) {
    let dispatched = false; const start = performance.now();
    const path = '/' + url.pathname.slice(endpoint.basePath.length);
    try {
      if (request.headers.origin !== undefined && request.headers.origin !== endpoint.origin || request.headers['sec-fetch-site'] === 'cross-site') throw new Refusal('origin', 403);
      if (request.method === 'GET' && path.startsWith('/records/')) {
        if (!/^\/records\/(?:feedback\/[^/]+\/[^/]+|inspection\/[^/]+\/[^/]+\/[^/]+\/[^/]+)$/.test(path)) throw new Refusal('not-found', 404);
        response.writeHead(200, {'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'content-security-policy': "default-src 'none'; script-src 'self'; img-src blob:; connect-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'", 'x-content-type-options': 'nosniff'});
        response.end(renderRecordPage({endpoint: endpoint.url, readerPath: layout.readerAssetsPath + 'reader.mjs'})); return;
      }
      const readerAssets = {'/hosted-assets/reader.mjs': 'reader.mjs', '/hosted-assets/client.mjs': 'client.mjs', '/hosted-assets/validators.mjs': 'validators.mjs'};
      if (request.method === 'GET' && Object.hasOwn(readerAssets, path)) {
        response.writeHead(200, {'content-type': 'text/javascript', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff'});
        response.end(await readFile(new URL('../' + readerAssets[path], import.meta.url))); return;
      }
      const route = /^\/api\/feedback\/v1\/projects\/([^/]+)\/(rpc|resource)$/.exec(path);
      if (route) {
        const projectId = decodeURIComponent(route[1]); const feedback = projects.get(projectId);
        const context = await authenticate(request, projectId, route[2] === 'rpc' ? null : 'history:read');
        if (!feedback) throw new Refusal('not-found', 404);
        if (route[2] === 'resource' && request.method === 'GET') {
          const resource = await feedback.readResource(logicalKey(url.searchParams.get('address')), {owner: logicalKey(url.searchParams.get('owner')), maxBytes: MAX_BYTES});
          await inspection.service.auth.check(context, 'history:read');
          if (!resource.ok || resource.value.state !== 'bytes') throw new Refusal('resource-unavailable', 404);
          bytes(response, Buffer.from(resource.value.bytes), resource.value.resource.record.metadata.mediaType); return;
        }
        if (route[2] !== 'rpc' || request.method !== 'POST') throw new Refusal('method', 405);
        const call = await readJson(request);
        if (!validateFeedbackRequest(call) || !/^[A-Za-z0-9_-]{1,128}$/.test(call.requestId)) throw new Refusal('invalid-request');
        const permission = writes.has(call.operation) ? 'issue:write' : 'history:read';
        const admit = () => inspection.service.auth.check(context, permission);
        await admit();
        dispatched = writes.has(call.operation);
        const result = await dispatchFeedback(feedback, call, admit);
        await admit();
        // Match the original Feedback contract binder's JSON value boundary:
        // omit undefined optional members, then validate all remaining native evidence.
        const envelope = JSON.parse(JSON.stringify({state: 'returned', operation: call.operation, requestId: call.requestId, result}));
        if (!validateFeedbackResponse(envelope)) throw Error('Unexpected native result');
        json(response, 200, envelope); return;
      }
      const saved = /^\/api\/records\/inspection\/([^/]+)\/([^/]+)\/([^/]+)\/([^/]+)$/.exec(path);
      if (saved && request.method === 'GET') {
        const [projectId, reviewSessionId, runtimeSessionId, issueId] = saved.slice(1).map(decodeURIComponent);
        const context = await authenticate(request, projectId);
        const locator = {reviewSessionId, runtimeSessionId, issueId};
        if (url.searchParams.has('referenceId')) {
          const asset = await inspection.service.assets.find(context, {...locator, referenceId: url.searchParams.get('referenceId')});
          if (!asset) throw new Refusal('resource-unavailable', 404);
          const content = await inspection.service.assets.read(context, asset.id);
          await inspection.service.auth.check(context, 'history:read');
          bytes(response, Buffer.from(content.bytes), content.asset.mimeType); return;
        }
        const result = await inspection.service.issues.traceHistory(context, {...locator, limit: 100});
        await inspection.service.auth.check(context, 'history:read');
        json(response, 200, {domain: 'inspection', projectId, locator, result}); return;
      }
      throw new Refusal('not-found', 404);
    } catch (error) {
      const code = error.code ?? error.message;
      if (!(error instanceof Refusal) && ![401, 403, 404].includes(error.status) && !['unauthenticated', 'expired', 'forbidden', 'not-found'].includes(code)) log({level: 'error', event: 'http.error', ...requestContext(request), ...safeErrorContext(error), stage: 'dispatch', status: 503, durationMs: elapsed(start)});
      const status = error instanceof Refusal ? error.status : error.status ?? (['unauthenticated', 'expired'].includes(code) ? 401 : code === 'forbidden' ? 403 : code === 'not-found' ? 404 : 503);
      // A write that reached its provider may have committed before a late refusal.
      if (dispatched && !(error instanceof Refusal)) return json(response, 503, {state: 'unknown', code: 'unavailable'});
      json(response, status, {state: 'refused', code: status < 500 ? code : 'unavailable'});
    }
  }
}
