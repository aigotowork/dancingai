/** @aiPurpose Read one original Inspection archive for an explicit current-file continuation. */
import {createHash} from 'node:crypto';
import type {RetainedInspectionReader} from '../../inspection/server/index.js';
import type {RetainedFeedbackMaterial, RetainedFeedbackSelection} from './contracts.js';
export {openPageReviewHistory} from './history-node.js';

/** @aiPurpose Freeze only provider-owned retained facts without collecting or writing anything. @aiUsage Supply the original admitted reader and exact scope; unavailable professional bytes remain visible gaps. */
export async function prepareRetainedFeedback(options: {
  reader: RetainedInspectionReader; authorityId: string; projectId: string;
}, selection: RetainedFeedbackSelection): Promise<RetainedFeedbackMaterial> {
  if (!selection || !Number.isSafeInteger(selection.expectedRevision) || selection.expectedRevision < 1 ||
    [selection.retainedSessionId, selection.issueId].some(value => typeof value !== 'string' || !value.trim() || value.length > 1024)) throw new Error('Select the original retained session, Issue and positive revision.');
  const found = await options.reader.read(structuredClone(selection));
  if (found.status !== 'found') throw new Error(`Original retained observation is ${found.status}; no Feedback was created.`);
  const snapshot = found.snapshot, identity = snapshot.identity;
  if (identity.authorityId !== options.authorityId || identity.projectId !== options.projectId || identity.sessionId !== selection.retainedSessionId ||
    identity.issueId !== selection.issueId || identity.revision !== selection.expectedRevision) throw new Error('Original retained authority or revision differs.');
  if (Buffer.byteLength(snapshot.content) > 1048576 || snapshot.digest !== `sha256:${createHash('sha256').update(snapshot.content).digest('hex')}`) throw new Error('Original archive exceeds the 1 MiB budget or its bytes differ from the digest.');
  const archive = JSON.parse(snapshot.content);
  if (archive.format !== 'inspection-issue-trace/1' || Object.keys(identity).some(key => archive.identity?.[key] !== identity[key as keyof typeof identity])) throw new Error('Archive identity differs from the selected provider snapshot.');
  const trace = snapshot.trace, references = new Map<string, {kind: string; id: string}>(), gaps: string[] = [];
  const retain = (reference: {kind: string; id: string}) => references.set(JSON.stringify([reference.kind, reference.id]), {kind: reference.kind, id: reference.id});
  for (const lane of ['state', 'visual', 'screenshot', 'operation', 'browser', 'anomaly', 'diff', 'timeline'] as const) {
    const value = trace.issue.evidence[lane];
    if (value.status === 'captured') {
      for (const reference of value.references) if ('kind' in reference) retain(reference);
      if (value.partial || value.truncated || value.limitations.length) gaps.push(`${lane}: retained evidence has capture limitations.`);
    } else if (value.status === 'unavailable' || value.status === 'error') gaps.push(`${lane}: ${value.status}; original bytes are not included.`);
  }
  for (const event of trace.events) for (const reference of event.evidence) retain(reference);
  if (trace.partial || trace.truncated || trace.limitations.length || trace.issue.evidence.limitations.length) gaps.push('Retained history is partial or has recorded limitations.');
  const missingReferences = [...references.values()];
  for (const reference of missingReferences) gaps.push(`${reference.kind} ${reference.id}: only the original reference is retained; professional bytes have not been copied.`);
  return {format: snapshot.format, identity: structuredClone(identity), content: snapshot.content, digest: snapshot.digest, gaps, missingReferences};
}
