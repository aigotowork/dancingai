/** @aiPurpose Compose file-backed sharing for an explicitly selected file workspace; this Node binding is separate from portable sharing. */
import {openFileFeedbackStore} from '../../storage/files/index.js';
import {createFeedbackShareStore} from '../../storage/sharing/index.js';
import type {CurrentFileFeedback} from './file-composition.js';
import type {CurrentFeedbackSharing, CurrentFeedbackSharingLimits} from '../../services/sharing/contracts.js';
import type {FixedFeedbackShareStore} from '../../model/model/sharing/index.js';
import {createCurrentFeedbackSharing} from '../../services/sharing/service.js';
export type * from '../../services/sharing/contracts.js';

/** @aiPurpose Borrow a current owner for source reads and use an explicit or same-workspace fixed store. @aiUsage The caller retains owner lifetime. Rebinding requires a new sharing composition; this factory starts no listener, index or background work. */
export function createFileFeedbackSharing(input: {feedback: CurrentFileFeedback; store?: FixedFeedbackShareStore; limits?: CurrentFeedbackSharingLimits; maxManifestBytes?: number}): CurrentFeedbackSharing {
  const feedback = input.feedback;
  return createCurrentFeedbackSharing({source: {source: feedback.workspace.root, queries: feedback.service.queries, resources: feedback, resolveReference: feedback.paths.reference},
    store: input.store ?? createFeedbackShareStore({bytes: openFileFeedbackStore(feedback.workspace), maxManifestBytes: input.maxManifestBytes,
      maxAssetBytes: input.limits?.resourceBytes, maxTotalAssetBytes: input.limits?.totalAssetBytes}), limits: input.limits});
}
