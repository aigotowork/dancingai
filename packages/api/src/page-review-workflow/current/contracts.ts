/** @aiPurpose Preserve original retained Inspection facts as explicit current Feedback material. */
import type {RetainedInspectionSnapshot, RetainedInspectionSelection} from '../../inspection/server/index.js';

/** @aiPurpose Select a specific historical revision without asserting a live Document. @aiUsage The host binds the reader's authority/project before accepting this selector. */
export type RetainedFeedbackSelection = RetainedInspectionSelection & {expectedRevision: number};
/** @aiPurpose Keep the exact UTF-8 archive and its gaps for explicit review and copying. @aiUsage This is read-only preparation, not a receipt, live capture, or permission to write; preserve content and digest together. */
export type RetainedFeedbackMaterial = Pick<RetainedInspectionSnapshot, 'format' | 'identity' | 'content' | 'digest'> & {
  gaps: string[];
  missingReferences: {kind: string; id: string}[];
};
