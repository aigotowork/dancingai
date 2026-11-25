/** Retained common Annotation authority and lossless legacy Issue projection. */
import {captureInspectionAnnotation, InspectionAnnotationAggregate, inspectionOpinion, inspectionResolution, type InspectionAnnotation} from '@dancingai/inspection-contracts/values';
import {InspectionAnnotationSchema, isIssueRecord, type IssueRecord} from '@dancingai/inspection-contracts/protocol';

export type RetainedInspectionContext = Omit<IssueRecord, 'id' | 'annotation' | 'resolution' | 'revision' | 'createdAt'>;
export type RetainedAnnotation = InspectionAnnotation<RetainedInspectionContext>;

export function retainedAnnotation(issue: IssueRecord): RetainedAnnotation {
  const {id, annotation, resolution, revision, createdAt, ...context} = issue;
  return captureInspectionAnnotation({id, context, opinion: annotation, resolution, revision, createdAt,
    target: `inspection-target/${encodeURIComponent(issue.scope.projectId)}/${encodeURIComponent(issue.scope.sessionId)}`,
    resources: [...(issue.evidence.screenshot.status === 'captured' ? issue.evidence.screenshot.references.map(image => ({address: image.id, content: '', metadata: {schema: 'feedback-resource' as const, location: {blob: image.id}, source: {kind: 'inspection-screenshot', issueId: id, projectId: issue.scope.projectId, sessionId: issue.scope.sessionId}}})) : []), ...(issue.referenceImages ?? []).map(image => ({address: image.id, content: '', metadata: {
      schema: 'feedback-resource' as const, location: {blob: image.id}, name: image.name, mediaType: image.mediaType, byteLength: image.byteLength,
      source: {kind: 'inspection-reference-image', issueId: id, projectId: issue.scope.projectId, sessionId: issue.scope.sessionId},
    }}))],
  });
}

export function retainedIssue(value: RetainedAnnotation): IssueRecord {
  const annotation = inspectionOpinion(value), resolution = inspectionResolution(value);
  return structuredClone({...value.context, id: value.annotation.address, ...(annotation === undefined ? {} : {annotation}),
    createdAt: value.createdAt, revision: value.revision, resolution}) as IssueRecord;
}

export function isRetainedAnnotation(value: unknown): value is RetainedAnnotation {
  return Boolean(value && typeof value === 'object' && 'schema' in value && value.schema === 'inspection-annotation/1');
}

/** Validate the native record directly; project its capture facts for the existing cross-field checks. */
export function decodeRetainedAnnotation(value: unknown): {
  annotation: RetainedAnnotation;
  issue: IssueRecord;
  legacy: boolean;
} {
  if (isRetainedAnnotation(value)) {
    const parsed = InspectionAnnotationSchema.parse(value);
    const issue = retainedIssue(parsed);
    if (!isIssueRecord(issue)) throw new TypeError('Invalid retained Annotation context');
    return {annotation: value, issue, legacy: false};
  }
  if (!isIssueRecord(value)) throw new TypeError('Invalid retained Issue');
  return {annotation: retainedAnnotation(value), issue: value, legacy: true};
}

export function updateRetainedAnnotation(previous: RetainedAnnotation | undefined, issue: IssueRecord): RetainedAnnotation {
  if (!previous) return retainedAnnotation(issue);
  if (previous.revision === issue.revision) return structuredClone(previous);
  return new InspectionAnnotationAggregate(previous).setResolution(issue.resolution, previous.revision);
}

export function readRetainedAnnotation(value: unknown): RetainedAnnotation {
  return structuredClone(decodeRetainedAnnotation(value).annotation);
}
