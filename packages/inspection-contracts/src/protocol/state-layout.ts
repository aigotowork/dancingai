/** Native bounded state-source and copied layout-evidence queries. */
import {z} from 'zod';
import {EvidenceTargetSchema} from './schema/evidence.js';
import {VisualBoxSchema, VisualViewportSchema} from './schema/visual.js';
import {SerializedValueSchema} from './schema/serialized-value.js';
const id = z.string().min(1).max(256).refine(value => value.trim() === value && !value.includes('\0'));
const scope = {projectId: id, sessionId: id};
export const StateSourcesParamsSchema = z.strictObject({});
export const StateSourceSchema = z.strictObject({id, adapter: id, kind: z.enum(['zustand-store', 'react-query-client']), label: z.string().max(256).optional(), version: z.string().max(256).optional()});
export const StateSourcesResultSchema = z.strictObject({...scope, generation: z.number().int().nonnegative(), sources: z.array(StateSourceSchema).max(64)});
export const GlobalStateParamsSchema = z.strictObject({sourceId: id, generation: z.number().int().nonnegative(), maxEntries: z.number().int().min(1).max(64).optional()});
export const GlobalStateResultSchema = z.discriminatedUnion('status', [
  z.strictObject({...scope, status: z.literal('captured'), sourceId: id, generation: z.number().int().nonnegative(), adapter: id, value: SerializedValueSchema, capturedAt: z.number().finite().nonnegative(), limitations: z.array(z.string()).max(16)}),
  z.strictObject({...scope, status: z.literal('unavailable'), sourceId: id, generation: z.number().int().nonnegative(), reason: z.string().max(1024)}),
]);
export const LayoutRelationsParamsSchema = z.strictObject({target: EvidenceTargetSchema, maxBoxes: z.number().int().min(1).max(128).optional(), maxRelations: z.number().int().min(1).max(256).optional()});
export const LayoutRelationSchema = z.strictObject({from: id, to: id, type: z.enum(['above', 'below', 'left', 'right', 'contains', 'overlaps', 'aligned']), distance: z.number().finite().nonnegative().optional(), delta: z.number().finite().optional()});
export const LayoutRelationsResultSchema = z.strictObject({...scope, target: EvidenceTargetSchema, coordinateSpace: z.literal('viewport-css-pixels'), capturedAt: z.number().finite().nonnegative(), viewport: VisualViewportSchema, boxes: z.array(VisualBoxSchema).max(129), relations: z.array(LayoutRelationSchema).max(256), truncated: z.boolean(), limitations: z.array(z.string()).max(32)}).refine(result => {const ids = new Set(result.boxes.map(box => box.id)); return ids.size === result.boxes.length && result.relations.every(relation => ids.has(relation.from) && ids.has(relation.to));});
export type StateSourcesResult = z.infer<typeof StateSourcesResultSchema>;
export type GlobalStateParams = z.infer<typeof GlobalStateParamsSchema>;
export type GlobalStateResult = z.infer<typeof GlobalStateResultSchema>;
export type LayoutRelationsParams = z.infer<typeof LayoutRelationsParamsSchema>;
export type LayoutRelationsResult = z.infer<typeof LayoutRelationsResultSchema>;
