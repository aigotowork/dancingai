/** @aiPurpose Verify downstream usage exclusively through public fixed-feedback declarations. */
import {createCurrentFeedbackSharing, type CurrentFeedbackSharingInput, type CurrentReviewSelection, type FixedFeedbackShareReader} from '@dancingai/feedback/sharing';
import {createFeedback, type FileFeedback} from '@dancingai/feedback/node';
import {createFileFeedbackShareStore} from '@dancingai/feedback/storage/files/sharing';
import {openFileFeedbackStore, resolveFileFeedbackWorkspace} from '@dancingai/feedback/storage/files';
import type {CurrentFeedbackShareSubmission} from '@dancingai/feedback/reviews';
import type {FixedFeedbackShare} from '@dancingai/feedback/model/sharing';

/** @aiPurpose Compile the portable preview/explicit submission/fixed reader flow. @aiUsage This function is a declaration consumer, not runtime evidence. */
export async function portable(input: CurrentFeedbackSharingInput, selection: CurrentReviewSelection) {
  const service = createCurrentFeedbackSharing(input), preview = await service.preview(selection);
  if (!preview.ok) return preview;
  const command: CurrentFeedbackShareSubmission = {selection, destination: 'shared/round.json', title: 'Review', expectedVersion: preview.value.version};
  const result = await service.submit(command);
  if (!result.ok) return result;
  const reader: FixedFeedbackShareReader = service.reader;
  const fixed = await reader.read(result.value.address, result.value.digest);
  if (!fixed.ok) return fixed;
  const share: FixedFeedbackShare = fixed.value.share;
  for (const resource of share.content.resources) if (resource.content.state === 'copied') await reader.readAsset(fixed.value, resource.content.asset);
  return fixed;
}
/** @aiPurpose Compile independent file-reader and borrowed-owner composition. @aiUsage Workspace selection and lifecycle remain with the caller. */
export async function node(root: string, borrowed: FileFeedback) {
  const workspace = await resolveFileFeedbackWorkspace({cwd: root, configFile: false});
  const store = createFileFeedbackShareStore({bytes: openFileFeedbackStore(workspace)});
  const shared = createCurrentFeedbackSharing({source: {source: borrowed.sharing.source, queries: borrowed.service.queries,
    resources: borrowed, resolveReference: borrowed.paths.reference}, store});
  const own = await createFeedback({storage: {kind: 'files'}, cwd: root, configFile: false});
  try {return await shared.preview({kind: 'addresses', addresses: ['feedback.yaml']});} finally {await own.close();}
}
