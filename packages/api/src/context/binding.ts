import type {ContextBindingOptions, ContextHostBinding} from './node.js';
import {createServiceLayout} from '../service/endpoint.js';
import {isServiceOrigin} from '../service/origin.js';
import {isPageOrigin, jsonReply, type HttpReply} from '../service/http.js';
import {nodeHttpInput, sendNodeReply} from '../service/node-http.js';
import {createContextHttp} from './http.js';

export function createContextBinding(options: ContextBindingOptions, origin: () => string | undefined): ContextHostBinding {
  const prefix = options.endpoint ? createServiceLayout(options.endpoint).contextPath : '/api/v1/context/';
  if (options.publicOrigin && (!isServiceOrigin(options.publicOrigin) || !options.authorize)) throw new TypeError('Public Context origin requires exact HTTPS or loopback HTTP origin and authentication');
  const origins = new Set(options.allowedOrigins ?? []);
  for (const value of origins) if (!isPageOrigin(value)) throw new TypeError('Context origins must be exact page or extension origins');
  const {handle, handleScoped, service} = createContextHttp({...options, prefix, origin: () => options.publicOrigin ?? origin()});
  const running = new Set<Promise<HttpReply>>(); let stopped = false;
  return {
    routes: [{path: prefix, match: 'prefix'}],
    allowsOrigin(value) {return value === origin() || origins.has(value);},
    async authorize(request) {return options.authorize ? await options.authorize(request) : true;},
    async handle(request, response) {
      if (!request.url?.startsWith(prefix)) return false;
      if (stopped || running.size >= 16) {request.resume(); sendNodeReply(response, jsonReply(503, {error: 'Context unavailable'})); return true;}
      const url = new URL(request.url, 'http://localhost'), input = nodeHttpInput(request);
      const task = (async () => {
        if (!options.selectStorage) return handle(url, input);
        const selected = await options.selectStorage(request);
        if (!selected) {input.discard(); return jsonReply(401, {error: 'unauthorized'});}
        return handleScoped(url, input, selected.resources, selected.uploads);
      })(); running.add(task);
      try {sendNodeReply(response, await task);} finally {running.delete(task);} return true;
    },
    stopAdmission() {stopped = true;},
    async whenDrained() {while (running.size) await Promise.allSettled([...running]); service.stopAdmission(); await service.whenDrained();},
    async dispose() {stopped = true; await this.whenDrained();},
  };
}
