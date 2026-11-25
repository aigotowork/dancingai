/** @aiPurpose Publish location and Workbench bootstrap values without grants or private configuration. */
import {z} from 'zod';
import {createServiceLayout, parseServiceEndpoint} from './endpoint.js';
import {projectMount} from './projects.js';

export const SERVICE_PROTOCOL = 'feedback-service/v5' as const;
export const BROWSER_EXTENSION_FILENAME = 'dancingai-browser-extension.zip';
export const BROWSER_EXTENSION_SUFFIX = 'tools/' + BROWSER_EXTENSION_FILENAME;
export const WORKBENCH_BOOTSTRAP_ID = 'inspection-service-bootstrap';
export const serviceEndpointSchema = z.string().refine(value => {try {return parseServiceEndpoint(value).url === value;} catch {return false;}}, 'Expected canonical service endpoint');
export const servicePathSchema = z.string().regex(/^\/(?!\/)[^?#\\]*$/);
export const serviceProfileSchema = z.enum(['feedback-only', 'inspection']);
export const serviceAccessSchema = z.strictObject({mode: z.enum(['session', 'public', 'token', 'native'])});
export const serviceDescriptorSchema = z.strictObject({protocol: z.literal(SERVICE_PROTOCOL), endpoint: serviceEndpointSchema,
  server: z.strictObject({id: z.string().min(1).max(64), name: z.string().min(1)}), profile: serviceProfileSchema,
  capabilities: z.strictObject({feedback: z.literal(true), context: z.literal(true), inspection: z.boolean(), observeCurrent: z.boolean()})});
export const workbenchBootstrapSchema = z.strictObject({protocol: z.literal(SERVICE_PROTOCOL), endpoint: serviceEndpointSchema,
  uiBase: servicePathSchema, server: serviceDescriptorSchema.shape.server, profile: serviceProfileSchema, access: serviceAccessSchema,
  managedBase: serviceEndpointSchema.optional(), accounts: z.literal(true).optional(), browserExtension: z.literal(true).optional(), selfFeedbackEndpoint: serviceEndpointSchema.optional()});
export const serviceLocatorSchema = z.strictObject({protocol: z.literal('inspection-locator/v1'), endpoints: z.array(serviceEndpointSchema).max(32)});
export type ServiceDescriptor = z.infer<typeof serviceDescriptorSchema>;
export type WorkbenchBootstrap = z.infer<typeof workbenchBootstrapSchema>;
export type ServiceLocator = z.infer<typeof serviceLocatorSchema>;
export type ServiceAccess = z.infer<typeof serviceAccessSchema>;
export function managedServiceDescriptor(endpoint: string, server: ServiceDescriptor['server']) {
  return {protocol: SERVICE_PROTOCOL, endpoint, server, mode: 'managed'} as const;
}
export function managedWorkbenchBootstrap(base: string, endpoint: string, server: ServiceDescriptor['server'], accounts = false): WorkbenchBootstrap {
  const layout = createServiceLayout(endpoint);
  return {protocol: SERVICE_PROTOCOL, endpoint: layout.endpoint, uiBase: layout.uiPath, server, profile: 'feedback-only',
    access: {mode: accounts ? 'session' : 'token'}, managedBase: base, ...(accounts ? {accounts: true} : {})};
}
function validateWorkbenchLocation(value: WorkbenchBootstrap) {
  const layout = createServiceLayout(value.endpoint);
  if (value.uiBase !== layout.uiPath) throw new TypeError('Workbench endpoint and uiBase differ');
  if (value.browserExtension && value.managedBase === undefined) throw new TypeError('Workbench extension download requires a managed service');
  if (value.accounts && value.managedBase === undefined) throw new TypeError('Workbench accounts require a managed service');
  if (value.selfFeedbackEndpoint !== undefined) {
    const feedback = parseServiceEndpoint(value.selfFeedbackEndpoint);
    const target = value.managedBase && projectMount(value.managedBase, feedback.basePath);
    if (!target || target.endpoint !== feedback.url) throw new TypeError('Workbench feedback must target a project on the managed service');
  }
  if (value.managedBase !== undefined) {
    const base = parseServiceEndpoint(value.managedBase);
    const selected = projectMount(base.url, layout.basePath);
    if (base.origin !== layout.origin || (base.url !== layout.endpoint && (!selected || selected.suffix !== '' || selected.endpoint !== layout.endpoint)) ||
      value.access.mode !== (value.accounts ? 'session' : 'token'))
      throw new TypeError('Managed Workbench location differs from its project');
  }
}
/** The finite DOM surface this parser reads; also available to Node hosts without a DOM library. */
export type WorkbenchBootstrapDocument = {
  getElementById(id: string): {getAttribute(name: string): string | null; readonly textContent: string | null} | null;
};

/** @aiPurpose Read the finite non-executable Workbench bootstrap. @aiUsage Missing bootstrap returns undefined; invalid/mismatched data refuses admission rather than guessing another service. */
export function readWorkbenchBootstrap(document: WorkbenchBootstrapDocument): WorkbenchBootstrap | undefined {
  const element = document.getElementById(WORKBENCH_BOOTSTRAP_ID);
  if (!element) return undefined;
  if (element.getAttribute('type') !== 'application/json' || (element.textContent?.length ?? 0) > 65536) throw new TypeError('Invalid Workbench bootstrap element');
  const value = workbenchBootstrapSchema.parse(JSON.parse(element.textContent ?? ''));
  validateWorkbenchLocation(value);
  return value;
}

/** @aiPurpose Generate a root locator from the same configured endpoints. @aiUsage The host explicitly serves it at /.well-known/inspection; the child router never registers it. */
export function createServiceLocator(endpoints: readonly string[]): ServiceLocator {
  return serviceLocatorSchema.parse({protocol: 'inspection-locator/v1', endpoints: [...new Set(endpoints.map(value => parseServiceEndpoint(value).url))]});
}
const html = (value: string) => value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** @aiPurpose Give an inspected page one inert endpoint hint. @aiUsage This is location metadata and contains no authority or credentials. */
export function serviceMetadata(endpoint: string): string {
  return `<link rel="inspection-service" href="${html(parseServiceEndpoint(endpoint).url)}">`;
}
/** @aiPurpose Serialize non-executable bootstrap JSON safely inside HTML. @aiUsage Insert once before the Workbench module; never supply secrets in this finite schema. */
export function renderWorkbenchBootstrap(value: WorkbenchBootstrap): string {
  const checked = workbenchBootstrapSchema.parse(value);
  validateWorkbenchLocation(checked);
  const json = JSON.stringify(checked).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  return `<script type="application/json" id="${WORKBENCH_BOOTSTRAP_ID}">${json}</script>`;
}

/** Mount the same built index in both hosts without putting credentials in HTML. */
export function insertWorkbenchBootstrap(html: string, bootstrap: WorkbenchBootstrap): string {
  const tag = renderWorkbenchBootstrap(bootstrap), head = /<head(?:\s[^>]*)?>/i;
  return head.test(html) ? html.replace(head, match => match + tag) : tag + html;
}
