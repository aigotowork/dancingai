/** @aiPurpose Call the retained HTTP Context projection with canonical input/output validation and unknown write semantics. */
import {contextContract} from '@dancingai/inspection-contracts/context';
import {contextHttpContract, contextImportInputSchema, type ContextImportInput, type ContextImportReply, type ContextReadInput, type ContextReadReply} from './contract.js';
import {boundedJsonFetch} from '../http-transport.js';
import {validateContextImportReply, validateContextReadReply} from './validation.js';
import {resolveServiceEndpoint, serviceUrl, type ServiceAddress} from '../service/endpoint.js';
import {serviceRequestSignal, type ServiceRequestOptions, serviceAccessError, serviceRefusalCode} from '../service/connection.js';
export type * from './contract.js';
export {contextReadUrl, contextImageUrl} from './links.js';
export class ContextTransportError extends Error {
  constructor(readonly originalRequest: unknown, message: string) {super(message); this.name = 'ContextTransportError';}
}
/** @aiPurpose Borrow one service origin without importing any Node Provider. @aiUsage Transport failures preserve the original import; callers never replay it automatically. */
export function createContextClient(options: ServiceAddress & ServiceRequestOptions & {expectedActorId?: string}) {
  const endpoint = resolveServiceEndpoint(options), origin = endpoint.origin;
  const selectedHeaders = new Headers(options.headers);
  if (options.expectedActorId) selectedHeaders.set('x-feedback-actor-id', options.expectedActorId);
  const fetcher = boundedJsonFetch(options.fetch ?? globalThis.fetch, 12 * 1024 * 1024);
  const request = async (url: string | URL, init: RequestInit = {}) => {
    const response = await fetcher(new Request(url, {...init, headers: init.headers ?? selectedHeaders, credentials: options.credentials ?? 'same-origin', redirect: 'error', cache: 'no-store', signal: serviceRequestSignal(options.signal)}));
    if (!response.ok) throw serviceAccessError(options, response.status, await serviceRefusalCode(response, 'context-access-refused'));
    return response;
  };
  return {
    async readImage(input: {resourceAddress: string; index: number}) {
      contextHttpContract.readImage['~orpc'].inputSchema!.parse(input);
      const url = new URL(serviceUrl(endpoint, 'api/v1/context/image-data')); url.searchParams.set('resourceAddress', input.resourceAddress); url.searchParams.set('index', String(input.index));
      const response = await request(url);
      const result = contextHttpContract.readImage['~orpc'].outputSchema!.parse(await response.json());
      if (!response.ok || result.resourceAddress !== input.resourceAddress || result.index !== input.index) throw new ContextTransportError(input, 'Context image scope changed');
      return result;
    },
    async importCapture(input: ContextImportInput): Promise<ContextImportReply> {
      const original = structuredClone(contextImportInputSchema.parse(input));
      try {
        const headers = new Headers(selectedHeaders); headers.set('content-type', 'application/json');
        const response = await request(serviceUrl(endpoint, 'api/v1/context/import'), {method: 'POST', body: JSON.stringify(original), headers});
        const data: unknown = await response.json();
        if (!response.ok || !validateContextImportReply(data) || data.readUrl && (!data.readUrl.startsWith(serviceUrl(endpoint, 'api/v1/context/read') + '?') || new URL(data.readUrl).origin !== origin)) throw new Error('Invalid original context import reply');
        return data;
      } catch (error) {throw new ContextTransportError(original, String(error));}
    },
    async read(input: ContextReadInput): Promise<ContextReadReply> {
      contextContract.read['~orpc'].inputSchema!.parse(input);
      const url = new URL(serviceUrl(endpoint, 'api/v1/context/read')); url.searchParams.set('resourceAddress', input.resourceAddress); if (input.lane) url.searchParams.set('lane', input.lane);
      const response = await request(url);
      const data: unknown = await response.json();
      if (!response.ok || !validateContextReadReply(data) || data.resourceAddress !== input.resourceAddress || data.lane !== (input.lane ?? 'summary')) throw new ContextTransportError(input, 'Invalid original context read reply');
      return data;
    },
  };
}
