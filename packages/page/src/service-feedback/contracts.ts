import type { FeedbackClient } from '@dancingai/api/feedback';
/** Borrowed authenticated connection; Runtime/Document admission remains with the host. */
export interface PageServiceFeedbackOptions {
  readonly client: FeedbackClient;
  /** Host-provided management UI for this same feedback service. */
  readonly managementUrl?: string;
  readonly isCurrent: () => boolean;
  readonly subscribe: (listener: () => void) => () => void;
  readonly onOpenConversation?: (receipt: { serverId: string; spaceId: string; conversationId: string }) => void;
  readonly onOpenFeedback?: (receipt: { serverId: string; spaceId: string; feedbackId: string }) => void;
}
