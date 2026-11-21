/** @aiPurpose Coordinate explicit retained-material copying through the canonical directory client. */
import {prepareLocalFeedbackResource, type LocalFeedbackClient, type LocalFeedbackBinding, type LocalFeedbackImportResult, type LocalFeedbackMutationResult} from '../../local-feedback/client.js';
import type {RetainedFeedbackMaterial} from '../../page-review-workflow/current/index.js';

/** @aiPurpose Keep the exact original requests and separately known effects through navigation/restart. @aiUsage Retained attempts are for inspection only; there is deliberately no resume/retry operation. */
export type RetainedContinuation = {
  version: 1; reference: string; scope: LocalFeedbackBinding;
  material: RetainedFeedbackMaterial; content: string; author?: string;
  resourceRequestId: string; annotationRequestId: string;
  phase: 'prepared' | 'importing' | 'creating' | 'finished';
  imported?: LocalFeedbackImportResult; annotation?: LocalFeedbackMutationResult;
  unknown?: 'import' | 'annotation'; retentionError?: string;
};

/** @aiPurpose Create one non-replayable continuation with durable-before-dispatch checkpoints. @aiUsage Persist each checkpoint before its next effect; keep returned original state even if later persistence fails. Gap consent applies to this exact archive. */
export async function createRetainedContinuation(options: {
  client: LocalFeedbackClient; material: RetainedFeedbackMaterial; content: string; author?: string;
  retain(attempt: RetainedContinuation): Promise<void>;
}) {
  const material = structuredClone(options.material), content = options.content;
  if (!content.trim() || new TextEncoder().encode(content).byteLength > 65536) throw new Error('Write a nonempty feedback body within 64 KiB.');
  const upload = await prepareLocalFeedbackResource({name: 'inspection-observation.json', mediaType: 'application/json',
    bytes: new TextEncoder().encode(material.content), source: {kind: 'retained-inspection', ...material.identity, archiveDigest: material.digest, gaps: material.gaps}});
  if (upload.digest !== material.digest || upload.byteLength > 1048576) throw new Error('The original archive bytes or budget differ.');
  let state: RetainedContinuation = {version: 1, reference: crypto.randomUUID(), scope: structuredClone(options.client.binding), material,
    content, ...(options.author === undefined ? {} : {author: options.author}), resourceRequestId: upload.requestId,
    annotationRequestId: crypto.randomUUID(), phase: 'prepared'};
  let started = false;
  const snapshot = () => structuredClone(state);
  const persist = async () => {try {await options.retain(snapshot()); return true;} catch (error) {state.retentionError = error instanceof Error ? error.message : String(error); return false;}};
  return {
    inspect: snapshot,
    async execute(acceptGaps: boolean): Promise<RetainedContinuation> {
      if (started) throw new Error('Original continuation was already attempted; inspect it without replaying.');
      if (material.gaps.length && !acceptGaps) throw new Error('Explicitly accept the displayed original material gaps.');
      started = true;
      state.phase = 'importing';
      if (!await persist()) return snapshot();
      try {state.imported = await options.client.importResource(upload);} catch {state.unknown = 'import';}
      if (!await persist() || state.unknown || state.imported?.state !== 'returned' || !state.imported.result.ok) {state.phase = 'finished'; await persist(); return snapshot();}
      const resource = state.imported.result.value.address;
      state.phase = 'creating';
      if (!await persist()) return snapshot();
      try {state.annotation = await options.client.createAnnotation({requestId: state.annotationRequestId, content, ...(state.author === undefined ? {} : {author: state.author}), target: {kind: 'resource', ref: resource}, resources: [resource]});}
      catch {state.unknown = 'annotation';}
      state.phase = 'finished'; await persist(); return snapshot();
    },
  };
}
