/** @aiPurpose Expose handling facts with original file or blob basis, without historical Actor or Receipt dependencies. */
export type * from './contracts.js';
export {CURRENT_DECISION_LIMITS} from './contracts.js';
export {isCurrentDecisionBasis, readCurrentHandling, sameCurrentDecisionSource, currentDecisionActions, currentDecisionMaterialRefs} from './validation.js';
