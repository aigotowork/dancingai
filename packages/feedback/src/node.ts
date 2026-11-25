/** @aiPurpose Construct the selected storage and inject it into the shared Feedback services. */
export {createFeedback} from './composition/node.js';
export {createFeedbackProvider} from './composition/provider.js';
export {createFileImportPlacement} from './bindings/files/import-placement.js';
export type {FeedbackProvider, FeedbackProviderOptions} from './composition/provider.js';
export type * from './composition/contracts.js';
export type * from './services/creation-contracts.js';
export type * from './services/resource-contracts.js';
export type * from './services/importing/index.js';
export type {CurrentFileFeedbackInput, CurrentFileDecisionAdmission, FileWorkspaceInput} from './bindings/files/file-composition.js';
export type {CurrentFileIndexOptions} from './bindings/files/owner-contracts.js';
export type {CurrentQueryProgress, FeedbackCoverage} from './services/contracts.js';
export type {DiscussionAncestorObserver} from './services/facade-contracts.js';
export type {FeedbackObservationOptions, FeedbackCurrentObserver, FeedbackObservationInput, FeedbackObservationResult} from './services/observation/contracts.js';
export {CURRENT_RESOURCE_MAX_BYTES} from './services/resource-contracts.js';
