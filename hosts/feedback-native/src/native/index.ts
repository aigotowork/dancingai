/** @aiPurpose Explicit current file and closed-copy recovery Node composition; imports acquire no resources. */
export {createStdioChannel} from './framing.js';
export type {NativeJsonChannel} from '../transport.js';
export {serveNativeFiles} from '../current/host.js';
export {readNativeFileConfiguration, validateNativeFileConfiguration} from '../current/configuration.js';
export type {NativeFileConfiguration} from '../current/configuration.js';
export {serveNativeRecovery} from '../recovery/host.js';
export {readRecoveryConfiguration, validateRecoveryConfiguration} from '../recovery/configuration.js';
export type {NativeRecoveryConfiguration} from '../recovery/configuration.js';
