/** @aiPurpose Describe the existing fixed native policy without a second value source. */
import type {BrowserHostOptions} from '@dancingai/feedback-native';
/** @aiPurpose Bind both native candidates to the same original identity and transport limits. @aiUsage Supply actual chrome.runtime separately. */
export const configuration: Omit<BrowserHostOptions, 'runtime'>;
