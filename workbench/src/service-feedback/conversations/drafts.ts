/** @aiPurpose Retain only editable conversation/comment input and frozen original submission attempts. */
import {feedbackServiceContract, type FeedbackSubmitInput, type FeedbackSubmissionResult, type FeedbackContextLink} from '@dancingai/api/feedback';
import {createCompactId} from '@dancingai/ui/dom';
import {createDraftMemory} from '../recovery/drafts';
import {attachmentReferences, type AttachmentDraft} from './attachment-drafts';

export type CommentDraft = {id: string; body: string; target: string; attachments: AttachmentDraft[]; contextRefs: FeedbackContextLink[]};
export type ConversationDraft = {id: string; conversationId?: string; title: string; target: string; comments: CommentDraft[]};
export type SubmissionDraft = {conversations: ConversationDraft[]; pendingUploads: number; attempt?: {input: FeedbackSubmitInput; result?: FeedbackSubmissionResult}};
export const feedbackSubmissions = createDraftMemory<SubmissionDraft>();
export const newComment = (): CommentDraft => ({id: createCompactId(), body: '', target: '', attachments: [], contextRefs: []});
export const newConversation = (conversationId?: string): ConversationDraft => ({id: createCompactId(), ...(conversationId ? {conversationId} : {}), title: '', target: '', comments: [newComment()]});
export const newSubmission = (conversationId?: string): SubmissionDraft => ({conversations: [newConversation(conversationId)], pendingUploads: 0});

/** Build one public batch without merging comment bodies or resource ownership. */
export function submissionInput(draft: SubmissionDraft, spaceId: string, requestId: string, references = attachmentReferences): FeedbackSubmitInput {
  return {spaceId, requestId, conversations: draft.conversations.map(item => ({clientId: item.id,
    ...(item.conversationId ? {conversationId: item.conversationId} : {}), ...(item.title ? {title: item.title} : {}), ...(item.target ? {target: {kind: 'url' as const, ref: item.target}} : {}),
    comments: item.comments.map(comment => ({clientId: comment.id, body: comment.body, contextRefs: comment.contextRefs,
      ...(comment.attachments.length ? {attachmentRefs: references(comment.attachments)} : {}),
      ...(comment.target ? {target: {kind: 'url' as const, ref: comment.target}} : {})})),
  }))};
}

/** Native input validation owns admission rules; UI uses the same public shape before dispatch. */
export function validSubmission(draft: SubmissionDraft, spaceId: string) {
  return feedbackServiceContract.submitFeedback['~orpc'].inputSchema!.safeParse(
    submissionInput(draft, spaceId, 'validation', files => files.map(file => ({resourceId: file.requestId})))).success;
}

/** Retain nested receipt states rather than treating a returned request as a successful batch. */
export function submissionState(result?: FeedbackSubmissionResult): string {
  if (!result) return 'pending';
  if (result.state !== 'returned') return result.state;
  return result.result.ok ? result.result.value.state : 'unknown';
}
