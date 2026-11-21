/** @aiPurpose Declare explicit current-file provider ownership for the existing API listener. */
import type {Feedback} from '@dancingai/feedback/node';
import type {LocalFeedbackHostBinding} from '../local-feedback/node.js';
/** @aiPurpose Supply the original fixed host generation and root. @aiUsage Factories may select existing configured providers; requests never supply these values. */
export type CurrentFeedbackScope = {projectId: string; instanceId: string; projectRoot: string; origin(): string};
/** @aiPurpose Borrow one original current-file service and its single writer. @aiUsage admit must check current project permissions; author text never grants authority. */
export type CurrentFeedbackAccess = {feedback: Feedback; writable: boolean; admit(operation: 'read' | 'reply', address: string): Promise<boolean>;
  /** Explicit already-mounted directory binding; lookup rechecks its configured Origin/root/scan. Omission never guesses a workspace from projectId. */
  directoryFeedback?: Pick<LocalFeedbackHostBinding, 'locateCurrent'>;
};
/** @aiPurpose Own a separately injected provider until the binding actually drains. @aiUsage Dispose only resources acquired by this configuration. */
export type CurrentFeedbackConfiguration = CurrentFeedbackAccess & {dispose(): Promise<void>};
/** @aiPurpose Mount an optional feature without startup initialization. @aiUsage Return undefined for unavailable configuration; a thrown setup error closes acquired resources. */
export type CurrentFeedbackFactory = (scope: CurrentFeedbackScope) => CurrentFeedbackConfiguration | undefined | Promise<CurrentFeedbackConfiguration | undefined>;
/** @aiPurpose Expose the finite Node mounting adapter. @aiUsage Usually mount through Local/MultiProjectApplicationOptions.currentFeedback. */
export {createCurrentFeedbackBinding} from './binding.js';
