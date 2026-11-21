/** @aiPurpose Own executable finite current-file discussion contracts under original project/generation admission. */
import {oc, type ContractRouterClient} from '@orpc/contract';
import type {ServiceMeta} from '@dancingai/service-contract';
import {z} from 'zod';
import * as s from '@dancingai/feedback/contract';
import {identity, requestIdentity, location, writeResult, addressInput} from '../local-feedback/schema/values.js';
import {grantEnvelopes, grantSchemaDocument, type GrantOperations} from '../local-feedback/schema/wire.js';

export const currentFeedbackLocationSchema = z.discriminatedUnion('state', [
  z.strictObject({state: z.literal('available'), original: z.strictObject({projectId: identity, instanceId: identity, address: z.string()}), location}),
  z.strictObject({state: z.literal('unavailable'), original: z.strictObject({projectId: identity, instanceId: identity, address: z.string()}), reason: z.enum(['not-configured', 'not-admitted'])}),
]);
export const currentFeedbackSessionSchema = z.strictObject({protocol: z.literal('current-feedback/v2'), projectId: identity, instanceId: identity, writable: z.boolean(), knowledge: z.literal('current-content-only')});
export const currentFeedbackReadInputSchema = addressInput.extend({limit: z.number().optional(), refresh: z.literal('force').optional()});
export const currentFeedbackListInputSchema = z.strictObject({limit: z.number().optional(), refresh: z.literal('force').optional()});
export const currentFeedbackPlanInputSchema = z.strictObject({replyTo: z.string(), name: z.string(), content: z.string()});
export const currentFeedbackPlanSchema = z.strictObject({address: z.string(), replyTo: z.string()});
export const currentFeedbackReplyInputSchema = z.strictObject({requestId: requestIdentity, address: z.string(), replyTo: z.string(), content: z.string(), author: z.string().optional()});
export const currentFeedbackReplyResultSchema = z.discriminatedUnion('state', [
  z.strictObject({state: z.literal('saved'), reference: z.string(), nativeResult: writeResult.options[0]}),
  z.strictObject({state: z.literal('refused'), effect: z.literal('none'), message: z.string(), nativeResult: writeResult.nullable()}),
  z.strictObject({state: z.literal('unknown'), originalRequest: currentFeedbackReplyInputSchema, nativeResult: writeResult.nullable()}),
]);
export const currentFeedbackRejectionSchema = z.strictObject({protocol: z.literal('current-feedback/v2'), admitted: z.literal(false), message: z.string()});
const base = oc.$meta<ServiceMeta>({}).errors({FORBIDDEN: {}, UNAVAILABLE: {}});
function operation<I extends z.ZodType, O extends z.ZodType>(input: I, output: O, description: string, effect: 'read' | 'write' = 'read') {
  return base.meta({description, effect, permissions: [effect === 'write' ? 'original-project:reply' : 'original-project:read'], idempotent: effect === 'read', cli: false,
    projectionNotes: [{direction: 'input', path: '', message: 'Original same-Origin project instance, scan, explicit writer and per-I/O grant remain binding-owned. Unknown never authorizes replay.'}]}).input(input).output(output);
}
/** @aiPurpose Describe only finite mounted current discussion operations. @aiUsage Use the admitted project client; no operation accepts a filesystem root or widens the scan. */
export const currentFeedbackContract = {
  locate: operation(addressInput, currentFeedbackLocationSchema, 'Locate only the same original carrier in an already configured native root; navigation grants no access.'),
  list: operation(currentFeedbackListInputSchema, s.queryResponseSchema(s.currentRecordSummarySchema.strict()), 'Observe finite Annotation summaries in the original mounted scan.'),
  read: operation(currentFeedbackReadInputSchema, s.queryResponseSchema(s.currentReadSchema), 'Directly read one original current carrier and footprint.'),
  responses: operation(currentFeedbackReadInputSchema, s.queryResponseSchema(s.responseMatchSchema), 'Observe reverse replies independently of the original carrier read.'),
  discussion: operation(currentFeedbackReadInputSchema, s.currentDiscussionSchema, 'Read owner and reverse replies without conflating their coverage.'),
  planReply: operation(currentFeedbackPlanInputSchema, currentFeedbackPlanSchema, 'Compute an explicit original sibling destination without writing or reserving.'),
  reply: operation(currentFeedbackReplyInputSchema, currentFeedbackReplyResultSchema, 'Create one explicit reply once, retaining original address/content and native unknown effect.', 'write'),
};
const envelope = z.strictObject({protocol: z.literal('current-feedback/v2'), callId: requestIdentity});
const wire = grantEnvelopes(currentFeedbackContract, envelope, envelope);
export const currentFeedbackRequestSchema = wire.request;
export const currentFeedbackResponseSchema = wire.response;
/** @aiPurpose Project the existing same-origin session/RPC routes. @aiUsage x-icomment-instance and live admission remain required by the original binding. */
export const currentFeedbackHttpContract = {
  session: operation(z.strictObject({}), currentFeedbackSessionSchema, 'Discover the original mounted project instance.').route({method: 'GET', path: '/api/v1/current-feedback/session'}),
  rpc: operation(currentFeedbackRequestSchema, currentFeedbackResponseSchema, 'Correlate a finite original current-file call.').route({method: 'POST', path: '/api/v1/current-feedback/rpc'}),
};
export const currentFeedbackWireSchemas = {CurrentFeedbackRequest: currentFeedbackRequestSchema, CurrentFeedbackResponse: currentFeedbackResponseSchema, CurrentFeedbackSession: currentFeedbackSessionSchema, CurrentFeedbackRejection: currentFeedbackRejectionSchema};
export const currentFeedbackSchemaDocument = () => grantSchemaDocument(currentFeedbackWireSchemas, 'urn:harness:current-feedback:v2');
export type CurrentFeedbackOperations = GrantOperations<typeof currentFeedbackContract>;
export type CurrentFeedbackContractClient = ContractRouterClient<typeof currentFeedbackContract>;
export type CurrentFeedbackLocation = z.output<typeof currentFeedbackLocationSchema>;
export type CurrentFeedbackSession = z.output<typeof currentFeedbackSessionSchema>;
export type CurrentFeedbackReadInput = z.output<typeof currentFeedbackReadInputSchema>;
export type CurrentFeedbackListInput = z.output<typeof currentFeedbackListInputSchema>;
export type CurrentFeedbackPlanInput = z.output<typeof currentFeedbackPlanInputSchema>;
export type CurrentFeedbackPlan = z.output<typeof currentFeedbackPlanSchema>;
export type CurrentFeedbackReplyInput = z.output<typeof currentFeedbackReplyInputSchema>;
export type CurrentFeedbackReplyResult = z.output<typeof currentFeedbackReplyResultSchema>;
export type CurrentFeedbackRejection = z.output<typeof currentFeedbackRejectionSchema>;
export type CurrentFeedbackRequest = z.output<typeof currentFeedbackRequestSchema>;
export type CurrentFeedbackResponse = z.output<typeof currentFeedbackResponseSchema>;
