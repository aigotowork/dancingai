/** @aiPurpose Own portable space/request values as executable schemas, borrowing native Feedback and Context payloads. */
import {z} from 'zod';
import {feedbackSourceCaptureSchema, feedbackSourceResolutionSchema, sourceBuildSchema, sourceBuildSummarySchema, sourceBuildCursorSchema} from './source-position.js';
import {oc} from '@orpc/contract';
import type {ServiceMeta} from '@dancingai/service-contract';
import * as native from '@dancingai/feedback/contract/schemas';
import {feedbackObservationInputSchema, feedbackObservationResultSchema} from '@dancingai/feedback/contract';
import {contextContract, contextReferenceSchema, feedbackPageAnchorSchema, feedbackPageUrlSchema, feedbackDomIdSchema} from '@dancingai/inspection-contracts/context';
import {SERVICE_PROTOCOL, serviceEndpointSchema, servicePathSchema, serviceAccessSchema, serviceProfileSchema} from '../service/descriptor.js';
import {attachmentUploadIntent, attachmentUploadResult} from './attachment-upload-contract.js';
import {FEEDBACK_API_SUFFIX} from '../service/endpoint.js';

const text = z.string().min(1), spaceId = text.max(64);
const addressMaxBytes = 16384, addressEncoder = new TextEncoder(), addressDecoder = new TextDecoder('utf-8', {fatal: true, ignoreBOM: true});
// Match native SQLite keys and current-observation positions without changing identity spelling.
// The provider still owns canonical syntax, existence and record admission.
const address = text.max(addressMaxBytes).refine(value => {
  const bytes = addressEncoder.encode(value);
  return bytes.byteLength <= addressMaxBytes && addressDecoder.decode(bytes) === value;
}, 'Expected an unchanged well-formed Unicode address of at most 16384 UTF-8 bytes.')
  .describe('Opaque provider identity: nonempty well-formed Unicode, at most 16384 UTF-8 bytes; never trim, normalize or URL-decode.');
const requestId = z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/);
const body = z.string().max(262144);
const hasMaterial = (value: {body: string; attachmentRefs?: unknown[] | undefined; contextRefs?: unknown[] | undefined}) =>
  !!value.body.trim() || !!value.attachmentRefs?.length || !!value.contextRefs?.length;
const contextRead = contextContract.read['~orpc'].outputSchema!;
const reference = contextReferenceSchema;
const target = z.strictObject({kind: z.enum(['url', 'resource']), ref: z.string()});
const attachmentReference = z.strictObject({resourceId: address});
const attachmentRefs = z.array(attachmentReference).max(16).refine(items => new Set(items.map(item => item.resourceId)).size === items.length, 'Duplicate uploaded attachment');
const contextLink = z.strictObject({markerId: z.number().int().min(1).max(1000000), reference});
const create = z.strictObject({spaceId, requestId, body, title: text.refine(value => !!value.trim() && [...value].length <= 200, 'Title must contain at most 200 Unicode code points').optional(), target: target.optional(), contextRefs: z.array(contextLink).max(200).refine(items => new Set(items.map(item => item.markerId)).size === items.length, 'Duplicate marker'), attachmentRefs: attachmentRefs.optional(), author: z.string().optional()}).refine(hasMaterial, 'Body or actual material required');
const reply = z.strictObject({spaceId, feedbackId: address, requestId, body, contextRefs: z.array(contextLink).max(200).refine(items => new Set(items.map(item => item.markerId)).size === items.length, 'Duplicate marker').optional(), attachmentRefs: attachmentRefs.optional(), author: z.string().optional()}).refine(hasMaterial, 'Body or actual material required');
const status = z.strictObject({spaceId, feedbackId: address, requestId, status: text.max(200).refine(value => !!value.trim(), 'Nonblank status required')});
const pageAnchors = z.array(feedbackPageAnchorSchema).min(1).max(200).refine(items => new Set(items.map(item => JSON.stringify([item.pageUrl, item.domId]))).size === items.length, 'Duplicate page anchor');
const pageFeedback = z.strictObject({serverId: text, spaceId, pageUrl: feedbackPageUrlSchema, complete: z.boolean(), items: z.array(z.strictObject({
  feedbackId: address, domIds: z.array(feedbackDomIdSchema).min(1).max(200), title: z.string().optional(), status: z.string().optional(),
})).max(200)});
const comment = z.strictObject({clientId: requestId.optional(), pageAnchors: pageAnchors.optional(), sourceBuild: sourceBuildSchema.optional(), sourceCapture: feedbackSourceCaptureSchema.optional(), body, title: text.max(200).optional(), target: target.optional(), contextRefs: z.array(contextLink).max(200).refine(items => new Set(items.map(item => item.markerId)).size === items.length, 'Duplicate marker'), attachmentRefs: attachmentRefs.optional()}).refine(hasMaterial, 'Body or actual material required');
const conversation = z.strictObject({clientId: requestId.optional(), conversationId: address.optional(), title: text.max(200).optional(), target: target.optional(), comments: z.array(comment).min(1).max(100)});
const submit = z.strictObject({spaceId, requestId, conversations: z.array(conversation).min(1).max(100)}).superRefine((input, ctx) => {
  if (input.conversations.reduce((count, item) => count + item.comments.length, 0) > 100) ctx.addIssue({code: 'custom', message: 'At most 100 comments per submission'});
  const ids = input.conversations.flatMap((item, index) => [item.clientId ?? String(index)]);
  if (new Set(ids).size !== ids.length) ctx.addIssue({code: 'custom', message: 'Duplicate conversation clientId'});
  for (const item of input.conversations) {
    const ids = item.comments.map((comment, index) => comment.clientId ?? String(index));
    if (new Set(ids).size !== ids.length) ctx.addIssue({code: 'custom', message: 'Duplicate comment clientId'});
  }
});
const refusalCode = z.enum(['request-conflict', 'object-unavailable', 'operation-denied']);
const submission = z.object({serverId: text, spaceId, originalRequest: submit}).and(z.union([
  z.object({state: z.literal('returned'), result: native.conversationDeliverySchema}),
  z.object({state: z.literal('refused'), effect: z.literal('none'), code: refusalCode.optional(), message: z.string()}),
  z.object({state: z.literal('unknown')}),
]));
const mutationIntent = z.union([create, reply, status]);
const mutation = z.union([
  z.strictObject({state: z.literal('saved'), serverId: text, spaceId, feedbackId: address, responseId: address.optional(), originalRequest: mutationIntent.optional(), delivery: native.conversationDeliverySchema.optional()}),
  z.strictObject({state: z.literal('refused'), effect: z.literal('none'), code: refusalCode.optional(), message: z.string(), originalRequest: mutationIntent}),
  z.strictObject({state: z.literal('unknown'), originalRequest: mutationIntent, delivery: native.conversationDeliverySchema.optional()}),
]);
const decisionSelection = native.currentDecisionSelectionSchema.extend({spaceId});
const decisionInput = native.currentDecisionInputSchema.omit({address: true}).extend({spaceId, requestId, author: text.max(256).refine(value => !!value.trim(), 'Nonblank author required'), explanation: z.string().max(262144)});
const decideInput = decisionInput.extend({choice: z.enum(['confirm', 'reopen'])});
const handling = z.object({serverId: text, spaceId, originalRequest: z.union([decisionInput, decideInput])}).and(z.union([
  z.object({state: z.literal('returned'), result: native.currentDecisionResultSchema}),
  z.object({state: z.literal('refused'), effect: z.literal('none'), code: refusalCode.optional(), message: z.string()}),
  z.object({state: z.literal('unknown')}),
]));
const capabilities = z.strictObject({create: z.boolean(), reply: z.boolean(), setStatus: z.boolean(), handling: z.boolean(), observeCurrent: z.boolean(), attachmentUpload: z.boolean()});
const inspection = z.union([
  z.strictObject({mode: z.literal('local'), clientPath: z.string().optional(), contextPath: z.string().optional(),
    /** Explicit host disclosure policy; absence never grants export from a readable Runtime. */
    feedbackExport: z.strictObject({projectId: text, spaceId, fields: z.array(z.enum(['identity', 'state', 'source'])).min(1).max(3)
      .refine(fields => new Set(fields).size === fields.length, 'Duplicate Native export field')}).optional()}),
  z.strictObject({mode: z.literal('authenticated'), profile: z.literal('durable-v1'), contextPath: servicePathSchema, clientPath: servicePathSchema, runtimePath: servicePathSchema, ticketPath: servicePathSchema, spaceBindings: z.array(z.strictObject({spaceId, projectId: text}))}),
]);
const discovery = z.strictObject({protocol: z.literal(SERVICE_PROTOCOL), endpoint: serviceEndpointSchema.nullable(), profile: serviceProfileSchema,
  server: z.strictObject({id: text, name: text}), actor: z.strictObject({id: text, displayName: z.string().optional()}),
  spaces: z.array(z.strictObject({id: spaceId, name: text, capabilities})), access: serviceAccessSchema.optional(), inspection: inspection.optional()});
const attachments = z.strictObject({items: z.array(z.strictObject({ref: z.string(), resourceId: z.string().optional(), name: z.string().optional(), mediaType: z.string().optional(), error: z.string().optional()})), complete: z.boolean(), message: z.string().optional()});
const subject = z.strictObject({serverId: text, spaceId, feedbackId: address, record: native.currentReadSchema, attachments});
const record = subject.extend({discussion: native.currentDiscussionSchema});
const discussion = z.strictObject({serverId: text, spaceId, feedbackId: address, responses: native.currentDiscussionSchema.shape.responses});
const selectedFeedback = z.strictObject({spaceId, feedbackId: address});
const sourcePositions = selectedFeedback.extend({serverId: text, positions: z.array(feedbackSourceResolutionSchema).max(16)});
const sourceBuildsInput = z.strictObject({spaceId, buildId: sourceBuildSchema.shape.buildId.optional(), limit: z.number().int().min(1).max(200).optional(), cursor: sourceBuildCursorSchema.optional()})
  .refine(input => !input.buildId || !input.cursor, 'Exact lookup does not take a list cursor');
const sourceBuilds = z.discriminatedUnion('state', [
  z.strictObject({serverId: text, spaceId, state: z.literal('unconfigured')}),
  z.strictObject({serverId: text, spaceId, projectId: sourceBuildSchema.shape.projectId, state: z.literal('available'), items: z.array(sourceBuildSummarySchema).max(200), unavailable: z.number().int().min(0), nextCursor: sourceBuildCursorSchema.optional()}),
]);
const buildProgressInput = z.strictObject({spaceId, projectId: sourceBuildSchema.shape.projectId,
  buildIds: z.array(sourceBuildSchema.shape.buildId).min(1).max(200).refine(ids => new Set(ids).size === ids.length, 'Duplicate build ID')});
const closureBasis = z.string().regex(/^[a-f0-9]{64}$/);
const count = z.number().int().nonnegative();
const buildProgress = z.strictObject({serverId: text, spaceId, projectId: sourceBuildSchema.shape.projectId, complete: z.boolean(),
  items: z.array(z.strictObject({buildId: sourceBuildSchema.shape.buildId, finished: count, unfinished: count, closable: count,
    basis: closureBasis.optional()})).max(200)});
const closeBuildFeedbackInput = z.strictObject({spaceId, requestId, build: sourceBuildSchema, count: z.number().int().min(1).max(1000), basis: closureBasis});
const closeBuildFeedbackResult = z.object({serverId: text, spaceId, originalRequest: closeBuildFeedbackInput}).and(z.discriminatedUnion('state', [
  z.object({state: z.literal('complete'), closed: count}),
  z.object({state: z.literal('partial'), closed: count, unconfirmed: count, remaining: count}),
  z.object({state: z.literal('refused'), reason: z.enum(['changed', 'incomplete', 'request-conflict', 'operation-denied', 'object-unavailable'])}),
  z.object({state: z.literal('unknown')}),
]));
const attachmentRead = z.strictObject({serverId: text, spaceId, feedbackId: address, resourceId: address, name: z.string(), mediaType: z.string(), bytesBase64: z.string()});
// `spaceId` remains accepted for old POST callers; public GET callers omit it.
const publicFeedbackRead = z.strictObject({spaceId: spaceId.optional(), feedbackId: address});
const publicResourcesRead = z.strictObject({spaceId: spaceId.optional(), feedbackId: address});
const publicAttachmentRead = z.strictObject({spaceId: spaceId.optional(), feedbackId: address, resourceId: address});
const list = z.strictObject({items: z.array(native.currentRecordSummarySchema), complete: z.boolean()});
const materialRead = z.strictObject({spaceId,resourceId:address});
const [uploadSaved, uploadRefused, uploadUnknown] = attachmentUploadResult.options;
const uploadReceipt = z.discriminatedUnion('state', [
  uploadSaved.extend({originalRequest: attachmentUploadIntent}),
  uploadRefused.extend({originalRequest: attachmentUploadIntent}),
  uploadUnknown.extend({originalRequest: attachmentUploadIntent}),
]);
const requestLookup = z.union([z.strictObject({state: z.literal('found'), result: z.union([mutation, handling, submission, closeBuildFeedbackResult, uploadReceipt])}), z.strictObject({state: z.literal('not-found')}), z.strictObject({state: z.literal('unknown'), message: z.string()})]);
const contextList = z.strictObject({items: z.array(reference), complete: z.boolean(), unavailable: z.number().int().min(0)});
const portableObservationInput = feedbackObservationInputSchema.extend({spaceId});
const portableObservationResult = z.object({serverId: text, spaceId}).and(feedbackObservationResultSchema);
/** @aiPurpose Publish schemas used by the portable browser facade and HTTP binding. @aiUsage Types and guards derive directly from these values. */
export const feedbackSchemas = {submit, pageAnchors, pageFeedback, submission, comment, conversation, discovery, create, reply, status, mutation, record, list, requestLookup, attachmentRead, contextList, contextRead, decisionSelection, decisionInput, decideInput, handling, attachmentReference, target, attachments, contextLink, reference, capabilities, inspection, portableObservationInput, portableObservationResult};

export type FeedbackOperationMeta = ServiceMeta & {projectAccess?: 'submit' | 'manage'; httpGet?: 'json' | 'bytes'};
const operation = oc.$meta<FeedbackOperationMeta>({});
const procedure = <I extends z.ZodType, O extends z.ZodType>(method: string, input: I, output: O, effect: 'read' | 'write' = 'read', projectAccess: NonNullable<FeedbackOperationMeta['projectAccess']> = 'manage') => operation
  .route({method: 'POST', path: `/${FEEDBACK_API_SUFFIX}${method}`})
  .meta({effect, projectAccess, permissions: [effect === 'write' ? 'issue:write' : 'history:read'], ...(effect === 'write' ? {requestIdentity: 'requestId'} : {}), cli: {command: ['feedback', ({discovery: 'discover', attachment: 'attachment', contexts: 'contexts', context: 'context', request: 'request', 'observe-decision': 'observe', 'read-handling': 'handling', 'compare-decision': 'compare', 'report-handling': 'report', 'decide-handling': 'decide'} as Record<string, string>)[method] ?? method]},
    projectionNotes: [{direction: 'input', path: '$', message: 'Canonical Context lane values, nonblank Unicode titles and unique markers are validated at runtime. Portable address fields require well-formed Unicode and at most 16384 UTF-8 bytes; JSON Schema maxLength alone cannot express this byte boundary.'},
      {direction: 'output', path: '$', message: 'Portable identity fields retain the exact provider string. Their well-formed Unicode and 16384 UTF-8 byte bound require executable validation; never truncate, normalize or URL-decode an identity.'}]})
  .input(input).output(output);
/** @aiPurpose Define the original portable Feedback operations without conflating native file commands. @aiUsage Mount directly or include under apiContract.portable.feedback. */
export const feedbackServiceContract = {
  readMaterial: procedure('material',materialRead,z.strictObject({serverId:text,spaceId,resourceId:address,name:z.string(),mediaType:z.string(),bytesBase64:z.string()}),'read','submit').meta({httpGet: 'bytes', description:'Read the original bytes of a completed upload in its admitted project.'}),
  discover: procedure('discovery', z.strictObject({}), discovery, 'read', 'submit').meta({httpGet: 'json', description: 'Read the original service, actor, project and admitted capabilities.', cli: {command: ['discover']}}),
  submitFeedback: procedure('submit', submit, submission, 'write', 'submit').meta({description: 'Submit multiple conversations and independent comments once, or append to existing conversations. Preserve per-item effects and reconcile the original batch without replay.'}),
  readConversation: procedure('conversation', z.strictObject({spaceId, conversationId: address}), native.conversationReadSchema).meta({description: 'Read one admitted conversation Review, ordered comments, discussion and derived progress.'}),
  readConversationMembers: procedure('conversation-members', z.strictObject({spaceId, conversationId: address}), native.conversationMembersSchema).meta({description: 'Read one admitted conversation Review, ordered comments and progress without querying replies.'}),
  listConversations: procedure('conversations', z.strictObject({spaceId, limit: z.number().int().min(1).max(500).optional()}), native.conversationListSchema).meta({description: 'List admitted conversations with original source coverage.'}),
  createFeedback: procedure('create', create, mutation, 'write', 'submit').meta({description: 'Create feedback once with its original request ID, context and uploaded attachment references; preserve unknown outcomes.'}),
  readFeedback: procedure('feedback', publicFeedbackRead, record).meta({httpGet: 'json', description: 'Read the exact original feedback record, discussion and attachment metadata.', cli: {command: ['feedback', 'read'], arguments: [{field: 'feedbackId', positional: true}]}}),
  readFeedbackSubject: procedure('feedback-subject', selectedFeedback, subject).meta({description: 'Read the selected feedback and attachment metadata without querying its discussion.'}),
  readFeedbackDiscussion: procedure('feedback-discussion', selectedFeedback, discussion).meta({description: 'Read admitted replies and coverage for one selected feedback independently of its body and materials.'}),
  readFeedbackSourcePositions: procedure('feedback-source-positions', selectedFeedback, sourcePositions).meta({description: 'Resolve source positions retained with one admitted feedback against its exact published build without returning source code or map bytes.'}),
  readSourceBuilds: procedure('source-builds', sourceBuildsInput, sourceBuilds).meta({description: 'Read bounded published Source Map build summaries for the explicitly mapped project in one admitted space; never returns map data.'}),
  readSourceBuildFeedbackProgress: procedure('source-build-feedback-progress', buildProgressInput, buildProgress).meta({description: 'Read comment counts for a batch of exact source builds with coverage and a basis for explicit closure.'}),
  closeSourceBuildFeedback: procedure('close-source-build-feedback', closeBuildFeedbackInput, closeBuildFeedbackResult, 'write').meta({description: 'Close the confirmed open and addressed comments of one build without recording a resolution; reconcile the original request if the result is unknown.'}),
  readResources: procedure('resources', publicResourcesRead, attachments).meta({httpGet: 'json', description: 'List original feedback resource links without attachment bytes.', cli: {command: ['feedback', 'resources'], arguments: [{field: 'feedbackId', positional: true}]}}),
  listPageFeedback: procedure('page-feedback', z.strictObject({spaceId, pageUrl: feedbackPageUrlSchema}), pageFeedback).meta({description: 'List bounded current comment summaries with explicit DOM anchors for one exact page in the admitted space.'}),
  listFeedback: procedure('list', z.strictObject({spaceId, filter: z.strictObject({status: z.string().optional(), sourceBuild: sourceBuildSchema.optional(), limit: z.number().int().min(1).max(500).optional()}).optional()}), list).meta({description: 'List bounded feedback summaries in the original admitted space, optionally matching the exact project and reported source build.'}),
  reply: procedure('reply', reply, mutation, 'write').meta({description: 'Append a reply once under its original request ID; status remains independent.', cli: {command: ['feedback', 'reply'], arguments: [{field: 'feedbackId', positional: true}]}}),
  setStatus: procedure('status', status, mutation, 'write').meta({description: 'Set the original feedback status once under the supplied request ID.', cli: {command: ['feedback', 'status'], arguments: [{field: 'feedbackId', positional: true}, {field: 'status', positional: true}]}}),
  listContexts: procedure('contexts', z.strictObject({spaceId, limit: z.number().int().min(1).max(100).optional()}), contextList).meta({description: 'List retained Context references in the original space without recapturing.', cli: {command: ['context', 'list']}}),
  readContext: procedure('context', z.strictObject({spaceId, ...contextContract.read['~orpc'].inputSchema!.shape}), contextRead).meta({description: 'Read the selected lane of an original retained Context resource.', cli: {command: ['context', 'read'], arguments: [{field: 'resourceAddress', positional: true}]}}),
  readAttachment: procedure('attachments', publicAttachmentRead, attachmentRead).meta({httpGet: 'json', description: 'Read original attachment bytes by exact feedback and resource identities.', cli: {command: ['feedback', 'attachment'], arguments: [{field: 'feedbackId', positional: true}, {field: 'resourceId', positional: true}]}}),
  lookupRequest: procedure('request', z.strictObject({spaceId, requestId}), requestLookup, 'read', 'submit').meta({description: 'Reconcile a claimed project request without dispatching it again.', cli: {command: ['feedback', 'request'], arguments: [{field: 'requestId', positional: true}]}}),
  observeCurrent: procedure('observe-current', portableObservationInput, portableObservationResult).meta({description: 'Read a finite address-ordered page of current feedback with source coverage and continuation.', cli: {command: ['feedback', 'current']}}),
  observeDecision: procedure('observe-decision', decisionSelection, native.resultSchema(native.currentDecisionBasisSchema)).meta({description: 'Observe the exact current basis before recording handling or verification.'}),
  readHandling: procedure('read-handling', z.strictObject({spaceId, address}), native.resultSchema(native.currentHandlingReadSchema)).meta({description: 'Read original handling metadata without inferring verification from status.'}),
  compareDecision: procedure('compare-decision', z.strictObject({spaceId, basis: native.currentDecisionBasisSchema}), native.resultSchema(native.currentDecisionComparisonSchema)).meta({description: 'Compare a retained review basis with fresh original sources.'}),
  reportHandling: procedure('report-handling', decisionInput, handling, 'write').meta({description: 'Record one original processing statement with separate status effects and request recovery.'}),
  decideHandling: procedure('decide-handling', decideInput, handling, 'write').meta({description: 'Record an explicit confirm or reopen decision against the original basis, preserving partial and unknown effects.'}),
};
