import {captureInspectionAnnotation, inspectionOpinion, inspectionResolution, type InspectionAnnotation} from '@dancingai/inspection-contracts/values';
import type {RuntimeIssue} from './issue-contracts.js';

export type RuntimeInspectionContext = Omit<RuntimeIssue, 'id' | 'annotation' | 'resolved' | 'resolution' | 'version' | 'timestamp'>;
export type RuntimeAnnotation = InspectionAnnotation<RuntimeInspectionContext>;

export function runtimeAnnotation(issue: RuntimeIssue): RuntimeAnnotation {
  const {id, annotation, resolved: _resolved, resolution, version, timestamp, ...context} = issue;
  return captureInspectionAnnotation({id, context, opinion: annotation, resolution, revision: version, createdAt: timestamp,
    target: `inspection-target/${encodeURIComponent(issue.projectId)}/${encodeURIComponent(issue.sessionId)}`,
    resources: [...(issue.evidence.screenshot.status === 'captured' ? issue.evidence.screenshot.value.map(image => ({address: image.id, content: '', metadata: {schema: 'feedback-resource' as const, location: {blob: image.id}, mediaType: image.mimeType, source: {kind: 'inspection-screenshot', issueId: id, projectId: issue.projectId, sessionId: issue.sessionId}}})) : []), ...(issue.referenceImages ?? []).map(image => ({address: image.id, content: '', metadata: {
      schema: 'feedback-resource' as const, location: {blob: image.id}, name: image.name, mediaType: image.mediaType, byteLength: image.byteLength,
      source: {kind: 'inspection-reference-image', issueId: id, projectId: issue.projectId, sessionId: issue.sessionId},
    }}))],
  });
}

export function runtimeIssue(value: RuntimeAnnotation): RuntimeIssue {
  const annotation = inspectionOpinion(value), resolution = inspectionResolution(value);
  return structuredClone({...value.context, id: value.annotation.address, ...(annotation === undefined ? {} : {annotation}),
    timestamp: value.createdAt, version: value.revision, resolution, resolved: resolution.status === 'resolved'});
}
