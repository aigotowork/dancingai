/** @aiPurpose Own canonical service addresses and one path layout for HTTP, assets and native composition. */
import {isServiceOrigin} from './origin.js';

export const DEFAULT_SERVICE_BASE_PATH = '/_inspection/';
export const SERVICE_LOCATOR_PATH = '/.well-known/inspection';
export const SERVICE_DESCRIPTOR_SUFFIX = 'service.json';
export const WORKBENCH_UI_SUFFIX = 'ui/';
export const WORKBENCH_ASSETS_SUFFIX = WORKBENCH_UI_SUFFIX + 'assets/';
export const FEEDBACK_API_SUFFIX = 'api/v1/feedback-service/';
export const PAGE_SCRIPT_SUFFIX = 'dancingai.js';
export type ServiceEndpoint = Readonly<{origin: string; basePath: string; url: string}>;
export type ServiceAddress = {endpoint: string; origin?: never} | {origin: string; endpoint?: never};

/** @aiPurpose Normalize an unambiguous mount path. @aiUsage Paths use unescaped ASCII URL segments; root is an explicit supported mount. */
export function normalizeServiceBasePath(value: string): string {
  if (!/^\/(?:[A-Za-z0-9._~-]+\/)*[A-Za-z0-9._~-]*$/.test(value) || value.split('/').some(part => part === '.' || part === '..')) throw new TypeError('Invalid service basePath');
  return value.endsWith('/') ? value : value + '/';
}

/** @aiPurpose Parse a trusted external endpoint without treating URL identity as authorization. @aiUsage HTTPS or private-network HTTP; no credentials, query, fragment, encoded or dot path segments. */
export function parseServiceEndpoint(value: string): ServiceEndpoint {
  const url = new URL(value);
  const rawPath = value.slice(value.indexOf('://') + 3).replace(/^[^/]*/, '') || '/';
  if (/[?#]/.test(value) || !isServiceOrigin(url.origin) || url.username || url.password || url.search || url.hash || rawPath.includes('\\')) throw new TypeError('Select an exact HTTPS or private-network HTTP service endpoint');
  const basePath = normalizeServiceBasePath(rawPath);
  if (url.pathname !== basePath && url.pathname + '/' !== basePath) throw new TypeError('Ambiguous service endpoint');
  return Object.freeze({origin: url.origin, basePath, url: url.origin + basePath});
}

/** @aiPurpose Preserve the old origin parameter as a root mount while accepting explicit prefixed endpoints. @aiUsage Specify exactly one address; origin never accepts a path. */
export function resolveServiceEndpoint(value: {endpoint?: string; origin?: string}): ServiceEndpoint {
  if (value.endpoint !== undefined) {
    if (value.origin !== undefined) throw new TypeError('Specify endpoint or origin, not both');
    return parseServiceEndpoint(value.endpoint);
  }
  if (value.origin === undefined || !isServiceOrigin(value.origin)) throw new TypeError('A service endpoint or exact root origin is required');
  return parseServiceEndpoint(value.origin);
}

/** @aiPurpose Add a canonical relative operation suffix without losing the mount. @aiUsage Encoded record identifiers and query values remain the caller operation contract. */
export function servicePath(endpoint: string | ServiceEndpoint, suffix: string): string {
  const selected = typeof endpoint === 'string' ? parseServiceEndpoint(endpoint) : endpoint;
  if (suffix.startsWith('/') || suffix.includes('\\') || suffix.split('/').some(part => part === '.' || part === '..')) throw new TypeError('Expected a relative service suffix');
  return selected.basePath + suffix;
}
export function serviceUrl(endpoint: string | ServiceEndpoint, suffix: string): string {
  const selected = typeof endpoint === 'string' ? parseServiceEndpoint(endpoint) : endpoint;
  return selected.origin + servicePath(selected, suffix);
}

/** @aiPurpose Project the same mount into every public transport path. @aiUsage Native capabilities receive basePath or their neutral path configuration, never this application type. */
export function createServiceLayout(value: string | ServiceEndpoint) {
  const endpoint = typeof value === 'string' ? parseServiceEndpoint(value) : value;
  const path = (suffix: string) => servicePath(endpoint, suffix);
  return Object.freeze({endpoint: endpoint.url, origin: endpoint.origin, basePath: endpoint.basePath,
    descriptorPath: path(SERVICE_DESCRIPTOR_SUFFIX), feedbackPath: path(FEEDBACK_API_SUFFIX), contextPath: path('api/v1/context/'),
    contractsPath: path('api/contracts/projects/'), uiPath: path(WORKBENCH_UI_SUFFIX), uiAssetsPath: path(WORKBENCH_ASSETS_SUFFIX), browserScriptPath: path(PAGE_SCRIPT_SUFFIX), recordsPath: path('records/'), readerAssetsPath: path('hosted-assets/'),
    native: Object.freeze({basePath: endpoint.basePath, clientPath: path('client'), runtimePath: path('runtime'),
      ticketPath: path('api/v1/connection-tickets'), healthPath: path('health'), devtoolsPath: path('devtools')})});
}
export type ServiceLayout = ReturnType<typeof createServiceLayout>;
/** Translate only a build asset route to the relative path used by the Workbench bundle. */
export function workbenchAssetPath(layout: ServiceLayout, pathname: string): string | undefined {
  if (!pathname.startsWith(layout.uiAssetsPath)) return;
  const filename = pathname.slice(layout.uiAssetsPath.length);
  if (/^[A-Za-z0-9._-]+\.(?:js|css|woff2?|svg|png|webp|jpg|jpeg|gif|wasm)$/.test(filename)) return '/assets/' + filename;
  return undefined;
}
