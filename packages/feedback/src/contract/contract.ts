/** Operation identity is its router path. Metadata projects hosts; Provider admission enforces authority. */
import {oc, type ContractRouterClient, type InferContractRouterInputs, type InferContractRouterOutputs} from '@orpc/contract';
import type {ServiceMeta} from '@dancingai/service-contract';
import {z} from 'zod';
import * as s from './schemas/index.js';

const base = oc.$meta<ServiceMeta>({}).errors({
  UNAUTHORIZED: {}, FORBIDDEN: {}, UNAVAILABLE: {},
  OUTCOME_UNKNOWN: {status: 500, message: 'Write outcome is unknown; preserve the original request without replay.', data: s.outcomeUnknownDataSchema},
});
const notes: NonNullable<ServiceMeta['projectionNotes']> = [{direction: 'input', path: '*', message: 'Service validates reference syntax/existence, Unicode title bounds, calendar times, resource digest/length and aggregate budgets; schema validation does not grant access.'}];
function operation<I extends z.ZodType, O extends z.ZodType>(input: I, output: O, description: string, effect: 'read' | 'write' = 'read', destructive = false) {
  return base.meta({description, effect, permissions: [effect === 'write' ? 'feedback:write' : 'feedback:read'], idempotent: effect === 'read', destructive,
    projectionNotes: notes}).input(input).output(output);
}
const empty = z.strictObject({});
const written = s.writeResultSchema(s.addressValueSchema);
const fileInput = z.strictObject({file: z.string(), options: s.queryOptionsSchema.optional()});
const ownerInput = z.strictObject({owner: s.addressSchema});
const destination = {name: z.string(), content: z.string().optional(), format: s.formatSchema.optional()};
export const feedbackInfoSchema = z.object({workspace: s.feedbackWorkspaceSchema, readingScope: s.scopeSchema.extend({ignore: z.enum(['standard', 'none'])}), storage: s.feedbackStorageSchema});
export const feedbackHandoffSchema = z.object({workspace: z.string(), address: z.string(), directory: z.string(), storage: s.feedbackStorageSchema});

export const feedbackContract = {
  conversations: {
    create: operation(s.conversationCreateSchema, s.conversationDeliverySchema, 'Create a Review conversation with independently handled Annotation members and a durable original-request journal.', 'write'),
    append: operation(s.conversationAppendSchema, s.conversationDeliverySchema, 'Append independent Annotation members in order; retain saved partial and unknown effects.', 'write'),
    submit: operation(s.conversationSubmitSchema, s.conversationDeliverySchema, 'Submit a finite batch of conversations. Same request/content observes its original effects without redispatch.', 'write'),
    reply: operation(s.conversationReplySchema, s.conversationDeliverySchema, 'Append a stable Response with its own Resource materials and durable original-request journal.', 'write'),
    lookup: operation(s.conversationLookupSchema, s.conversationDeliverySchema, 'Observe the original persisted request; pending, partial and unknown never authorize replay.'),
    read: operation(s.conversationReadInputSchema, s.conversationReadSchema, 'Read original Review, ordered members, discussion and progress derived from independent Annotation states.'),
    list: operation(s.conversationListInputSchema, s.conversationListSchema, 'List Review conversations within finite binding ownership scope.'),
  },
  observeCurrent: operation(s.feedbackObservationInputSchema, s.feedbackObservationResultSchema,
    'Read a finite address-ordered page of current Annotation candidates. Defaults to exact status open; continuation resumes enumeration, not historical events. Preserve source coverage and handle reset by starting a new round.'),
  info: operation(empty, feedbackInfoSchema, 'Read the selected workspace, reading scope and storage identity.'),
  records: {
    read: operation(s.readInputSchema, s.queryResponseSchema(s.currentReadSchema), 'Read one record, retaining invalid documents and observation gaps.'),
    create: operation(z.strictObject({address: s.addressSchema, draft: s.currentDraftSchema}), written, 'Exclusively create one explicit current record; unknown effects never authorize replay.', 'write'),
    edit: operation(z.strictObject({address: s.addressSchema, patch: s.currentPatchSchema}), written, 'Edit explicitly selected top-level fields.', 'write'),
    setStatus: operation(z.strictObject({address: s.addressSchema, status: s.textSchema}), written, 'Set an open-vocabulary status independently of replies or verification.', 'write'),
    setMembers: operation(z.strictObject({address: s.addressSchema, members: z.array(s.textSchema)}), written, 'Replace an ordered mutable Review member list.', 'write'),
    remove: operation(s.addressInputSchema, written, 'Remove one record; linked resources remain independent.', 'write', true),
    summaries: operation(z.strictObject({selection: s.currentSummarySelectionSchema, options: s.queryOptionsSchema.optional()}), s.queryResponseSchema(s.currentRecordSummarySchema), 'List finite summaries with omissions and coverage; select a fresh direct read before acting.'),
  },
  annotations: {
    create: operation(z.strictObject({directory: z.string(), draft: s.annotationDraftSchema, format: s.formatSchema.optional(), name: z.string().optional()}), written, 'Place one Annotation using the selected storage policy.', 'write'),
    forFile: operation(fileInput, s.queryResponseSchema(s.annotationMatchSchema), 'Find feedback directly targeting a file.'),
    forProject: operation(z.strictObject({options: s.queryOptionsSchema.optional()}), s.queryResponseSchema(s.annotationMatchSchema), 'Find feedback targeting the workspace.'),
    fileContext: operation(fileInput, s.queryResponseSchema(s.annotationMatchSchema), 'Find direct and ancestor-directory feedback for a file.'),
  },
  discussion: {
    read: operation(s.readInputSchema, s.currentDiscussionSchema, 'Read owner and reverse replies with independent observation evidence.'),
    reply: operation(z.strictObject({...s.commonShape, to: s.addressSchema, content: z.string(), outputs: z.array(s.textSchema).optional(), format: s.formatSchema.optional(), name: z.string().optional()}), written, 'Create a reply in its original discussion without changing status.', 'write'),
    responses: operation(z.strictObject({to: s.addressSchema, options: s.queryOptionsSchema.extend({includeMembers: z.boolean().optional()}).optional()}), s.queryResponseSchema(s.responseMatchSchema), 'Read reverse replies without copying Review replies into members.'),
    root: operation(s.addressInputSchema, s.resultSchema(z.string()), 'Resolve a valid discussion root within admitted authority.'),
  },
  reviews: {members: operation(z.strictObject({review: s.addressSchema, options: s.queryOptionsSchema.optional()}), s.queryResponseSchema(s.reviewMemberSchema), 'Read all ordered Review slots, including missing members.')},
  directory: {list: operation(s.directoryQuerySchema, s.queryResponseSchema(s.currentRecordSummarySchema), 'List records by storage ownership independently of target selection.')},
  materials: {read: operation(z.strictObject({address: s.addressSchema, options: z.strictObject({limit: s.positiveIntegerSchema.optional(), maxChars: s.positiveIntegerSchema.optional()}).optional()}), s.materialsSchema, 'Read finite associated material; external URIs remain unfetched.')},
  resources: {
    import: operation(s.resourceImportInputSchema, s.resourceImportResultSchema, 'Import an owned byte copy and Resource descriptor with separate effects.', 'write'),
    describe: operation(s.addressInputSchema, s.resultSchema(s.resourceDescriptionSchema), 'Read a canonical Resource descriptor.'),
    read: operation(s.resourceReadInputSchema, s.resultSchema(s.resourceContentSchema), 'Read original bytes with declared digest/length verification or an unfetched URI.'),
    list: operation(ownerInput, s.resultSchema(s.resourceLinksSchema), 'List the original resources/outputs slots without reading attachment bytes.'),
    attach: operation(s.resourceAssociationSchema, written, 'Attach an existing Resource without modifying its bytes.', 'write'),
    detach: operation(s.resourceAssociationSchema, written, 'Detach a Resource without deleting it.', 'write'),
  },
  sharing: {
    preview: operation(z.strictObject({selection: s.reviewSelectionSchema}), s.shareResultSchema(s.sharePreviewSchema), 'Observe finite current content for a fixed-share preview.'),
    submit: operation(s.shareSubmissionSchema, s.shareWriteResultSchema, 'Save a new fixed share and copied assets; retain partial/unknown effects.', 'write'),
    read: operation(z.strictObject({address: s.addressSchema, expectedDigest: z.string().optional()}), s.shareResultSchema(s.fixedShareReadSchema), 'Read one immutable share in its original identity.'),
    readAsset: operation(s.fixedAssetInputSchema, s.shareResultSchema(s.fixedAssetBytesSchema), 'Read verified fixed asset bytes against the original manifest digest.'),
  },
  shareResponses: {
    readTarget: operation(s.addressInputSchema, s.resultSchema(s.currentDocumentSchema), 'Read the exact current document selected for a fixed-share reply.'),
    append: operation(s.shareResponseAppendSchema, written, 'Append one explicit fixed-basis reply; no status or sequence effect.', 'write'),
    preview: operation(s.shareResponsesInputSchema, s.shareResultSchema(s.shareResponsesPreviewSchema), 'Preview untrusted external discussion against fixed and current authority.'),
    import: operation(s.shareResponsesInputSchema.extend({expectedVersion: s.textSchema}), s.shareResponsesImportResultSchema, 'Import explicitly confirmed replies once, preserving each partial effect.', 'write'),
  },
  importing: {
    preview: operation(s.importInputSchema, s.resultSchema(s.importPreviewSchema), 'Preview finite external records and source material.'),
    submit: operation(s.importInputSchema.extend({expectedVersion: s.textSchema}), s.importDeliverySchema, 'Import the explicitly confirmed original batch; do not replay unknown writes.', 'write'),
  },
  decisions: {
    observe: operation(s.currentDecisionSelectionSchema, s.resultSchema(s.currentDecisionBasisSchema), 'Observe the precise current basis and finite selected material gaps.'),
    read: operation(s.addressInputSchema, s.resultSchema(s.currentHandlingReadSchema), 'Interpret handling metadata without inferring success from status.'),
    compare: operation(z.strictObject({basis: s.currentDecisionBasisSchema}), s.resultSchema(s.currentDecisionComparisonSchema), 'Compare the reviewed basis to fresh current sources.'),
    report: operation(s.currentDecisionInputSchema, s.currentDecisionResultSchema, 'Record an explicit processing statement and separate status effect.', 'write'),
    decide: operation(s.currentDecisionInputSchema.extend({choice: z.enum(['confirm', 'reopen'])}), s.currentDecisionResultSchema, 'Record an explicit verification decision and separate status effect.', 'write'),
  },
  paths: {
    relative: operation(z.strictObject({absolutePath: z.string()}), z.string(), 'Convert identity using the selected binding; performs no read.'),
    place: operation(z.strictObject({directory: z.string(), ...destination}), z.string(), 'Select a destination without creating or authorizing it.'),
    sibling: operation(z.strictObject({sibling: z.string(), ...destination}), z.string(), 'Select a sibling destination without checking existence.'),
    resolve: operation(z.strictObject({input: z.string(), directory: z.string().optional()}), z.string(), 'Resolve a binding-specific address; grants no access.'),
    reference: operation(z.strictObject({owner: z.string(), ref: z.string(), directory: z.boolean().optional()}), z.string(), 'Resolve an authored reference using its original owner.'),
    handoff: operation(z.strictObject({address: z.string(), directory: z.string().optional()}), feedbackHandoffSchema, 'Describe original store/workspace identity without reading or mutating it.'),
  },
};
export type FeedbackClient = ContractRouterClient<typeof feedbackContract>;
export type FeedbackInputs = InferContractRouterInputs<typeof feedbackContract>;
export type FeedbackOutputs = InferContractRouterOutputs<typeof feedbackContract>;
