/** @aiPurpose Own executable directory/Document grant contracts without a Feedback Project or unrestricted Service client. */
import {oc, type ContractRouterClient} from '@orpc/contract';
import type {ServiceMeta} from '@dancingai/service-contract';
import {z} from 'zod';
import * as s from '@dancingai/feedback/contract';
import * as v from './schema/values.js';
import {grantEnvelopes, grantSchemaDocument, type GrantOperations} from './schema/wire.js';
import {localFeedbackConversationInputSchema, localFeedbackConversationIntentSchema, localFeedbackConversationResultSchema, localFeedbackConversationLookupSchema} from './schema/conversations.js';
export {localFeedbackConversationInputSchema, localFeedbackConversationIntentSchema, localFeedbackConversationResultSchema} from './schema/conversations.js';
export type {JsonObject} from '@dancingai/feedback/model';

const base = oc.$meta<ServiceMeta>({}).errors({FORBIDDEN: {}, UNAVAILABLE: {}});
function operation<I extends z.ZodType, O extends z.ZodType>(input: I, output: O, description: string, effect: 'read' | 'write' = 'read') {
  return base.meta({description, effect, permissions: [effect === 'write' ? 'original-grant:write' : 'original-grant:read'], idempotent: effect === 'read', cli: false,
    projectionNotes: [{direction: 'input', path: '', message: 'Host rechecks exact Origin, generation, configured root, scan and original Document grant before each read/effect. Unknown writes never authorize replay.'}]}).input(input).output(output);
}
const empty = z.strictObject({});
const summaries = s.queryResponseSchema(s.currentRecordSummarySchema.strict());
const association = z.strictObject({requestId: v.requestIdentity, address: z.string(), resource: z.string()});

/** @aiPurpose Describe finite operations under a live immutable directory/Document grant. @aiUsage These declarations do not grant authority; use the admitted local-feedback client/binding. */
export const localFeedbackContract = {
  submitConversations: operation(localFeedbackConversationInputSchema, localFeedbackConversationResultSchema, 'Submit explicit conversations through the native original-request journal; retain every per-item effect.', 'write'),
  lookupSubmission: operation(localFeedbackConversationLookupSchema, localFeedbackConversationResultSchema.nullable(), 'Observe only the original native submission; missing, partial and unknown never authorize replay.'),
  readConversation: operation(s.conversationReadInputSchema, s.conversationReadSchema, 'Read the original Review and independent comments with native progress and gaps.'),
  listConversations: operation(z.strictObject({recursive: z.boolean().optional()}), s.conversationListSchema, 'List original conversations under the selected directory grant.'),
  createReview: operation(v.reviewInput, v.domainResult(v.writeResult, v.reviewInput), 'Create one editable ordered Review at the original admitted address.', 'write'),
  setReviewMembers: operation(v.reviewMembersInput, v.domainResult(v.writeResult, v.reviewMembersInput), 'Edit ordered membership without copying or submitting members.', 'write'),
  reviewMembers: operation(v.addressInput.extend({limit: z.number().optional()}), s.queryResponseSchema(s.reviewMemberSchema), 'Read original ordered member slots and observation gaps.'),
  previewShare: operation(s.reviewSelectionSchema, s.shareResultSchema(s.sharePreviewSchema), 'Observe finite current content for an explicit fixed-share preview.'),
  submitShare: operation(v.shareInput, v.domainResult(s.shareWriteResultSchema, v.shareInput), 'Submit the original fixed share, retaining every partial/unknown step.', 'write'),
  readShare: operation(v.addressInput.extend({expectedDigest: z.string().optional()}), s.shareResultSchema(s.fixedShareReadSchema), 'Read a fixed share in its original immutable identity.'),
  readShareAsset: operation(v.addressInput.extend({digest: z.string(), asset: z.string()}), s.shareResultSchema(v.shareAsset), 'Read only an original manifest-selected fixed asset.'),
  observeDecision: operation(s.currentDecisionSelectionSchema, s.resultSchema(s.currentDecisionBasisSchema), 'Observe exact current decision basis; evidence grants no authority.'),
  readHandling: operation(v.addressInput, s.resultSchema(s.currentHandlingReadSchema), 'Read handling independently of mutable status.'),
  compareDecision: operation(z.strictObject({basis: s.currentDecisionBasisSchema}), s.resultSchema(s.currentDecisionComparisonSchema), 'Compare original basis to current admitted sources.'),
  reportHandling: operation(v.handlingInput, v.domainResult(s.currentDecisionResultSchema, v.handlingInput), 'Record handling and retain the separate status effect.', 'write'),
  decideHandling: operation(v.decisionInput, v.domainResult(s.currentDecisionResultSchema, v.decisionInput), 'Record the explicit verification choice and separate effects.', 'write'),
  importResource: operation(v.importInput, v.importResult, 'Import one independent Resource; returned is not domain success.', 'write'),
  resources: operation(v.addressInput, s.resultSchema(s.resourceLinksSchema), 'Read original resources/outputs slots without fetching bytes.'),
  readResource: operation(v.addressInput.extend({resource: z.string()}), s.resultSchema(v.resourceContent), 'Read canonical related bytes or preserve an unfetched external URI.'),
  attachResource: operation(association, v.mutationResult, 'Attach an existing Resource without importing or deleting bytes.', 'write'),
  detachResource: operation(association, v.mutationResult, 'Detach only the selected relationship.', 'write'),
  createAnnotation: operation(z.strictObject({requestId: v.requestIdentity, content: z.string(), author: z.string().optional(), target: s.targetSchema.optional(), resources: z.array(z.string()).optional()}), v.mutationResult, 'Create one explicit Annotation under the original directory grant.', 'write'),
  materials: operation(v.addressInput, v.savedPage.nullable(), 'Read original saved page facts; attachments remain canonical relations.'),
  list: operation(v.listInput, summaries, 'List finite directory/subtree summaries with original coverage and diagnostics.'),
  target: operation(z.strictObject({file: z.string(), includeAncestors: z.boolean().optional(), limit: z.number().optional(), refresh: z.literal('force').optional()}), summaries, 'Query target summaries with direct/ancestor applicability.'),
  read: operation(v.addressInput, s.queryResponseSchema(s.currentReadSchema), 'Directly read one exact current carrier with its own observation footprint.'),
  responses: operation(v.readInput, s.queryResponseSchema(s.responseMatchSchema), 'Query reverse replies independently of the original direct read.'),
  discussion: operation(v.readInput, s.currentDiscussionSchema, 'Read current owner and reverse replies while retaining distinct evidence.'),
  submitFeedback: operation(v.submitInput, v.saveResult, 'Submit standalone directory feedback without a Document or observation.', 'write'),
  save: operation(v.saveInput, v.saveResult, 'Save original Document evidence before its Annotation; preserve partial/unknown effects.', 'write'),
  reply: operation(v.addressInput.extend({requestId: v.requestIdentity, content: z.string(), author: z.string().optional(), resources: z.array(z.string()).optional()}), v.mutationResult, 'Create an original reply independently of status.', 'write'),
  setStatus: operation(v.addressInput.extend({requestId: v.requestIdentity, status: z.string()}), v.mutationResult, 'Change status as one separate single-file effect.', 'write'),
  revoke: operation(empty, z.strictObject({revoked: z.literal(true)}), 'Revoke this immutable grant and fence queued writes.', 'write'),
};
/** @aiPurpose Describe only host-admitted discovery and explicit grant creation. @aiUsage Root handles expire with this host generation. */
export const localFeedbackConnectionContract = {
  runtimeSessions: operation(empty, z.array(z.strictObject({id: z.string().min(1), projectId: z.string().min(1), appName: z.string().min(1), route: z.string().optional(), url: z.string().optional(), connectedAt: z.number().int().nonnegative()})), 'Discover Runtime sessions through the configured original host.'),
  directories: operation(z.strictObject({rootId: v.identity, directory: z.string()}), v.directories, 'Read immediate choices beneath an Origin-admitted configured root.'),
  bind: operation(v.bindInput, v.binding, 'Create an explicit immutable root/directory/Document permission handle.', 'write'),
};
const requestBase = z.strictObject({protocol: z.literal('local-feedback/v2'), callId: v.requestIdentity, instanceId: v.identity});
const responseBase = requestBase.omit({instanceId: true});
const connection = grantEnvelopes(localFeedbackConnectionContract, requestBase, responseBase);
const granted = grantEnvelopes(localFeedbackContract, requestBase.extend({bindingId: v.identity, documentId: v.identity.optional()}), responseBase);
export const localFeedbackRequestSchema = z.union([connection.request, granted.request]);
export const localFeedbackResponseSchema = z.union([connection.response, granted.response]);
export const localFeedbackSessionSchema = v.session;
export const localFeedbackRejectionSchema = v.rejection;
export const localFeedbackPageMetadataSchema = v.pageMetadata;
/** @aiPurpose Project the existing two finite HTTP routes. @aiUsage Mount only through the original admission binding; this is not an unrestricted aggregate router. */
export const localFeedbackHttpContract = {
  session: operation(empty, v.session, 'Discover roots admitted for the calling Origin.').route({method: 'POST', path: '/api/v1/local-feedback/session'}),
  rpc: operation(localFeedbackRequestSchema, localFeedbackResponseSchema, 'Correlate one finite operation to its original host/grant.').route({method: 'POST', path: '/api/v1/local-feedback/rpc'}),
};
export const localFeedbackWireSchemas = {LocalFeedbackRequest: localFeedbackRequestSchema, LocalFeedbackResponse: localFeedbackResponseSchema, LocalFeedbackSession: v.session, LocalFeedbackRejection: v.rejection, LocalFeedbackPageMetadata: v.pageMetadata};
export const localFeedbackSchemaDocument = () => grantSchemaDocument(localFeedbackWireSchemas, 'urn:harness:local-feedback:v2');

export type LocalFeedbackOperations = GrantOperations<typeof localFeedbackContract>;
export type LocalFeedbackConversationInput = z.output<typeof localFeedbackConversationInputSchema>;
export type LocalFeedbackConversationIntent = z.output<typeof localFeedbackConversationIntentSchema>;
export type LocalFeedbackConversationResult = z.output<typeof localFeedbackConversationResultSchema>;
export type LocalFeedbackConnectionOperations = GrantOperations<typeof localFeedbackConnectionContract>;
export type LocalFeedbackContractClient = ContractRouterClient<typeof localFeedbackContract>;
export type LocalFeedbackRequest = z.output<typeof localFeedbackRequestSchema>;
export type LocalFeedbackResponse = z.output<typeof localFeedbackResponseSchema>;
export type LocalFeedbackSession = z.output<typeof v.session>;
export type LocalFeedbackRejection = z.output<typeof v.rejection>;
export type LocalFeedbackPageMetadata = z.output<typeof v.pageMetadata>;
export type LocalFeedbackRoot = z.output<typeof v.root>;
export type LocalFeedbackLocation = z.output<typeof v.location>;
export type LocalFeedbackDocument = z.output<typeof v.document>;
export type LocalFeedbackBindInput = z.output<typeof v.bindInput>;
export type LocalFeedbackBinding = z.output<typeof v.binding>;
export type LocalFeedbackDirectories = z.output<typeof v.directories>;
export type LocalFeedbackObservation = z.output<typeof v.observation>;
export type LocalFeedbackMaterialInput = z.output<typeof v.materialInput>;
export type LocalFeedbackMaterial = z.output<typeof v.material>;
export type LocalFeedbackSaveInput = z.output<typeof v.saveInput>;
export type LocalFeedbackSubmitInput = z.output<typeof v.submitInput>;
export type LocalFeedbackSaveIntent = z.output<typeof v.saveIntent>;
export type LocalFeedbackSubmitIntent = z.output<typeof v.submitIntent>;
export type LocalFeedbackRecipe = z.output<typeof v.recipe>;
export type LocalFeedbackSaveResult = z.output<typeof v.saveResult>;
export type LocalFeedbackMutationResult = z.output<typeof v.mutationResult>;
export type LocalFeedbackMutationIntent = z.output<typeof v.mutationIntent>;
export type LocalFeedbackListInput = z.output<typeof v.listInput>;
export type LocalFeedbackSavedPage = z.output<typeof v.savedPage>;
export type LocalFeedbackReviewInput = z.output<typeof v.reviewInput>;
export type LocalFeedbackReviewMembersInput = z.output<typeof v.reviewMembersInput>;
export type LocalFeedbackShareInput = z.output<typeof v.shareInput>;
export type LocalFeedbackHandlingInput = z.output<typeof v.handlingInput>;
export type LocalFeedbackDecisionInput = z.output<typeof v.decisionInput>;
export type LocalFeedbackShareAsset = z.output<typeof v.shareAsset>;
export type LocalFeedbackImportResult = z.output<typeof v.importResult>;
export type LocalFeedbackResourceContent = z.output<typeof v.resourceContent>;
export type LocalFeedbackDomainResult<Result, Input> = z.output<ReturnType<typeof v.domainResult<z.ZodType<Result>, z.ZodType<Input>>>>;
