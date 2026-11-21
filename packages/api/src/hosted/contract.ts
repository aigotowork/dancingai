/** @aiPurpose Derive saved-record Feedback envelopes from executable contracts and native schema values. */
import {z} from 'zod';
import {oc} from '@orpc/contract';
import {feedbackContract} from '@dancingai/feedback/contract';
import * as native from '@dancingai/feedback/contract/schemas';
import type {FeedbackOwner} from '@dancingai/feedback/node';
import type {ServiceMeta} from '@dancingai/service-contract';
const base = oc.$meta<ServiceMeta>({});
const responseDraft = z.looseObject({...native.commonShape, address: z.string(), to: z.string(), content: z.string(), outputs: z.array(z.string()).exactOptional()}).and(native.jsonObjectSchema);
/** @aiPurpose Retain six saved-record projections with their original transport fields and native results. @aiUsage Full Service calls use apiContract.feedback; this finite reader/browser projection remains distinct. */
export const hostedFeedbackContract = {
  create: feedbackContract.records.create,
  reply: base.meta({effect: 'write'}).input(responseDraft).output(feedbackContract.records.create['~orpc'].outputSchema!),
  importResource: base.meta({effect: 'write'}).input(z.strictObject({name: z.string(), mediaType: z.string(), base64: z.string(), source: native.jsonObjectSchema.optional(), description: z.string().optional()})).output(feedbackContract.resources.import['~orpc'].outputSchema!),
  read: base.meta({effect: 'read'}).input(z.strictObject({address: z.string()})).output(feedbackContract.records.read['~orpc'].outputSchema!),
  discussion: base.meta({effect: 'read'}).input(z.strictObject({address: z.string(), limit: z.number().int().min(1).max(100).optional()})).output(feedbackContract.discussion.read['~orpc'].outputSchema!),
  resources: base.meta({effect: 'read'}).input(z.strictObject({address: z.string()})).output(feedbackContract.resources.list['~orpc'].outputSchema!),
};
export type FeedbackOperation = keyof typeof hostedFeedbackContract;
export type FeedbackOperations = {[K in FeedbackOperation]: {input: z.input<NonNullable<(typeof hostedFeedbackContract)[K]['~orpc']['inputSchema']>>; result: z.output<NonNullable<(typeof hostedFeedbackContract)[K]['~orpc']['outputSchema']>>}};
const requestId = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
export const feedbackRequestSchema = z.union(Object.entries(hostedFeedbackContract).map(([operation, procedure]) => z.strictObject({operation: z.literal(operation), requestId, input: procedure['~orpc'].inputSchema!})) as unknown as [z.ZodType, z.ZodType, ...z.ZodType[]]);
export const feedbackResponseSchema = z.union(Object.entries(hostedFeedbackContract).map(([operation, procedure]) => z.strictObject({state: z.literal('returned'), operation: z.literal(operation), requestId, result: procedure['~orpc'].outputSchema!})) as unknown as [z.ZodType, z.ZodType, ...z.ZodType[]]);
export const feedbackRefusalSchema = z.strictObject({state: z.literal('refused'), code: z.string()});
export const feedbackUnknownSchema = z.strictObject({state: z.literal('unknown'), code: z.string()});
export type FeedbackRequest = {[K in FeedbackOperation]: {operation: K; requestId: string; input: FeedbackOperations[K]['input']}}[FeedbackOperation];
export type FeedbackResponse = {[K in FeedbackOperation]: {state: 'returned'; operation: K; requestId: string; result: FeedbackOperations[K]['result']}}[FeedbackOperation];
export type FeedbackRefusal = z.infer<typeof feedbackRefusalSchema>;
export type FeedbackUnknown = z.infer<typeof feedbackUnknownSchema>;
export type FeedbackProject = {projectId: string; database: string; workspaceRoot: string; maxRecords?: number};
export type {FeedbackOwner};
