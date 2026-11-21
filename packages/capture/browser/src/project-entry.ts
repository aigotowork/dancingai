/** @aiPurpose Exposes the trusted project runtime separately from the accepted page capture entry. */

/** @aiPurpose Publishes executable host and worker composition. @aiUsage Product injects its public port; only the trusted extension worker installs privileged handlers. */
export { createBrowserProjectHost } from './project-host.js';
export type { BrowserProjectHost, BrowserProjectHostOptions, BrowserProjectApproval, BrowserProjectPreview } from './project-host.js';

/** @aiPurpose Publishes explicit capture retention and delivery operations for the trusted host. @aiUsage The worker is the sole dispatch authority; pure/fault consumers must inject their own private store. */
export { openBrowserIntentStore, retainBrowserCaptureIntent } from './pending-intent.js';
export {openBrowserIntentHistory} from './history-reading.js';
export type {BrowserIntentHistory} from './history-reading.js';
export type { BrowserCaptureIntent, BrowserIntentRecord, BrowserIntentDelivery, BrowserIntentStore, BrowserIntentRetention, BrowserActionReference } from './pending-intent.js';
export { dispatchBrowserCapture, recoverBrowserCapture } from './submission.js';
export type { BrowserSubmissionOutcome } from './submission.js';
export { discoverBrowserSources, associateBrowserSource, sameBrowserProjectTarget } from './project-association.js';

/** @aiPurpose Reuses the canonical required composition declarations. @aiUsage No Product implementation is imported by this entry. */
export type { BrowserProjectTarget, BrowserProjectProfile, BrowserProjectHostPort, BrowserProjectSession } from './project-contract.js';
