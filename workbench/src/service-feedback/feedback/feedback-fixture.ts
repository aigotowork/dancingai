/** @aiPurpose Project the accepted eight prototype opinions into native Annotation/Response/Review records with exact Context provenance. */
import type {CurrentRecord} from '@dancingai/feedback/model';
import {currentRecordSchema} from '@dancingai/feedback/contract/schemas';
import {feedbackServiceContract, type FeedbackAttachmentReference, type FeedbackAttachmentRead, type FeedbackContextLink, type FeedbackServiceDiscovery, type FeedbackSubmitInput} from '@dancingai/api/feedback';
import {SERVICE_PROTOCOL} from '@dancingai/api/service';
import {feedbackFixtures} from '../../../prototype/src/model';
import {createContextFixture, type ContextFixture} from '../contexts/context-fixture';

/** @aiPurpose Name the complete controlled Feedback/Context baseline. @aiUsage Reference and actual workspace construct this same fixture; production effects use the separate real service. */
export const FEEDBACK_FIXTURE_BASELINE = 'workbench-feedback-native-v2';
export type FeedbackFixture = {
  baselineId: typeof FEEDBACK_FIXTURE_BASELINE; serverId: string; spaceId: string;
  initialFeedbackId: string; initialConversationId: string; contexts: ContextFixture;
  discovery: FeedbackServiceDiscovery; records: CurrentRecord[]; attachments: FeedbackAttachmentRead[];
};

/** @aiPurpose Build related native records without guessing conversation membership from names. @aiUsage The explicit Review groups the first three opinions; all eight remain independent Annotations. Two ordinary replies retain their own authors/content and one Response owns its own material. */
export function createFeedbackFixture(): FeedbackFixture {
  const contexts = createContextFixture(), serverId = 'feedback-prototype', spaceId = contexts.spaceId;
  const initialFeedbackId = 'comments/FB-0248.yaml', initialConversationId = 'reviews/reading-experience.yaml';
  const records: CurrentRecord[] = [], attachments: FeedbackAttachmentRead[] = [];
  for (const [position, item] of feedbackFixtures.entries()) {
    const reference = contexts.catalogue.items[position], address = `comments/${item.id}.yaml`;
    const created_at = new Date(reference.summary.capturedAt).toISOString();
    records.push(currentRecordSchema.parse({address, content: item.body, metadata: {
      schema: 'feedback-annotation', title: item.title, status: item.status, author: item.author, created_at, tags: item.tags,
      ...(item.replies.length ? {next_reply: item.replies.length + 1} : {}),
      target: {kind: 'directory', ref: '.'},
      feedbackService: {target: {kind: 'url', ref: reference.summary.page.url}, contextRefs: [{markerId: 1, reference}]},
    }}));
    for (const [index, reply] of item.replies.entries()) {
      const responseId = `responses/${item.id}-${index + 1}.yaml`;
      const resourceId = `resources/${item.id}-response-note.txt`;
      const minutes = (time: string) => Number(time.split(':')[0]) * 60 + Number(time.split(':')[1]);
      const replyCreatedAt = new Date(Date.parse(created_at) + (minutes(reply.time) - minutes(item.time)) * 60_000).toISOString();
      records.push({address: responseId, content: reply.body, metadata: {
        schema: 'feedback-response', reply_to: address, author: reply.author, created_at: replyCreatedAt, sequence: index + 1,
        ...(position === 0 && index === 0 ? {outputs: [resourceId]} : {}), feedbackService: {contextRefs: []},
      }});
      if (position === 0 && index === 0) attachments.push({serverId, spaceId, feedbackId: responseId, resourceId, name: 'response-note.txt', mediaType: 'text/plain', bytesBase64: btoa('Original response material; owned by this Response.')});
    }
  }
  records.push({address: initialConversationId, content: '阅读体验与窄屏连续性', metadata: {
    schema: 'feedback-review', title: 'Reading Room · 阅读体验', author: '林悦', created_at: '2026-11-16T15:42:00.000Z',
    members: feedbackFixtures.slice(0, 3).map(item => `comments/${item.id}.yaml`),
  }});
  for (const attachment of attachments) records.push(currentRecordSchema.parse({address: attachment.resourceId, content: '', metadata: {
    schema: 'feedback-resource', name: attachment.name, mediaType: attachment.mediaType,
    byteLength: atob(attachment.bytesBase64).length, location: {blob: `bytes/${attachment.resourceId}`}, created_at: '2026-11-16T15:42:00.000Z',
  }}));
  const discovery: FeedbackServiceDiscovery = {protocol: SERVICE_PROTOCOL, endpoint: 'https://feedback-mock.invalid/', profile: 'feedback-only',
    server: {id: serverId, name: 'Reading Room · 受控样本'}, actor: {id: 'prototype-reviewer', displayName: '林悦'}, access: {mode: 'public'},
    spaces: [{id: spaceId, name: 'Reading Room', capabilities: {create: true, reply: true, setStatus: true, handling: true, observeCurrent: false, attachmentUpload: true}}],
  };
  return {baselineId: FEEDBACK_FIXTURE_BASELINE, serverId, spaceId, initialFeedbackId, initialConversationId, contexts, discovery, records, attachments};
}

/** @aiPurpose Project the same eight opinions into a native submission after the fixture's resources are uploaded. */
export function createFeedbackPreviewSubmission(input: {spaceId: string; requestId: string; contextRefs?: FeedbackContextLink[]; attachmentRefs?: FeedbackAttachmentReference[]}): FeedbackSubmitInput {
  const contexts = createContextFixture();
  const comments = feedbackFixtures.map((item, index) => ({clientId: item.id, title: item.title, body: item.body,
    target: {kind: 'url' as const, ref: contexts.catalogue.items[index].summary.page.url},
    contextRefs: structuredClone(input.contextRefs ?? []), ...(input.attachmentRefs?.length ? {attachmentRefs: structuredClone(input.attachmentRefs)} : {})}));
  return feedbackServiceContract.submitFeedback['~orpc'].inputSchema!.parse({spaceId: input.spaceId, requestId: input.requestId, conversations: [
    {clientId: 'reading-experience', title: 'Reading Room · 阅读体验', comments: comments.slice(0, 3)},
    ...comments.slice(3).map(comment => ({clientId: comment.clientId, title: comment.title, comments: [comment]})),
  ]});
}
