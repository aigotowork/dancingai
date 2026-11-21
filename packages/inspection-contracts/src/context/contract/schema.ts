/** Native portable schemas. Custom refinements preserve byte, complexity and cross-field rules. */
import {z} from 'zod';
import {assertContextSnapshotConstraints, assertContextCaptureConstraints, assertContextLaneConstraints, canonicalContextBase64, validResourceAddress} from '../validation.js';
import {validElementAccessibilityAttribute} from '../snapshot.js';
const finite = z.number();
const integer = z.number().int().nonnegative();
const stamp = z.string().refine(value => Number.isFinite(Date.parse(value)), 'Invalid capture time');
const page = z.object({url: z.url().refine(value => ['http:', 'https:'].includes(new URL(value).protocol)), title: z.string()}).passthrough();
const source = z.object({file: z.string(), line: integer, column: integer.optional()}).passthrough();
const box = z.object({x: finite, y: finite, width: finite, height: finite}).passthrough();
const provenance = z.enum(['dom-derived', 'runtime']);
/** JSON refinements run before recursive parsing to bound cycles, depth and bytes. */
export const contextJsonSchema = z.json();
export const elementSummarySchema = z.object({tag: z.string(), role: z.string().optional(), name: z.string().optional(), text: z.string().max(256).optional()}).passthrough();
export const elementAccessibilitySchema = z.object({description: z.string().max(512).optional(), attributes: z.record(z.string(), z.string().max(512)).refine(value => Object.keys(value).length <= 32 && Object.entries(value).every(([key, item]) => validElementAccessibilityAttribute(key, item))), hidden: z.boolean(), focusable: z.boolean()}).strict();
export const componentRenderedContentSchema = z.object({roots: z.array(z.object({tag: z.string().min(1).max(128), role: z.string().max(512).optional(), name: z.string().max(512).optional(), description: z.string().max(512).optional(), text: z.string().max(4000)}).strict()).max(16), truncated: z.boolean(), gaps: z.array(z.string().max(512)).max(32)}).strict().refine(value => value.roots.reduce((size, root) => size + root.text.length, 0) <= 4000);
/** Exact browser page identity for explicitly selected top-document elements. */
export const feedbackPageUrlSchema = z.string().max(4096).refine(value => {
  try {const url = new URL(value); return (url.protocol === 'http:' || url.protocol === 'https:') && !url.username && !url.password && url.href === value;} catch {return false;}
}, 'Expected an exact HTTP(S) page address without credentials.');
export const feedbackDomIdSchema = z.string().min(1).max(256).regex(/^[^\u0000\t\n\f\r ]+$/u);
export const feedbackPageAnchorSchema = z.strictObject({pageUrl: feedbackPageUrlSchema, domId: feedbackDomIdSchema});
export const elementContextSchema = z.object({kind: z.literal('element'), basis: z.literal('dom-derived'), page, capturedAt: stamp, feedbackAnchor: feedbackPageAnchorSchema.optional(), element: elementSummarySchema.extend({text: z.string().max(4000)}), accessibility: elementAccessibilitySchema.optional(), children: z.array(elementSummarySchema), rect: box.optional(), viewport: z.object({width: finite, height: finite, scrollX: finite, scrollY: finite}).passthrough(), locators: z.array(z.object({kind: z.literal('css'), value: z.string(), matches: integer}).passthrough()), gaps: z.array(z.string())}).passthrough();
export const componentContextSchema = z.object({kind: z.literal('component'), basis: z.literal('runtime'), page, capturedAt: stamp, feedbackAnchor: feedbackPageAnchorSchema.optional(), component: z.object({id: z.string().min(1), displayName: z.string(), parentId: z.string().optional(), source: source.optional()}).passthrough(), scope: z.object({sessionId: z.string().min(1)}).passthrough(), state: contextJsonSchema.optional(), props: contextJsonSchema.optional(), rendered: componentRenderedContentSchema.optional(), gaps: z.array(z.string())}).passthrough();
function constrain(assertion: (value: unknown) => void) {
  return (value: unknown): boolean => {try {assertion(value); return true;} catch {return false;}};
}
export const contextSnapshotSchema = z.union([elementContextSchema, componentContextSchema]).refine(constrain(assertContextSnapshotConstraints), 'Invalid bounded snapshot');
export const contextLaneSchema = z.enum(['summary', 'snapshot', 'structure', 'source', 'state', 'visual']);
export const contextStructureSchema = z.object({basis: provenance, capturedAt: stamp, selectedId: z.string().optional(), nodes: z.array(z.object({id: z.string().min(1).max(512), parentId: z.string().max(512).optional(), label: z.string().max(4096), tag: z.string().min(1).max(128).optional(), semantic: z.boolean().optional(), childCount: integer.optional(), source: source.extend({file: z.string().max(4096)}).optional()}).passthrough()).max(2000), gaps: z.array(z.string())}).passthrough();
const visualFields = {role: z.enum(['selected', 'parent', 'page']).optional(), basis: provenance, capturedAt: stamp, mediaType: z.enum(['image/png', 'image/jpeg', 'image/webp'])};
export const contextResourceAddressSchema = z.string().min(1).max(1024).refine(validResourceAddress, 'Invalid relative Resource address');
export const contextVisualSchema = z.object({...visualFields, base64: z.string().min(1).refine(canonicalContextBase64, 'Invalid original visual bytes')}).passthrough().readonly();
const captureFields = {snapshot: contextSnapshotSchema, structure: contextStructureSchema.optional()};
export const contextCaptureSchema = z.object({...captureFields, visual: z.array(contextVisualSchema).max(4).readonly().optional()}).strict().refine(constrain(assertContextCaptureConstraints), 'Invalid bounded capture').readonly();
export const contextVisualReferenceSchema = z.strictObject({...visualFields, resourceId: contextResourceAddressSchema}).readonly();
/** HTTP callers pass admitted upload references. Capture/export continues to use the native inline value. */
export const contextReferencedCaptureSchema = z.strictObject({...captureFields, visual: z.array(contextVisualReferenceSchema).max(4).readonly().optional()})
  .refine(({visual: _visual, ...capture}) => constrain(assertContextCaptureConstraints)(capture), 'Invalid bounded capture').readonly();
export const contextSummarySchema = z.object({kind: z.enum(['element', 'component']), basis: provenance, page, capturedAt: stamp, label: z.string().max(256), lanes: z.array(contextLaneSchema)}).passthrough().refine(value => value.kind === 'element' ? value.basis === 'dom-derived' : value.basis === 'runtime');
export const contextLaneSchemas = {
  summary: contextSummarySchema,
  snapshot: contextSnapshotSchema,
  structure: contextStructureSchema.refine(constrain(value => assertContextLaneConstraints('structure', value))),
  source,
  state: contextJsonSchema,
  visual: z.array(contextVisualSchema).max(4).readonly().refine(constrain(value => assertContextLaneConstraints('visual', value))),
} as const;
export const contextReferenceSchema = z.object({resourceAddress: contextResourceAddressSchema, summary: contextSummarySchema}).passthrough();
export const contextImportStepSchema = z.object({kind: z.enum(['bytes', 'resource']), address: z.string(), effect: z.enum(['not_attempted', 'none', 'saved', 'unknown']), error: z.object({code: z.string(), message: z.string(), address: z.string().optional()}).passthrough().passthrough().optional()}).passthrough();
export const contextImportResultSchema = z.discriminatedUnion('state', [z.object({state: z.literal('saved'), reference: contextReferenceSchema, steps: z.array(contextImportStepSchema)}).passthrough(), z.object({state: z.literal('failed'), effect: z.enum(['none', 'partial', 'unknown']), message: z.string(), steps: z.array(contextImportStepSchema)}).passthrough()]);
export const contextReadResultSchema = z.union([
  z.object({state: z.literal('available'), resourceAddress: contextResourceAddressSchema, lane: z.literal('summary'), value: contextLaneSchemas.summary}).passthrough(),
z.object({state: z.literal('available'), resourceAddress: contextResourceAddressSchema, lane: z.literal('snapshot'), value: contextLaneSchemas.snapshot}).passthrough(),
z.object({state: z.literal('available'), resourceAddress: contextResourceAddressSchema, lane: z.literal('structure'), value: contextLaneSchemas.structure}).passthrough(),
z.object({state: z.literal('available'), resourceAddress: contextResourceAddressSchema, lane: z.literal('source'), value: contextLaneSchemas.source}).passthrough(),
z.object({state: z.literal('available'), resourceAddress: contextResourceAddressSchema, lane: z.literal('state'), value: contextLaneSchemas.state}).passthrough(),
z.object({state: z.literal('available'), resourceAddress: contextResourceAddressSchema, lane: z.literal('visual'), value: contextLaneSchemas.visual}).passthrough(),
  z.object({state: z.enum(['not-found', 'unavailable']), resourceAddress: contextResourceAddressSchema, lane: contextLaneSchema, message: z.string()}).passthrough(),
]);
export const inspectionStructureSchema = z.object({basis: provenance, capturedAt: stamp, nodes: z.array(contextStructureSchema.shape.nodes.element.extend({provenance, box: box.optional()})).max(2000), truncated: z.boolean(), gaps: z.array(z.string())}).passthrough();
