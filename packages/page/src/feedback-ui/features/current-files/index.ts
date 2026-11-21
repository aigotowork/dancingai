/** @aiPurpose Publish finite current-file reading, discussion and attachment features without a Project prerequisite. */
export {FileDiscussion} from './FileDiscussion.js';
export {CurrentFileRecords, fileRecordLabel} from './FileRecords.js';
export {Coverage, RecordContent} from './CurrentRead.js';
export {SavedMaterials} from './SavedMaterials.js';
export {useFileDiscussion} from './useFileDiscussion.js';
export {CurrentFilesProvider, type CurrentFilesButtonProps} from './presentation.js';
export {browserRecovery, type CurrentFilesRecovery} from './recovery-storage.js';
export {ResourceMessageComposer} from './attachments/ResourceMessageComposer.js';
export {MessageResources} from './attachments/MessageResources.js';
export {AttachmentPicker} from './attachments/AttachmentPicker.js';
export {AttachmentJournal} from './attachments/AttachmentJournal.js';
export {ResourcePreview} from './attachments/ResourcePreview.js';
export {ResourceReferences} from './attachments/ResourceReferences.js';
export {useAttachmentJournal} from './attachments/use-journal.js';
export {FeedbackCollection} from './FeedbackCollection.js';
export {FeedbackWorkspace} from './FeedbackWorkspace.js';
export {FeedbackComposer} from './FeedbackComposer.js';
export {feedbackStatusLabel, feedbackTitle, feedbackQueueLabels, selectFeedbackSummaries} from './experience-model.js';
export type {FeedbackQueue, FeedbackCollectionFilter, FeedbackCollectionProps, FeedbackTargetSelection, FeedbackWorkspaceProps, FeedbackComposerProps} from './experience-contracts.js';
export type {CurrentFilesClient, CurrentFilesComposerClient} from './client-contract.js';
export {FeedbackDecisionPanel} from './FeedbackDecisionPanel.js';
export type {FeedbackHandlingClient, FeedbackHandlingOptions} from './handling-contract.js';

export {FeedbackSharingWorkspace} from './sharing/index.js';
export type {FeedbackSharingClient, FeedbackSharingLocation, FeedbackSharingWorkspaceProps} from './sharing/index.js';
