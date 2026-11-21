/** @aiPurpose Public binding and asset utilities; browser-safe connections use /sdk. */
export {createFeedbackServiceBinding, type FeedbackServiceBindingOptions, type FeedbackServiceSpaceConfiguration, type FeedbackActor, type FeedbackObservationGrant} from './feedback-service/node.js';
export { readWorkbenchAssets } from "./assets.js";
export type { HostAsset, HostCloseResult } from "./host.js";


export {createAuthenticatedFeedbackBindings, type AuthenticatedFeedbackBindingsOptions, type AuthenticatedFeedbackBindings} from './feedback-service/authenticated-bindings.js';
export * from './service/index.js';
