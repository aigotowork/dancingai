/** Compact original intent keeps byte identity without retaining transport payloads. */
import type {LocalFeedbackConversationInput, LocalFeedbackConversationIntent} from './contract.js';
import {decodeResourceTransfer, prepareLocalFeedbackResource} from './resource-transfer.js';
import {localFeedbackConversationIntentSchema} from './schema/conversations.js';

export async function localFeedbackConversationIntent(input: LocalFeedbackConversationInput): Promise<LocalFeedbackConversationIntent> {
  const original = structuredClone(input);
  return localFeedbackConversationIntentSchema.parse({...original, conversations: await Promise.all(original.conversations.map(async conversation => ({...conversation,
    annotations: await Promise.all(conversation.annotations.map(async annotation => ({...annotation, ...(annotation.attachments ? {
      attachments: await Promise.all(annotation.attachments.map(async ({base64, ...descriptor}) => {
        const prepared = await prepareLocalFeedbackResource({name: descriptor.name, mediaType: descriptor.mediaType, bytes: decodeResourceTransfer(base64)});
        return {...descriptor, digest: prepared.digest, byteLength: prepared.byteLength};
      })),
    } : {})}))),
  })))});
}
