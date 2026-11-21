/** @aiPurpose Locate one explicitly selected or same-origin service with bounded requests and honest failure states. */
import {boundedJsonFetch} from '../http-transport.js';
import {parseServiceEndpoint, serviceUrl, DEFAULT_SERVICE_BASE_PATH, SERVICE_DESCRIPTOR_SUFFIX, SERVICE_LOCATOR_PATH} from './endpoint.js';
import {serviceDescriptorSchema, serviceLocatorSchema, type ServiceDescriptor} from './descriptor.js';
import {serviceRequestSignal, type ServiceRequestOptions} from './connection.js';

export type ServiceLocationResult = {state: 'found'; descriptor: ServiceDescriptor} | {state: 'selection-required'; endpoints: string[]} |
  {state: 'unauthorized'; endpoint: string; status: 401 | 403} | {state: 'not-found'} |
  {state: 'unreachable' | 'incompatible'; message: string};
/** Only location metadata is read; a real browser Document satisfies this finite port. */
export type ServiceLocationDocument = {
  readonly baseURI: string;
  querySelectorAll(selector: string): ArrayLike<{getAttribute(name: string): string | null}>;
};
export type ServiceLocationOptions = ServiceRequestOptions & {endpoint?: string; origin?: string;
  document?: ServiceLocationDocument};

/** @aiPurpose Follow endpoint, page metadata, root locator, then the one default location. @aiUsage No globals are touched until called; automatic candidates must stay same-origin and ambiguity never picks the first. */
export async function locateInspectionService(options: ServiceLocationOptions = {}): Promise<ServiceLocationResult> {
  const document = options.document ?? (typeof globalThis.document === 'undefined' ? undefined : globalThis.document);
  const origin = options.origin ?? (document ? new URL(document.baseURI).origin : undefined);
  const fetcher = boundedJsonFetch(options.fetch ?? globalThis.fetch, 1048576);
  async function request(url: string) {
    return fetcher(new Request(url, {...(options.headers ? {headers: options.headers} : {}), credentials: options.credentials ?? 'same-origin', redirect: 'error', cache: 'no-store', signal: serviceRequestSignal(options.signal)}));
  }
  async function select(endpoints: string[], explicit = false): Promise<ServiceLocationResult> {
    const values = [...new Set(endpoints.map(value => parseServiceEndpoint(value).url))];
    if (!explicit && values.some(value => new URL(value).origin !== origin)) return {state: 'incompatible', message: 'Automatic service hints must remain same-origin'};
    if (values.length !== 1) return values.length ? {state: 'selection-required', endpoints: values} : {state: 'not-found'};
    const endpoint = values[0]!;
    const response = await request(serviceUrl(endpoint, SERVICE_DESCRIPTOR_SUFFIX));
    if (response.status === 401 || response.status === 403) return {state: 'unauthorized', endpoint, status: response.status};
    if (response.status === 404 || response.status === 410) return {state: 'not-found'};
    if (!response.ok) return {state: 'unreachable', message: `Service descriptor returned ${response.status}`};
    const result = serviceDescriptorSchema.safeParse(await response.json());
    if (!result.success || result.data.endpoint !== endpoint) return {state: 'incompatible', message: 'Unsupported service descriptor or changed endpoint'};
    return {state: 'found', descriptor: result.data};
  }
  try {
    if (options.endpoint) return await select([options.endpoint], true);
    if (!origin) return {state: 'not-found'};
    const hints = document ? Array.from(document.querySelectorAll('link[rel="inspection-service"]'), link => new URL(link.getAttribute('href') ?? '', document.baseURI).href) : [];
    if (hints.length) return await select(hints);
    const response = await request(origin + SERVICE_LOCATOR_PATH);
    if (response.status === 404 || response.status === 410) return await select([origin + DEFAULT_SERVICE_BASE_PATH]);
    if (response.status === 401 || response.status === 403) return {state: 'unauthorized', endpoint: origin + DEFAULT_SERVICE_BASE_PATH, status: response.status};
    if (!response.ok) return {state: 'unreachable', message: `Service locator returned ${response.status}`};
    const locator = serviceLocatorSchema.safeParse(await response.json());
    return locator.success ? await select(locator.data.endpoints) : {state: 'incompatible', message: 'Unsupported service locator'};
  } catch (error) {
    if (options.signal?.aborted) throw options.signal.reason;
    return {state: error instanceof TypeError ? 'incompatible' : 'unreachable', message: error instanceof Error ? error.message : 'Service unavailable'};
  }
}
