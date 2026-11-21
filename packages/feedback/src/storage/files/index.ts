/** @aiPurpose Expose ordinary current-file storage, explicit workspace resolution and pure placement helpers. */
/** @aiPurpose Publish the selected configuration and lifetime contract. @aiUsage Current-file mode does not implement historical MetadataRepository or openStorage backend selection. */
export type {FileFeedbackFormat, FileFeedbackPlacement, FileFeedbackLocation, FileFeedbackScope, FileWorkspaceInput, FileFeedbackWorkspace, FileFeedbackStore, FileFeedbackAddressInput, FileFeedbackSiblingInput} from "./contracts.js";
/** @aiPurpose Report explicit configuration and pure path errors. @aiUsage There is no implicit fallback configuration on error. */
export {FileFeedbackError} from "./contracts.js";
/** @aiPurpose Resolve one workspace configuration without initializing business data. @aiUsage Await resolveFileFeedbackWorkspace(input) before constructing a store or query. */
export {resolveFileFeedbackWorkspace} from "./workspace.js";
/** @aiPurpose Construct the canonical Core reader/writer binding. @aiUsage openFileFeedbackStore(workspace) owns no persistent handles and requires no close. */
export {openFileFeedbackStore} from "./store.js";
/** @aiPurpose Publish operation-scoped direct observations and finite placement listing. @aiUsage Application supplies exact-path policy; this reader never initializes discovery or an index. */
export type {FileFeedbackReader, FileFeedbackReaderOptions, FileFeedbackObservation, FileFeedbackObservedRecord, FileFeedbackRecordObservation, FileFeedbackDirectoryOptions, FileFeedbackDirectoryLocation, FileFeedbackDirectoryResult} from './reader-contracts.js';
/** @aiPurpose Open a finite direct-reading owner. @aiUsage Close after one operation to release cached carriers and drain in-flight reads. */
export {openFileFeedbackReader} from './reader.js';
/** @aiPurpose Calculate addresses and naming-based diagnostic candidates. @aiUsage These helpers are pure; known schemas are discoverable throughout the selected scan. */
export {fileFeedbackPath, fileFeedbackAddress, fileFeedbackSiblingAddress, isFileFeedbackCandidate, resolveFileFeedbackAddress, fileFeedbackDirectory, fileFeedbackRef} from "./paths.js";
/** @aiPurpose Publish one root configuration's read/preview/edit values. @aiUsage Configuration is ordinary YAML, independent of Feedback record CRUD. */
export type {FileFeedbackConfiguration, FileFeedbackConfigurationChange, FileFeedbackConfigurationPreview} from './configuration-contracts.js';
/** @aiPurpose Serve native configuration editors with the same resolver and placement calculation. @aiUsage Only update writes; malformed existing data requires direct repair. */
export {readFileFeedbackConfiguration, previewFileFeedbackConfiguration, updateFileFeedbackConfiguration} from './configuration.js';
