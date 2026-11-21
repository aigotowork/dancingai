/** @aiPurpose Own executable Notes contracts alongside the original draft model and Composer. */
import {oc, isContractProcedure, type AnyContractRouter, type ContractRouterClient} from '@orpc/contract';
import {z} from 'zod';
import type {ServiceMeta} from '@dancingai/service-contract';
import {contextCaptureSchema, contextSnapshotSchema, contextStructureSchema, contextVisualSchema, contextReferenceSchema, contextImportStepSchema, feedbackPageAnchorSchema} from '@dancingai/inspection-contracts/context';
import {validatePromptContent} from './model.js';
import {feedbackSchemas, sourceEvidenceSchema} from '@dancingai/api/feedback';
import {localFeedbackConversationResultSchema} from '@dancingai/api/local-feedback';
import type {PromptContent} from './contracts.js';

export const requestIdSchema = z.string().regex(/^[a-zA-Z0-9_.:-]{1,160}$/);
const stamp = z.string();
const page = z.object({url: z.string(), title: z.string()}).passthrough();
const retainedService = z.object({serverId: z.string(), spaceId: z.string()});
const savedRetention = z.object({state: z.literal('saved'), reference: z.union([contextReferenceSchema.extend({readUrl: z.string(), service: retainedService.optional()}), contextReferenceSchema.extend({service: retainedService, readUrl: z.never().optional()})]), steps: z.array(contextImportStepSchema)});
const retention = z.union([savedRetention, z.object({state: z.literal('failed'), effect: z.enum(['none', 'partial', 'unknown']), message: z.string(), steps: z.array(contextImportStepSchema)})]);
// Old DOM-only drafts are still readable; absent provenance/time facts are never invented.
const readableSnapshot = z.union([contextSnapshotSchema, z.object({kind: z.literal('element'), basis: z.literal('dom-derived'), page, element: z.object({tag: z.string(), text: z.string()}).passthrough(), locators: z.array(z.object({kind: z.literal('css'), value: z.string(), matches: z.number().int().nonnegative()}))}).passthrough()]);
export const promptResourceInputSchema = z.strictObject({source: z.enum(['clipboard', 'file', 'console']), name: z.string().min(1).max(255), mediaType: z.string().min(1).max(255), base64: z.string().max(11184812), feedbackAnchor: feedbackPageAnchorSchema.optional(), sourceEvidence: sourceEvidenceSchema.optional(), page: page.optional(), capturedAt: stamp.optional(), gaps: z.array(z.string()).optional()});
const contentShape = z.object({
  title: z.string().max(200).optional(), body: z.string(), nextId: z.number().int().positive(),
  references: z.array(z.object({id: z.number().int().positive(), context: readableSnapshot, structure: contextStructureSchema.optional(), visual: z.array(contextVisualSchema).optional(), retention: retention.optional()})),
  images: z.array(promptResourceInputSchema.extend({id: z.number().int().positive(), source: z.literal('clipboard'), mediaType: z.enum(['image/png', 'image/jpeg', 'image/webp', 'image/gif'])})).optional(),
  resources: z.array(promptResourceInputSchema.extend({id: z.number().int().positive()})).optional(),
});
const commentSchema = contentShape.omit({title: true}).extend({id: z.string().min(1).max(160)});
export const promptContentSchema = contentShape.extend({commentId: z.string().min(1).max(160).optional(), comments: z.array(commentSchema).max(100).optional()}).refine(value => {try {validatePromptContent(value as PromptContent); return true;} catch {return false;}}, 'Invalid original Notes content') as z.ZodType<PromptContent>;
export const noteVersionSchema = z.strictObject({draftId: z.string().min(1), revision: z.number().int().nonnegative()});
export const noteReadSchema = z.strictObject({version: noteVersionSchema, content: promptContentSchema, writable: z.boolean(), persistence: z.strictObject({revision: z.number().int().nonnegative(), dirty: z.boolean(), pending: z.boolean(), blocked: z.boolean()}), submission: z.enum(['idle', 'pending', 'saved', 'partial', 'failed', 'unknown'])});
export const noteMutationSchema = z.strictObject({state: z.enum(['accepted', 'rejected', 'conflict']), version: noteVersionSchema});
const expected = {requestId: requestIdSchema, expected: noteVersionSchema};
const empty = z.strictObject({});
const libraryVersion = z.number().int().nonnegative();
const libraryMutation = z.object({state: z.enum(['saved', 'rejected', 'conflict']), revision: libraryVersion, activeId: z.string()});
const tags = z.array(z.string().trim().min(1).max(40)).max(20);
const submissionResult = z.union([
  z.object({state: z.literal('saved'), serverId: z.string(), spaceId: z.string(), conversationIds: z.array(z.string()), receipt: feedbackSchemas.submission}),
  z.object({state: z.literal('saved'), conversationIds: z.array(z.string()), receipt: localFeedbackConversationResultSchema}),
  z.object({state: z.literal('saved'), serverId: z.string(), spaceId: z.string(), feedbackId: z.string()}),
  z.object({state: z.literal('saved'), address: z.string()}),
  z.object({state: z.literal('partial'), serverId: z.string(), spaceId: z.string(), message: z.string(), receipt: feedbackSchemas.submission}),
  z.object({state: z.literal('partial'), message: z.string(), receipt: localFeedbackConversationResultSchema}),
  z.object({state: z.enum(['failed', 'unknown', 'rejected']), message: z.string(), receipt: z.union([feedbackSchemas.submission, localFeedbackConversationResultSchema]).optional()}),
]);
const base = oc.$meta<ServiceMeta>({}).errors({UNAVAILABLE: {}, CONFLICT: {}, INVALID_INPUT: {}});
function read<I extends z.ZodType, O extends z.ZodType>(description: string, input: I, output: O) {return base.meta({description, effect: 'read', effects: ['observe'], completion: 'Detached original owner observation', cli: false}).input(input).output(output);}
function write<I extends z.ZodType, O extends z.ZodType>(description: string, input: I, output: O, effects: ServiceMeta['effects'] = ['draft']) {return base.meta({description, effect: 'write', effects, requestIdentity: 'requestId', completion: 'Local acceptance; flush confirms persistence separately', cli: false}).input(input).output(output);}

/** @aiPurpose Describe the original editor operations. @aiUsage Session routes calls to the original owner; expected versions include unsaved UI edits. */
export const notesContract = {
  read: read('Read original current Notes content and edit/persistence versions', empty, noteReadSchema),
  update: write('Patch title/body without changing materials; null clears title', z.strictObject({...expected, title: z.string().max(200).nullable().optional(), body: z.string().optional()}), noteMutationSchema),
  appendText: write('Append text at the end of the original body', z.strictObject({...expected, text: z.string()}), noteMutationSchema),
  comments: {
    commit: write('Keep the current comment and its materials in this conversation, then prepare the next local comment', z.strictObject({...expected}), noteMutationSchema),
    update: write('Edit one retained comment body without changing its materials or identity', z.strictObject({...expected, id: z.string().min(1), body: z.string()}), noteMutationSchema),
    remove: write('Remove one retained local comment without changing any other comment or material', z.strictObject({...expected, id: z.string().min(1)}), noteMutationSchema),
  },
  addCapture: write('Add frozen HTML/Runtime context locally; never retain or submit', z.strictObject({requestId: requestIdSchema, capture: contextCaptureSchema}), noteMutationSchema),
  addReference: write('Add a frozen context snapshot locally', z.strictObject({requestId: requestIdSchema, snapshot: contextSnapshotSchema}), noteMutationSchema),
  addRetainedCapture: write('Add a previously retained capture using its original receipt; never retain again', z.strictObject({requestId: requestIdSchema, capture: contextCaptureSchema, retention: savedRetention}), noteMutationSchema),
  addResource: write('Add original user-provided bytes and a stable marker locally', z.strictObject({requestId: requestIdSchema, resource: promptResourceInputSchema}), noteMutationSchema),
  addImage: write('Add an image locally using the original resource validation', z.strictObject({requestId: requestIdSchema, image: promptResourceInputSchema.extend({source: z.literal('clipboard'), mediaType: z.enum(['image/png', 'image/jpeg', 'image/webp', 'image/gif'])})}), noteMutationSchema),
  removeMaterial: write('Remove one material and its body markers, retaining all other stable IDs', z.strictObject({...expected, id: z.number().int().positive()}), noteMutationSchema),
  format: read('Format the current frozen Notes content for handoff', empty, z.strictObject({text: z.string()})),
  flush: write('Drain the original save queue; saved means original persistence confirmed', z.strictObject({requestId: requestIdSchema}), z.strictObject({state: z.enum(['saved', 'unconfirmed']), version: noteVersionSchema}), ['persist']),
  library: {
    list: read('Read bounded original Ideas library summaries and collection revision', z.strictObject({search: z.string().optional(), tag: z.string().optional(), offset: z.number().int().nonnegative().optional(), limit: z.number().int().min(1).max(100).optional()}), z.object({revision: libraryVersion, activeId: z.string(), items: z.array(z.object({id: z.string(), title: z.string(), tags, source: page.optional(), createdAt: z.string(), updatedAt: z.string()})), nextOffset: z.number().int().nullable()})),
    read: read('Read an original saved idea; the active item includes original unsaved editor content', z.strictObject({id: z.string().min(1)}), z.object({revision: libraryVersion, id: z.string(), tags, source: page.optional(), createdAt: z.string(), updatedAt: z.string(), content: promptContentSchema})),
    saveCurrent: write('Drain the current original idea to its collection', z.strictObject({requestId: requestIdSchema}), libraryMutation, ['persist']),
    open: write('Flush and open an existing original idea without discarding unsaved work', z.strictObject({requestId: requestIdSchema, id: z.string().min(1), expectedRevision: libraryVersion}), libraryMutation, ['persist', 'presentation']),
    create: write('Flush current work and create one original local idea', z.strictObject({requestId: requestIdSchema, expectedRevision: libraryVersion}), libraryMutation, ['persist']),
    updateMetadata: write('Update tags and optional title under the original collection revision', z.strictObject({requestId: requestIdSchema, id: z.string().min(1), expectedRevision: libraryVersion, tags: tags.optional(), title: z.string().max(200).nullable().optional()}), libraryMutation, ['persist']),
    remove: write('Remove the selected original idea after safe flush; keep an editable current idea', z.strictObject({requestId: requestIdSchema, id: z.string().min(1), expectedRevision: libraryVersion}), libraryMutation, ['persist']),
    submit: write('Submit selected original ideas as conversations through the existing host journal; retain per-item receipts', z.strictObject({requestId: requestIdSchema, ids: z.array(z.string().min(1)).min(1).max(100), expectedRevision: libraryVersion}), submissionResult, ['persist', 'submit']),
  },
  submission: {
    submit: write('Submit the exact expected original draft through its existing host journal', z.strictObject({...expected}), submissionResult, ['persist', 'submit']),
    recover: write('Reconcile the original unknown submission without resubmitting', z.strictObject({requestId: requestIdSchema}), submissionResult, ['observe']),
  },
};
export type NotesClient = ContractRouterClient<typeof notesContract>;
/** Resolve only exact declared Notes procedure segments, including original library/submission operations. */
export function notesProcedure(method: string) {
  let node: AnyContractRouter = notesContract;
  for (const key of method.split('.')) {if (isContractProcedure(node) || !Object.hasOwn(node, key)) return undefined; node = node[key]!;}
  return isContractProcedure(node) ? node : undefined;
}
