/** Portable adapter over the authoritative native conversation capability. No business storage. */
import type {CurrentRecord} from '@dancingai/feedback/model';
import {jsonObjectSchema} from '@dancingai/feedback/contract/schemas';
import type {FeedbackActor, FeedbackServiceSpaceConfiguration, PortableFeedback} from './provider.js';
import type {FeedbackSubmitInput, FeedbackSubmissionResult, FeedbackReplyInput, FeedbackMutationResult, FeedbackRequestLookup} from './contract.js';
import {recordAdmission} from './admission.js';
import {admitUploadedAttachments} from './attachment-upload.js';
import {validateContexts} from './contexts.js';

/** Bind server, actor and space once; every delegated native boundary rechecks current authority. */
export class PortableConversations {
  constructor(private readonly serverId: string, private readonly space: FeedbackServiceSpaceConfiguration, private readonly actor: FeedbackActor, private readonly authorize: () => Promise<void>) {}
  async lookup(method: string, execution: string, input: FeedbackSubmitInput | FeedbackReplyInput): Promise<Extract<FeedbackRequestLookup, {state: 'found'}>['result'] | undefined> {
    const result = await this.space.feedback.conversations.lookup({directory: this.space.directory, requestId: execution}, {admit: async () => {await this.authorize();}});
    if (!result.ok) return;
    if (method === 'reply') return this.replyDelivery(result, input as FeedbackReplyInput);
    return {state: 'returned', serverId: this.serverId, spaceId: this.space.id, originalRequest: input as FeedbackSubmitInput, result};
  }
  async submit(input: FeedbackSubmitInput, execution: string): Promise<FeedbackSubmissionResult> {
    const {space, actor, authorize} = this;
    const scope = {serverId: this.serverId, spaceId: space.id, originalRequest: input};
    const unknown = (): FeedbackSubmissionResult => ({...scope, state: 'unknown'});
    const admits = recordAdmission(space, this.serverId);
    for (const conversation of input.conversations) {
      await authorize();
      if (conversation.conversationId && !await admits(conversation.conversationId)) return {...scope, state: 'refused', effect: 'none', message: 'Conversation not admitted'};
      for (const comment of conversation.comments) {
        const error = await validateContexts(space, this.serverId, actor, comment.contextRefs, authorize);
        if (error) return {...scope, state: 'refused', effect: 'none', message: error};
        if (!await admitUploadedAttachments(space, this.serverId, actor.id, comment.attachmentRefs, authorize))
          return {...scope, state: 'refused', effect: 'none', message: 'Uploaded attachment not admitted'};
      }
    }
    let result: FeedbackSubmissionResult;
    try {
      const marker = jsonObjectSchema.parse({serverId: this.serverId, spaceId: space.id, requestId: input.requestId});
      await authorize();
      const native = {
        requestId: execution, directory: space.directory,
        metadata: jsonObjectSchema.parse({feedbackService: marker}),
        conversations: input.conversations.map((conversation, index) => ({
          id: conversation.clientId ?? String(index), ...(conversation.conversationId ? {address: conversation.conversationId} : {}), ...(conversation.title !== undefined ? {title: conversation.title} : {}), metadata: {feedbackService: marker},
          annotations: conversation.comments.map((comment, commentIndex) => ({id: comment.clientId ?? String(commentIndex),
            draft: {content: comment.body, metadata: {schema: 'feedback-annotation' as const, status: 'open', target: {kind: 'directory' as const, ref: '.'}, author: actor.displayName ?? actor.id,
              ...(comment.title !== undefined ? {title: comment.title} : {}),
              ...(comment.attachmentRefs?.length ? {resources: comment.attachmentRefs.map(ref => ref.resourceId)} : {}),
              feedbackService: jsonObjectSchema.parse({...marker, contextRefs: comment.contextRefs, ...(comment.pageAnchors ? {pageAnchors: comment.pageAnchors} : {}), ...(comment.sourceBuild ? {sourceBuild: comment.sourceBuild} : {}), ...(comment.sourceCapture ? {sourceCapture: comment.sourceCapture} : {}), ...((comment.target ?? conversation.target) ? {target: comment.target ?? conversation.target} : {})})}},
          })),
        })),
      };
      const delivery = await space.feedback.conversations.submit(native, {admit: async () => {await authorize();}, accepts: record => admits(record.address, record)});
      result = {...scope, state: 'returned', result: delivery};
    } catch {result = unknown();}
    return result;
  }
  private replyDelivery(result: Awaited<ReturnType<PortableFeedback['conversations']['reply']>>, input: FeedbackReplyInput): FeedbackMutationResult {
    if (result.ok) {
      const reply = result.value.steps.find(step => step.kind === 'reply' && step.effect === 'saved');
      if (result.value.state === 'complete' && reply) return {state: 'saved', serverId: this.serverId, spaceId: input.spaceId, feedbackId: input.feedbackId, responseId: reply.address, originalRequest: input, delivery: result};
    }
    return {state: 'unknown', originalRequest: input, delivery: result};
  }
  async reply(input: FeedbackReplyInput, execution: string): Promise<FeedbackMutationResult> {
    const {space, actor, authorize} = this;
    const unknown = (): FeedbackMutationResult => ({state: 'unknown', originalRequest: input});
    const nativeOptions = {admit: async () => {await authorize();}, accepts: (record: CurrentRecord) => recordAdmission(space, this.serverId)(record.address, record)};
    const error = await validateContexts(space, this.serverId, actor, input.contextRefs ?? [], authorize);
    if (error) return {state: 'refused', effect: 'none', originalRequest: input, message: error};
    if (!await admitUploadedAttachments(space, this.serverId, actor.id, input.attachmentRefs, authorize))
      return {state: 'refused', effect: 'none', originalRequest: input, message: 'Uploaded attachment not admitted'};
    try {
      const result = await space.feedback.conversations.reply({requestId: execution, directory: space.directory, to: input.feedbackId, content: input.body, author: actor.displayName ?? actor.id,
        metadata: jsonObjectSchema.parse({feedbackService: {serverId: this.serverId, spaceId: space.id, requestId: input.requestId, contextRefs: input.contextRefs ?? []}}),
        ...(input.attachmentRefs?.length ? {outputs: input.attachmentRefs.map(ref => ref.resourceId)} : {}),
      }, nativeOptions);
      return this.replyDelivery(result, input);
    } catch {return unknown();}
  }
}
