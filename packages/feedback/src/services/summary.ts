/** @aiPurpose Project an already observed direct document into a finite list summary without another read. */
import type {CurrentDocument, CurrentMetadata} from '../model/model/index.js';
import type {CurrentRecordSummary} from './contracts.js';

const fields = {title: 200, description: 512, status: 256, author: 256, role: 256, created_at: 64} as const;
function schema(value: unknown): CurrentMetadata['schema'] | undefined {
  switch (value) {
    case 'feedback-annotation': case 'feedback-response': case 'feedback-resource': case 'feedback-review': return value;
  }
}
function prefix(text: string, limit: number): {text: string; truncated: boolean} {
  let result = '', count = 0;
  for (const point of text) {if (count++ === limit) return {text: result, truncated: true}; result += point;}
  return {text: result, truncated: false};
}

/** @aiPurpose Reuse the direct directory carrier observation for display. @aiUsage The caller owns validation/diagnostics; no body, arbitrary metadata or relation evidence escapes in the summary. */
export function directRecordSummary(document: CurrentDocument, fingerprint: string, model: CurrentRecordSummary['model']): CurrentRecordSummary | undefined {
  const selected = schema(document.metadata.schema); if (!selected) return;
  const summary: CurrentRecordSummary = {kind: 'summary', address: document.address, schema: selected, fingerprint, model, omittedFields: []};
  for (const [key, maximum] of Object.entries(fields) as [keyof typeof fields, number][]) {
    if (key === 'title' && selected !== 'feedback-annotation' && selected !== 'feedback-review') continue;
    const value = document.metadata[key]; if (typeof value !== 'string') continue;
    if (prefix(value, maximum).truncated) summary.omittedFields.push(key); else summary[key] = value;
  }
  const preview = prefix(document.content, 160); summary.preview = preview;
  if (preview.truncated) summary.omittedFields.push('preview');
  const resources = selected === 'feedback-annotation' ? document.metadata.resources : selected === 'feedback-response' ? document.metadata.outputs : undefined;
  if (Array.isArray(resources)) summary.resourceCount = resources.length;
  const target = document.metadata.target;
  if (selected === 'feedback-annotation' && target && typeof target === 'object' && !Array.isArray(target)) {
    summary.target = {resolution: 'unchecked'};
    if ('kind' in target && (target.kind === 'file' || target.kind === 'directory' || target.kind === 'resource')) summary.target.kind = target.kind;
    if ('ref' in target && typeof target.ref === 'string') {
      if (new TextEncoder().encode(target.ref).byteLength <= 16 * 1024) summary.target.ref = target.ref;
      else summary.omittedFields.push('target.ref');
    }
  }
  return summary;
}
