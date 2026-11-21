/** @aiPurpose Compile current-file Feedback consumers without replacing original data or services. */
import type { FeedbackAddress, CurrentRecord } from '@dancingai/feedback/model';
import type { CurrentQueryResponse, CurrentRead } from '@dancingai/feedback/service';
import type { LocalFeedbackClient, LocalFeedbackMutationResult } from '@dancingai/api/local-feedback';
import { createReadFence, type SourceLease, type ObjectLocation } from '../../ui/src/files/application/index.ts';

/** @aiPurpose Read a complete file address with original query evidence. @aiUsage This consumer deliberately does not map partial/invalid/QueryError to an empty list or generic status. */
export async function consumeDiscussion(
  lease: SourceLease<LocalFeedbackClient>, location: ObjectLocation<FeedbackAddress>, key: (value: ObjectLocation) => string,
  publish: (value: CurrentQueryResponse<CurrentRead>) => void,
) {
  const fence = createReadFence(lease, location, key);
  try {
    const ticket = fence.begin();
    const result: CurrentQueryResponse<CurrentRead> = await lease.ports.read({ address: location.locator });
    if (ticket.isCurrent()) publish(result);
    return result;
  } finally { fence.dispose(); }
}

/** @aiPurpose Keep a domain-owned record draft and unknown result bound to the original location. @aiUsage The host only holds this owner-supplied reference; it never serializes or retargets the intent when navigation changes. */
export interface OriginalDiscussionRecovery {
  readonly target: ObjectLocation<FeedbackAddress>;
  readonly draft: CurrentRecord;
  readonly result: LocalFeedbackMutationResult;
}

/** @aiPurpose Demonstrate exhaustive original mutation handling without a platform retry state. @aiUsage These labels are presentation only; unknown retains requestId/originalRequest with its domain owner. */
export function describeOriginalMutation(result: LocalFeedbackMutationResult): string {
  switch (result.state) {
    case 'saved': return result.address;
    case 'refused': return result.message;
    case 'unknown': return result.originalRequest.requestId;
    default: { const exhaustive: never = result; return exhaustive; }
  }
}
