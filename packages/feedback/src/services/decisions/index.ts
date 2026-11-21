/** @aiPurpose Expose bounded Feedback handling with original file/blob basis and distinct record/status effects. */
export type * from './contracts.js';
export {composeCurrentFeedbackDecisions} from './service.js';
export type {CurrentDecisionBasis, CurrentDecisionMaterial, CurrentHandling, CurrentHandlingRecord, CurrentHandlingRead} from '../../model/model/decisions/index.js';
export {currentDecisionActions} from '../../model/model/decisions/index.js';
