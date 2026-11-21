/** Compatibility entry for the full Page API. Use /local, /react or /host for a lightweight static graph. */
export * from './runtime.js';
export {mountReviewPageHost, default} from './host/index.js';
export type {ReviewPageHostOptions} from './host/index.js';
