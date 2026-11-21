/** @aiPurpose Preserve original observation/discussion identity values without opening the retired write workflow. */
import type {ProjectId, FrozenAnnotation} from '@dancingai/feedback/history-model';

/** Original selection facts; these do not grant access or prove a current Document. */
export type ObservationSelection = {
  readonly retainedSessionId: string;
  readonly issueId: string;
  readonly expectedRevision: number;
};

/** Original imported Feedback basis, independent of current Issue revision and current discussion. */
export type ObservationDiscussion = {
  readonly authorityId: string;
  readonly projectId: ProjectId;
  readonly observation: ObservationSelection;
} & ({readonly status: 'not-found'} | {readonly status: 'found'; readonly basis: FrozenAnnotation; readonly archivedRevision: number});
