import {isServiceOrigin} from '../service/origin.js';
import {validateFeedbackRequest, validateFeedbackResponse, validateFeedbackRefusal} from './validators.mjs';

function endpoint(value) {
  const parsed = new URL(value);
  if (parsed.username || parsed.password || parsed.search || parsed.hash || !isServiceOrigin(parsed.origin) || !/^\/(?:[A-Za-z0-9._~-]+\/)*[A-Za-z0-9._~-]*$/.test(parsed.pathname)) throw Error('Expected HTTPS or private-network HTTP Server endpoint');
  const rawPath = value.slice(value.indexOf('://') + 3).replace(/^[^/]*/, '') || '/';
  if (/[?#]/.test(value) || rawPath !== parsed.pathname || rawPath.split('/').some(part => part === '.' || part === '..')) throw Error('Ambiguous Server endpoint');
  return parsed.origin + parsed.pathname + (parsed.pathname.endsWith('/') ? '' : '/');
}
function path(base, suffix) {return base + suffix;}
async function bounded(response, max) {
  const reader = response.body.getReader(); const chunks = []; let size = 0;
  try {
    for (;;) {const {done, value} = await reader.read(); if (done) break; size += value.length; if (size > max) throw Error('Response limit'); chunks.push(value);}
  } catch (error) {await reader.cancel(); throw error;} finally {reader.releaseLock();}
  return new Blob(chunks, {type: response.headers.get('content-type') ?? 'application/octet-stream'});
}
export function savedRecordUrl(base, record) {
  base = endpoint(base);
  const values = record.domain === 'feedback' ? [record.projectId, record.address] : record.domain === 'inspection' ? [record.projectId, record.reviewSessionId, record.runtimeSessionId, record.issueId] : [];
  if (!values.length || values.some(value => typeof value !== 'string' || !value)) throw Error('Original record identity required');
  return path(base, 'records/' + record.domain + '/' + values.map(encodeURIComponent).join('/'));
}
/** Single dispatch. A timeout, invalid envelope or lost response retains the original intent as unknown. */
export function createFeedbackClient(options) {
  if (options.endpoint !== undefined && options.origin !== undefined || options.origin !== undefined && new URL(options.origin).origin !== options.origin) throw Error('Select endpoint or exact root origin');
  const service = endpoint(options.endpoint ?? options.origin), base = path(service, 'api/feedback/v1/projects/' + encodeURIComponent(options.projectId));
  const fetcher = options.fetch ?? globalThis.fetch;
  const headers = () => ({authorization: 'Bearer ' + options.bearer()});
  return {
    recordUrl: address => savedRecordUrl(service, {domain: 'feedback', projectId: options.projectId, address}),
    async call(operation, input, requestId, signal) {
      const originalRequest = structuredClone({operation, input, requestId});
      if (!validateFeedbackRequest(originalRequest) || !/^[A-Za-z0-9_-]{1,128}$/.test(requestId)) return {state: 'refused', code: 'invalid-request', originalRequest};
      let request;
      try {request = {method: 'POST', headers: {...headers(), 'content-type': 'application/json'}, body: JSON.stringify(originalRequest), signal: signal ?? AbortSignal.timeout(15000), redirect: 'error'};}
      catch {return {state: 'refused', code: 'configuration', originalRequest};}
      try {
        const response = await fetcher(base + '/rpc', request);
        const value = JSON.parse(await (await bounded(response, 16 * 1024 * 1024)).text());
        if (response.ok && validateFeedbackResponse(value) && value.operation === operation && value.requestId === requestId) return {...value, originalRequest};
        if (!response.ok && validateFeedbackRefusal(value)) return {...value, originalRequest};
      } catch {}
      return {state: 'unknown', code: 'unavailable', originalRequest};
    },
    async resource(owner, address, signal) {
      const response = await fetcher(base + '/resource?' + new URLSearchParams({owner, address}), {headers: headers(), signal: signal ?? AbortSignal.timeout(15000), redirect: 'error'});
      if (!response.ok) throw Error('Resource unavailable or access expired');
      return bounded(response, 8 * 1024 * 1024);
    },
  };
}
