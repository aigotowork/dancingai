/** Compose the shared envelope with the native retained capture contract. */
import {InspectionAnnotationValueSchema} from '../../values/inspection-annotation.js';
import {IssueRecordSchema} from './review-issue.js';

export const RetainedInspectionContextSchema = IssueRecordSchema.omit({id: true, annotation: true, resolution: true, revision: true, createdAt: true});
export const InspectionAnnotationSchema = InspectionAnnotationValueSchema.extend({context: RetainedInspectionContextSchema});
