/** @aiPurpose Describe ordinary editing of the one root .icomment.yaml configuration. */
import type {FileFeedbackAddressInput, FileFeedbackPlacement, FileFeedbackWorkspace} from './contracts.js';

/** @aiPurpose Retain the actual configuration path even when its content is invalid. @aiUsage Missing configuration is valid defaults; invalid content is repairable only through direct editing. */
export type FileFeedbackConfiguration = {
  root: string; configFile: string; exists: boolean;
} & ({state: 'valid'; workspace: FileFeedbackWorkspace} | {state: 'invalid'; diagnostic: string});

/** @aiPurpose Change one placement policy without changing scan or unrelated rules. @aiUsage scope is a root-relative directory; dot changes global placement, other scopes upsert that exact rule. */
export type FileFeedbackConfigurationChange = {scope: string; placement: FileFeedbackPlacement};

/** @aiPurpose Show the exact prospective creation address without filesystem effects. @aiUsage sample uses the same explicit directory/name input as fileFeedbackAddress; deeper rules remain effective. */
export type FileFeedbackConfigurationPreview = {
  configFile: string; workspace: FileFeedbackWorkspace; sample: FileFeedbackAddressInput; address: string;
};
