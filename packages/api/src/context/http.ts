/** HTTP projection of the canonical Context service; the host supplies admission and persistence. */
import {createContextService, contextLanes, CONTEXT_MAX_BYTES, CONTEXT_MAX_IMAGES, validResourceAddress, type ContextResources, type ContextUploadAccess} from '@dancingai/inspection-contracts/context';
import {contextHttpContract, contextImportInputSchema} from './contract.js';
import {validateContextImportReply, validateContextReadReply} from './validation.js';
import {jsonReply, readJsonBody, type HttpInput, type HttpReply} from '../service/http.js';

export const isContextImport = (prefix: string, request: Pick<HttpInput, 'method'>, url: URL) =>
  url.pathname === prefix + 'import' && request.method === 'POST' && !url.search;

export function createContextHttp(options: {resources: ContextResources; directory: string; prefix: string; origin: () => string | undefined}) {
  const service = createContextService(options), {prefix} = options;
  async function handle(url: URL, request: HttpInput, active = service): Promise<HttpReply> {
    if (url.pathname === prefix + 'image-data' && request.method === 'GET') {
      let input;
      try {if ([...url.searchParams.keys()].some(key => !['resourceAddress', 'index'].includes(key)) || url.searchParams.getAll('resourceAddress').length !== 1 || url.searchParams.getAll('index').length !== 1) throw new Error('Invalid image query'); input = contextHttpContract.readImage['~orpc'].inputSchema!.parse({resourceAddress: url.searchParams.get('resourceAddress'), index: Number(url.searchParams.get('index'))});}
      catch {return contextJson(400, {error: 'Invalid context image input'});}
      const read = await active.read(input.resourceAddress, 'visual');
      if (read.state !== 'available' || read.lane !== 'visual' || !Array.isArray(read.value) || !read.value[input.index]) return contextJson(404, {error: 'Original context image unavailable'});
      const image = read.value[input.index]!;
      return contextJson(200, contextHttpContract.readImage['~orpc'].outputSchema!.parse({...input, mediaType: image.mediaType, bytesBase64: image.base64}));
    }
    if (url.pathname === prefix + 'image' && request.method === 'GET') {
      const address = url.searchParams.get('resourceAddress'), index = url.searchParams.get('index'), imageIndex = Number(index);
      if (!validResourceAddress(address) || String(imageIndex) !== index || !Number.isSafeInteger(imageIndex) || imageIndex < 0 || imageIndex >= CONTEXT_MAX_IMAGES || url.searchParams.getAll('resourceAddress').length !== 1 || url.searchParams.getAll('index').length !== 1 || [...url.searchParams.keys()].some(key => !['resourceAddress', 'index'].includes(key))) return contextJson(400, {error: 'Invalid context address or image index'});
      const result = await active.read(address, 'visual');
      if (!validateContextReadReply(result)) throw new Error('Invalid canonical context visual');
      if (result.state !== 'available' || result.lane !== 'visual' || !result.value[imageIndex]) return contextJson(404, {error: 'Original context image unavailable'});
      const image = result.value[imageIndex], body = Buffer.from(image.base64, 'base64');
      if (body.byteLength > CONTEXT_MAX_BYTES) throw new Error('Context image exceeds byte budget');
      return {status: 200, headers: {'content-type': image.mediaType, 'content-length': String(body.byteLength)}, body};
    }
    if (url.pathname === prefix + 'read' && request.method === 'GET') {
      const address = url.searchParams.get('resourceAddress'), lane = url.searchParams.get('lane') ?? 'summary';
      if (!validResourceAddress(address) || !contextLanes.includes(lane as never) || url.searchParams.getAll('resourceAddress').length !== 1 || url.searchParams.getAll('lane').length > 1 || [...url.searchParams.keys()].some(key => !['resourceAddress', 'lane'].includes(key))) return contextJson(400, {error: 'Invalid context address or lane'});
      const result = await active.read(address, lane as typeof contextLanes[number]);
      if (!validateContextReadReply(result)) throw new Error('Invalid canonical context read');
      return contextJson(200, result);
    }
    if (isContextImport(prefix, request, url)) {
      if (!request.header('content-type')?.match(/^application\/json(?:\s*;.*)?$/i) || request.header('content-encoding')) {request.discard(); return contextJson(400, {error: 'Expected JSON'});}
      let value;
      try {value = contextImportInputSchema.parse(await readJsonBody(request, CONTEXT_MAX_BYTES + 1024, true));}
      catch {request.discard(); return contextJson(400, {error: 'Invalid or oversized context'});}
      const result = await active.importReferencedCapture(value);
      const readUrl = result.state === 'saved' ? new URL(prefix + 'read', options.origin()).href + '?resourceAddress=' + encodeURIComponent(result.reference.resourceAddress) : undefined;
      const reply = {result, ...(readUrl ? {readUrl} : {})};
      if (!validateContextImportReply(reply)) throw new Error('Invalid canonical import reply');
      return contextJson(200, reply);
    }
    request.discard(); return contextJson(404, {error: 'Unknown context route'});
  }
  return {handle, service, async handleScoped(url: URL, request: HttpInput, resources: ContextResources, uploads?: ContextUploadAccess) {
    const scoped = createContextService({...options, resources, uploads});
    try {return await handle(url, request, scoped);} finally {scoped.stopAdmission(); await scoped.whenDrained();}
  }};
}
function contextJson(status: number, value: unknown): HttpReply {
  const reply = jsonReply(status, value);
  if (Buffer.byteLength(reply.body as string) > CONTEXT_MAX_BYTES * 1.5) throw new Error('Context response exceeds budget');
  return reply;
}
