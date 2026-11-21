/** @aiPurpose Declare the page capability surface using original domain schemas and native oRPC procedures. */
import {oc, type ContractRouterClient} from '@orpc/contract';
import {z} from 'zod';
import type {ServiceMeta} from '@dancingai/service-contract';
import type {CssPageTokens, CssElementStyles, CssOverrideResult} from '@icomment/sources/browser';
import {contextCaptureSchema, contextSnapshotSchema, inspectionStructureSchema, contextLaneSchema} from '@dancingai/inspection-contracts/context';
import {inspectionContract} from '@dancingai/inspection-contracts/protocol';
import {feedbackServiceContract} from '@dancingai/api/feedback';
import {objectContract} from './objects/contract.js';
import {localSnapshotSchema as localSnapshot, localDetailSchema as localDetail, resourceInfoSchema as resourceInfo} from './value-schemas.js';
import {notesContract, promptResourceInputSchema, requestIdSchema} from '../feedback-ui/context-composer/native-contract.js';

const base = oc.$meta<ServiceMeta>({}).errors({UNAVAILABLE: {}, STALE_SCOPE: {}, NOT_FOUND: {}, LIMIT: {}, CONFLICT: {}});
const empty = z.strictObject({});
const text = z.string();
const id = text.min(1).max(512);
export const targetSchema = z.strictObject({kind: z.enum(['html', 'component']), id, scopeId: id});
const targetInput = z.strictObject({target: targetSchema});
const box = z.object({x: z.number(), y: z.number(), width: z.number(), height: z.number()});
export const panelSchema = z.enum(['html', 'runtime', 'css', 'objects', 'notes']);
const effect = (description: string, effects: NonNullable<ServiceMeta['effects']>) => base.meta({description, effect: effects.some(value => value !== 'observe') ? 'write' : 'read', effects, cli: false});
const read = (description: string) => effect(description, ['observe']);
const property = z.object({property: text, value: text});
const declaration = z.object({value: text, priority: z.enum(['', 'important']), source: z.enum(['inline', 'stylesheet']), selector: text.optional(), href: text.optional(), rulePath: z.array(z.number()).optional(), conditions: z.array(text)});
const gap = z.object({code: z.enum(['limit', 'stylesheet-inaccessible', 'shadow-excluded']), message: text, href: text.optional()});
const theme = z.object({id: text, target: z.enum(['root', 'body']), attribute: text, value: text, values: z.array(text)});
const pageCss: z.ZodType<CssPageTokens> = z.object({kind: z.literal('page-tokens'), capturedAt: text, resolvedOn: z.literal('document-element'), tokens: z.array(z.object({name: text, rootValue: text.optional(), declarations: z.array(declaration), usedBy: z.array(text)})), themes: z.array(theme), gaps: z.array(gap)});
const elementCss: z.ZodType<CssElementStyles> = z.object({kind: z.literal('element-styles'), capturedAt: text, tagName: text, groups: z.record(z.enum(['layout', 'spacing', 'typography', 'colors', 'background', 'borders', 'radius', 'shadow', 'motion']), z.array(property)), customProperties: z.array(property), declarations: z.array(declaration.extend({property: text, properties: z.array(text), references: z.array(property)})), gaps: z.array(gap)});
const previewResult: z.ZodType<CssOverrideResult> = z.object({changed: z.array(text), preserved: z.array(text)});
const previewInput = z.strictObject({previewId: id});
const schemaValue = z.record(text, z.json());
const descriptionInput = z.strictObject({capability: id.optional(), method: id.optional(), schemas: z.boolean().optional()});
const descriptionOutput = z.object({operations: z.array(z.object({id, path: z.array(text), metadata: schemaValue, route: schemaValue, inputSchema: schemaValue.optional(), outputSchema: schemaValue.optional(), errors: z.array(z.object({code: text, status: z.number().optional(), message: text.optional(), dataSchema: schemaValue.optional()})), availability: z.union([z.object({status: z.literal('available')}), z.object({status: z.literal('unavailable'), reason: text})])})), diagnostics: z.array(z.object({operationId: text, severity: z.enum(['warning', 'error']), code: text, location: text, message: text}))});

type Native = typeof inspectionContract;
type SessionMethod = Exclude<{[K in keyof Native]: 'sessionId' extends keyof z.input<NonNullable<Native[K]['~orpc']['inputSchema']>> ? K : never}[keyof Native], 'prove_runtime_document'>;
/** Native session procedures only; account/project/credential administration never enters the page API. */
export const pageRuntimeContract = Object.fromEntries(Object.entries(inspectionContract).filter(([method, procedure]) => method !== 'prove_runtime_document' && 'sessionId' in procedure['~orpc'].inputSchema!.shape)) as Pick<Native, SessionMethod>;

const runtimeSurfaceContract = {
  getInfo: read('Read the original admitted Runtime scope; native RPC input uses its exact sessionId').input(empty).output(z.object({scopeId: id, sessionId: id, projectId: text.optional(), capabilities: z.array(text)})),
  capture: read('Freeze component context from the current admitted Runtime scope').input(targetInput).output(contextCaptureSchema),
  readStructure: read('Read bounded Runtime structure using the original provider').input(z.strictObject({rootId: id.optional(), depth: z.number().int().min(1).max(2000).optional(), technical: z.boolean().optional()})).output(inspectionStructureSchema),
  local: {
    list: read('Observe bounded local React components and available descendant-DOM viewport bounds without instrumentation; IDs belong to this observer only').input(empty).output(z.object({scopeId: id, snapshot: localSnapshot})),
    getAtPoint: read('Resolve local React ownership through the original DOM hit and same observer; tool roots and unrelated DOM have no component').input(z.strictObject({x: z.number().finite(), y: z.number().finite()})).output(z.strictObject({scopeId: id, id: id.nullable()})),
    readBox: read('Read the selected original local React component descendant-DOM viewport bounds; null means no measurable host box').input(z.strictObject({scopeId: id, id})).output(z.strictObject({box: box.nullable()})),
    read: read('Read current local React props/state slots and explicit observation gaps').input(z.strictObject({scopeId: id, id})).output(localDetail),
    capture: read('Freeze actual local React detail as JSON material; no source identity is synthesized').input(z.strictObject({scopeId: id, id})).output(promptResourceInputSchema),
  },
  rpc: pageRuntimeContract,
};

/** @aiPurpose Own the callable Page API. @aiUsage New domain methods belong here or in their original imported contract, never in a parallel manifest. */
const domainContract = {
  discovery: {
    describe: read('Discover native methods, schemas, errors, effects and current provider availability; schemas are opt-in except for an exact method').input(descriptionInput).output(descriptionOutput),
    getStatus: read('Read exact Document identity, URL and current Runtime admission without mounting Notes').input(empty).output(z.object({apiVersion: z.literal('1'), documentId: id, url: text, title: text, current: z.boolean(), runtime: z.enum(['available', 'unavailable'])})),
    whenReady: read('Wait at most 30 seconds for all requested capability prefixes or exact method names; unknown names remain unavailable').input(z.strictObject({capabilities: z.array(id).max(64).optional(), timeoutMs: z.number().int().min(0).max(30000).optional()})).output(z.object({ready: z.boolean(), unavailable: z.array(text)})),
  },
  html: {
    readStructure: read('Read bounded DOM-derived structure from the original HTML provider').input(z.strictObject({root: targetSchema.optional(), depth: z.number().int().min(1).max(2000).optional(), technical: z.boolean().optional()})).output(inspectionStructureSchema),
    query: read('Find bounded page-owned HTML targets; selector is CSS and tool UI is excluded').input(z.strictObject({selector: text.min(1).max(4096), limit: z.number().int().min(1).max(1000).optional()})).output(z.object({items: z.array(z.object({target: targetSchema, tag: text, text: text})), truncated: z.boolean()})),
    readTarget: read('Read original bounded element context; never return a live DOM handle').input(targetInput).output(contextSnapshotSchema),
    getTargetAtPoint: read('Resolve a page-owned element at viewport CSS pixel coordinates').input(z.strictObject({x: z.number(), y: z.number()})).output(z.object({target: targetSchema.nullable()})),
    readBox: read('Read viewport CSS pixel bounds for the original element').input(targetInput).output(z.object({target: targetSchema, box, capturedAt: text})),
    readAccessibility: read('Read DOM-derived accessibility attributes and text; this is not the browser accessibility tree').input(targetInput).output(z.object({target: targetSchema, role: text.nullable(), label: text.nullable(), labelledBy: text.nullable(), description: text.nullable(), hidden: z.boolean(), disabled: z.boolean(), tabIndex: z.number().int(), text, basis: z.literal('dom-derived')})),
    capture: read('Freeze original element context, structure and available visuals; optional screenshotRole captures only that image scope').input(z.strictObject({target: targetSchema, screenshotRole: z.enum(['selected', 'parent', 'page']).optional()})).output(contextCaptureSchema),
    capturePage: read('Capture page structure or available screenshot without selecting an element').input(z.strictObject({kind: z.enum(['structure', 'screenshot'])})).output(contextCaptureSchema),
  },
  feedback: feedbackServiceContract,
  notes: {
    ...notesContract,
    lookupRequest: read('Look up the original Notes session request without replaying effects').input(z.strictObject({requestId: requestIdSchema})).output(z.union([z.object({requestId: text, state: z.literal('accepted'), ownerId: text, value: z.json().optional()}), z.object({requestId: text, state: z.enum(['rejected', 'unknown']), message: text})])),
    acknowledge: effect('Release a known original result; its ID remains a non-replayable tombstone', ['draft']).input(z.strictObject({requestId: requestIdSchema})).output(z.object({acknowledged: z.boolean()})),
  },
  css: {
    readPage: read('Read bounded original page variables, themes and declaration evidence').input(empty).output(pageCss),
    readTarget: read('Read bounded element styles, declarations and resolved custom properties').input(targetInput).output(elementCss),
    capture: read('Freeze current page or HTML styles as portable JSON material for Notes').input(z.strictObject({target: targetSchema.optional()})).output(promptResourceInputSchema),
    preview: {
      create: effect('Borrow a transient original Element override lease', ['preview']).input(z.strictObject({target: targetSchema.optional()})).output(z.object({previewId: id})),
      apply: effect('Apply a complete validated CSS override batch to this caller-owned preview', ['preview']).input(z.strictObject({previewId: id, values: z.array(property.extend({priority: z.enum(['', 'important']).optional()})).max(256)})).output(previewResult),
      read: read('Read this preview batch and current original styles, including concurrent edits').input(previewInput).output(z.object({previewId: id, values: z.array(property.extend({priority: z.enum(['', 'important']).optional()})), styles: elementCss})),
      reset: effect('Reset only values still owned by this preview; preserve concurrent page edits', ['preview']).input(previewInput).output(previewResult),
      release: effect('Release this preview and restore only still-owned changes', ['preview']).input(previewInput).output(previewResult),
    },
    theme: {
      create: effect('Borrow one transient theme lease over choices observed on this page', ['preview']).input(empty).output(z.object({previewId: id, choices: z.array(theme)})),
      apply: effect('Apply one previously observed theme choice through the original lease', ['preview']).input(z.strictObject({previewId: id, id, value: text.max(128)})).output(previewResult),
      reset: effect('Restore owned theme choices, preserving concurrent page changes', ['preview']).input(previewInput).output(previewResult),
      release: effect('Release this theme lease and restore its owned choices', ['preview']).input(previewInput).output(previewResult),
    },
  },
  resources: {
    captureConsole: read('Freeze available original Console errors as text material, retaining collection limits and gaps; never recover earlier history').input(empty).output(promptResourceInputSchema),
    list: read('List current Notes materials and explicitly imported local resources without bytes').input(z.strictObject({offset: z.number().int().nonnegative().optional(), limit: z.number().int().min(1).max(100).optional()})).output(z.object({items: z.array(resourceInfo), nextOffset: z.number().int().nullable()})),
    stat: read('Read resource metadata without recapturing or uploading').input(z.strictObject({id})).output(resourceInfo),
    read: read('Read a frozen capture lane or bounded UTF-8 attachment text; offsets for attachments are bytes').input(z.strictObject({id, lane: contextLaneSchema.optional(), offset: z.number().int().nonnegative().optional(), maxBytes: z.number().int().min(1).max(1048576).optional()})).output(z.object({id, value: z.json(), nextOffset: z.number().int().nullable(), truncated: z.boolean()})),
    readBytes: read('Read bounded original attachment bytes as base64; never fetch arbitrary URLs').input(z.strictObject({id, offset: z.number().int().nonnegative().optional(), maxBytes: z.number().int().min(1).max(1048576).optional()})).output(z.object({id, mediaType: text, base64: text, totalBytes: z.number().int(), nextOffset: z.number().int().nullable()})),
    import: effect('Import local frozen capture or supplied bytes; no Notes insertion, retention or upload', ['draft']).input(z.union([z.strictObject({capture: contextCaptureSchema}), z.strictObject({resource: promptResourceInputSchema})])).output(resourceInfo),
  },
  panels: {
    list: read('Observe current original Workspace panel state').input(empty).output(z.object({items: z.array(z.object({panel: panelSchema, open: z.boolean(), compact: z.boolean(), active: z.boolean()}))})),
    open: effect('Open and activate the original panel', ['presentation']).input(z.strictObject({panel: panelSchema})).output(z.object({accepted: z.boolean()})),
    collapse: effect('Collapse the original panel without clearing its content', ['presentation']).input(z.strictObject({panel: panelSchema})).output(z.object({accepted: z.boolean()})),
    startPicking: effect('Start original exclusive HTML/Runtime picking', ['presentation']).input(z.strictObject({panel: z.enum(['html', 'runtime'])})).output(z.object({accepted: z.boolean()})),
    cancelPicking: effect('Cancel original picking and release interaction', ['presentation']).input(empty).output(z.object({accepted: z.boolean()})),
    focus: effect('Open the original panel and focus its first interactive control', ['presentation']).input(z.strictObject({panel: panelSchema})).output(z.object({accepted: z.boolean()})),
    select: effect('Select an original scoped target in the actual inspector', ['presentation']).input(targetInput).output(z.object({accepted: z.boolean()})),
    highlight: effect('Paint a borrowed scoped target without changing application state; null releases this API highlight', ['presentation']).input(z.strictObject({target: targetSchema.nullable()})).output(z.object({accepted: z.boolean()})),
  },
  events: {
    read: read('Read bounded capability events; expired cursors are explicitly marked').input(z.strictObject({after: z.number().int().nonnegative().optional(), limit: z.number().int().min(1).max(100).optional()})).output(z.object({items: z.array(z.object({cursor: z.number().int(), type: text, at: text, data: z.json()})), cursor: z.number().int(), expired: z.boolean()})),
  },
};
export const pageCapabilityContract: typeof domainContract & {runtime: typeof runtimeSurfaceContract; objects: typeof objectContract} = {...domainContract, runtime: runtimeSurfaceContract, objects: objectContract};
export type PageCapabilityClient = ContractRouterClient<typeof pageCapabilityContract>;
export type PageTarget = z.infer<typeof targetSchema>;
