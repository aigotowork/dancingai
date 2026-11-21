/** Frozen composer values map to native independent comments; native receipts own effects. */
import {localFeedbackConversationInputSchema, localFeedbackConversationResultSchema} from '@dancingai/api/local-feedback';
import type {LocalFeedbackConversationInput, LocalFeedbackConversationIntent, LocalFeedbackConversationResult} from '@dancingai/api/local-feedback';
import type {CompositionSubmitResult, PromptContent} from '../feedback-ui/context-composer/contracts.js';
import {getPromptAttachments, getPromptResources, promptComments, sameJson, validatePromptContent} from '../feedback-ui/context-composer/model.js';
import {formatPageContextPrompt} from '../feedback-ui/context-composer/format.js';
import type {ReferenceImageDraft} from '@dancingai/inspection-contracts/protocol';
import type {PageFileFeedbackOptions, PagePreparedSubmission} from './contracts.js';

/** Own comment/material admission and exact receipt projection, borrowing the live directory grant. */
export class LocalFileConversationAdapter {
  constructor(private readonly options: PageFileFeedbackOptions) {}
  prepare(requestId: string, contents: readonly PromptContent[], images: readonly ReferenceImageDraft[], prepared: PagePreparedSubmission): LocalFeedbackConversationInput {
    if ('context' in prepared) throw new Error('prepareSubmission.context was removed');
    const conversations = contents.map((content, index) => {
      validatePromptContent(content);
      const comments = promptComments(content), extra = index === 0 ? images : [];
      if (extra.length && !(content.body.trim() || content.references.length || getPromptResources(content).length)) comments.push({body: '', references: [], nextId: 1, ...(content.commentId ? {id: content.commentId} : {})});
      const ids = new Set(comments.flatMap(comment => comment.id ? [comment.id] : []));
      return {id: `conversation-${index}`, ...(content.title?.trim() ? {title: content.title.trim()} : {}), annotations: comments.map((comment, commentIndex) => {
        const material = commentIndex === comments.length - 1 && index === 0 ? prepared.materials ?? [] : [];
        const legacyImages = commentIndex === comments.length - 1 ? extra : [];
        const attachments = [
          ...legacyImages.map(image => ({name: image.name, mediaType: image.mediaType, base64: image.base64})),
          ...getPromptAttachments(comment).map(({bytesBase64, ...descriptor}) => ({...descriptor, base64: bytesBase64})),
          ...material.flatMap(item => item.state === 'available' ? [{name: item.name, mediaType: item.mediaType, base64: item.base64}] : []),
        ];
        // Retained remote references remain typed evidence. Their addresses never become local Resource IDs.
        if (comment.references.length) attachments.push({name: 'context-references.json', mediaType: 'application/json', base64: encode({format: 'harness.context-bundle', version: 1, ...comment})});
        if (attachments.length + material.filter(item => item.state === 'unavailable').length > 12) throw new Error('每条评论的附件和引用材料合计不能超过12项。');
        let id = comment.id ?? `comment-${commentIndex}`;
        if (!comment.id) {while (ids.has(id)) id += '-current'; ids.add(id);}
        const resources = getPromptResources(comment).map(({base64: _bytes, ...descriptor}) => descriptor);
        return {id, draft: {content: formatPageContextPrompt(comment.references, comment.body, getPromptResources(comment)), metadata: {
          schema: 'feedback-annotation' as const, status: 'open', target: {kind: 'directory' as const, ref: this.options.client.binding.directory},
          ...(this.options.author ? {author: this.options.author} : {}),
          localFeedback: {resources, materials: material.map(item => item.state === 'unavailable' ? item : {name: item.name, state: item.state, purpose: item.purpose ?? 'evidence', mediaType: item.mediaType})},
        }}, attachments};
      })};
    });
    return localFeedbackConversationInputSchema.parse({requestId, conversations});
  }
  project(value: LocalFeedbackConversationResult, original: LocalFeedbackConversationIntent): CompositionSubmitResult {
    const parsed = localFeedbackConversationResultSchema.safeParse(value);
    if (!parsed.success || !sameJson(parsed.data.originalRequest, original) || parsed.data.scope.rootId !== this.options.client.binding.rootId || parsed.data.scope.instanceId !== this.options.client.binding.instanceId || parsed.data.scope.directory !== this.options.client.binding.directory || !sameJson(parsed.data.scope.document, this.options.client.binding.document)) return {state: 'unknown', message: '原目录或提交收据不匹配，请保留原请求。'};
    const receipt = parsed.data;
    if (receipt.state === 'refused') return {state: 'failed', message: receipt.message, receipt};
    if (receipt.state === 'unknown' || !receipt.result.ok) return {state: 'unknown', message: '原提交结果尚未确认，不会重新发送。', receipt};
    const native = receipt.result.value, steps = native.steps;
    if (native.requestId !== original.requestId) return {state: 'unknown', message: '原请求身份不匹配。', receipt};
    const expected = original.conversations.flatMap(conversation => [
      {kind: 'conversation', id: conversation.id}, ...conversation.annotations.flatMap(annotation => {
        const id = `${conversation.id}/${annotation.id}`;
        return [{kind: 'annotation', id}, ...(annotation.attachments ?? []).flatMap((_, index) => ['bytes', 'resource'].map(kind => ({kind, id: `${id}/attachment/${index}`})))];
      }),
    ]);
    if (native.state === 'complete' && steps.length === expected.length && expected.every(item => steps.filter(step => step.kind === item.kind && step.id === item.id && step.effect === 'saved').length === 1)) return {
      state: 'saved', conversationIds: original.conversations.map(conversation => steps.find(step => step.kind === 'conversation' && step.id === conversation.id)!.address), receipt,
    };
    if (native.state === 'partial' || steps.some(step => step.effect === 'saved')) return {state: 'partial', message: '部分内容已保存，请核对逐项结果；不会重新发送原请求。', receipt};
    return {state: 'unknown', message: '原提交结果尚未完整确认，不会重新发送。', receipt};
  }
}
function encode(value: unknown) {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  let binary = ''; for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}
