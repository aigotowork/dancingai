/** @aiPurpose Supply the unified batch receipt contract for scoped Page service tests. */
import type {FeedbackSubmitInput, FeedbackSubmissionResult} from '@dancingai/api/feedback';
export function savedBatch(originalRequest: FeedbackSubmitInput, address = 'conversation/1'): FeedbackSubmissionResult {
  const steps = originalRequest.conversations.flatMap((conversation, index) => {
    const id = conversation.clientId ?? String(index);
    return [...conversation.comments.flatMap((comment, commentIndex) => {
      const commentId = `${id}/${comment.clientId ?? String(commentIndex)}`;
      return {kind: 'annotation' as const, id: commentId, address: `${address}/comment/${commentIndex}`, effect: 'saved' as const};
    }), {kind: 'conversation' as const, id, address: index ? `${address}/${index}` : address, effect: 'saved' as const}];
  });
  return {serverId: 'server', spaceId: originalRequest.spaceId, originalRequest: structuredClone(originalRequest), state: 'returned', result: {ok: true, value: {requestId: originalRequest.requestId, address: 'requests/original.yaml', signature: 'original-signature', state: 'complete', steps}}};
}
