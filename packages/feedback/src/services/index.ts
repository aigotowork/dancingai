/** @aiPurpose Publish storage-independent Feedback composition and the policies it borrows. */
export type {FeedbackReferences, FeedbackPlacement} from './ports.js';
export {createFeedbackWriteLane} from './write-lane.js';
export type {FeedbackWriteLane} from './write-lane.js';
export {composeFeedbackRecords} from './records.js';
export {composeFeedbackCreation} from './creation.js';
export {composeFeedbackResources, checkResourceReferences} from './resources.js';
export {discussionRoot, nextReplyNumber, prepareReply} from './discussion.js';
export type * from './contracts.js';
export type * from './creation-contracts.js';
export type * from './resource-contracts.js';
export type * from './facade-contracts.js';
export type * from './observation/contracts.js';
export type * from './conversation-contracts.js';
