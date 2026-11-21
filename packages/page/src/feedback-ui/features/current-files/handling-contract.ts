/** @aiPurpose Borrow canonical handling operations without granting new host authority or duplicating the domain DTO. */
import type {LocalFeedbackOperations} from '@dancingai/api/local-feedback';
/** @aiPurpose Supply only implemented processing/verification operations to the optional panel. @aiUsage Each call retains the original binding; returned results still require inspecting every canonical step. */
export type FeedbackHandlingClient = Pick<LocalFeedbackOperations, 'observeDecision' | 'readHandling' | 'compareDecision' | 'reportHandling' | 'decideHandling'>;
/** @aiPurpose Keep address placement with the host while Feedback owns the complete action UI. @aiUsage Allocation is pure and produces a new standalone destination, never permission or a retry. Do not mount until the client is callable. */
export type FeedbackHandlingOptions = {client: FeedbackHandlingClient; allocateAddress(): string};
