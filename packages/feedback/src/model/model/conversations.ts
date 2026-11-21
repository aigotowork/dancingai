/** Public conversation values derive from the executable native schemas. No Node runtime imports. */
import type {z} from 'zod';
import type * as s from '../../contract/schemas/conversations.js';
export type FeedbackConversationSubmit = z.infer<typeof s.conversationSubmitSchema>;
export type FeedbackConversationCreate = z.infer<typeof s.conversationCreateSchema>;
export type FeedbackConversationAppend = z.infer<typeof s.conversationAppendSchema>;
export type FeedbackConversationReply = z.infer<typeof s.conversationReplySchema>;
export type FeedbackConversationLookup = z.infer<typeof s.conversationLookupSchema>;
export type FeedbackConversationSubmission = z.infer<typeof s.conversationSubmissionSchema>;
export type FeedbackConversationStep = z.infer<typeof s.conversationStepSchema>;
