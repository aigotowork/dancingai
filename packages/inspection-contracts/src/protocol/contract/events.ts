/** Native event contracts; event delivery still requires current authenticated socket scope. */
import {z} from 'zod';
import {RPC_EVENTS} from '../transport/catalog.js';
import {isRuntimePresence} from '../transport/runtime-presence.js';
import {isRuntimeCancelRequestEvent} from '../transport/envelope.js';
import {isComponentSelectedEvent, isReviewSelectionEvent} from '../component/overlay.js';
import {ReviewSelectionEventPayloadSchema} from '../schema/component.js';
const id = z.string().min(1).max(256);
export const runtimePresenceSchema = z.object({route: z.string().max(4096).optional(), url: z.string().max(4096).optional(), title: z.string().max(4096).optional(), capabilities: z.array(z.string().min(1).max(256)).max(128), componentReadiness: z.enum(['starting', 'ready', 'unsupported', 'failed'])}).strict().refine((value): boolean => isRuntimePresence(value));
export const componentSelectedEventPayloadSchema = z.object({componentId: id}).strict();
export const componentSelectedEventSchema = z.object({type: z.literal('event'), event: z.literal(RPC_EVENTS.componentSelected), sessionId: id, payload: componentSelectedEventPayloadSchema}).strict().refine((value): boolean => isComponentSelectedEvent(value));
export const reviewSelectionEventPayloadSchema = ReviewSelectionEventPayloadSchema;
export const reviewSelectionEventSchema = z.object({type: z.literal('event'), event: z.literal(RPC_EVENTS.reviewSelection), sessionId: id, payload: reviewSelectionEventPayloadSchema}).strict().refine((value): boolean => isReviewSelectionEvent(value));
export const runtimePresenceEventSchema = z.object({type: z.literal('event'), event: z.literal(RPC_EVENTS.runtimePresence), sessionId: id, payload: runtimePresenceSchema}).strict();
export const runtimeCancelRequestEventSchema = z.object({type: z.literal('event'), event: z.literal(RPC_EVENTS.runtimeCancelRequest), payload: z.object({requestId: id}).strict()}).strict().refine((value): boolean => isRuntimeCancelRequestEvent(value));
export const inspectionEventSchemas = {
  [RPC_EVENTS.runtimePresence]: runtimePresenceEventSchema,
  [RPC_EVENTS.runtimeCancelRequest]: runtimeCancelRequestEventSchema,
  [RPC_EVENTS.componentSelected]: componentSelectedEventSchema,
  [RPC_EVENTS.reviewSelection]: reviewSelectionEventSchema,
};
export const inspectionEventSchema = z.union([runtimePresenceEventSchema, runtimeCancelRequestEventSchema, componentSelectedEventSchema, reviewSelectionEventSchema]);
export type InspectionEvent = z.infer<typeof inspectionEventSchema>;
export type RuntimePresenceEvent = z.infer<typeof runtimePresenceEventSchema>;
