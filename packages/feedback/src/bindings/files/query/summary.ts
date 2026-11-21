/** @aiPurpose Map bounded SQL scalars to explicit summaries without opening source bodies. */
import type {Diagnostic, ResourceItem} from '@icomment/xschema';
import type {CurrentRecordSummary, CurrentSummaryField, CurrentSummaryTarget} from '../../../services/contracts.js';
import type {Row} from './read.js';

const fields = ['title', 'description', 'status', 'author', 'role', 'created_at'] as const;

/** @aiPurpose Preserve selected schema, version, display omissions and independently checked target state. @aiUsage The SQL view owns field bounds; no metadata, body or complete edge payload crosses this mapper. */
export function summaryRow(row: Row, checked: boolean, diagnostics: Diagnostic[]): CurrentRecordSummary {
  const omittedFields: CurrentSummaryField[] = fields.filter(field => row[field + '_omitted'] === 1);
  if (row.preview_omitted === 1 || row.preview_truncated === 1) omittedFields.push('preview');
  if (row.target_ref_omitted === 1) omittedFields.push('target.ref');
  if (row.target_address_omitted === 1) omittedFields.push('target.address');
  const summary: CurrentRecordSummary = {
    kind: 'summary', address: String(row.path), schema: row.schema as CurrentRecordSummary['schema'],
    model: row.model as ResourceItem['model'], omittedFields,
    ...(typeof row.fingerprint === 'string' ? {fingerprint: row.fingerprint} : {}),
  };
  for (const field of fields) if (typeof row[field] === 'string') summary[field] = row[field];
  if (typeof row.preview === 'string') summary.preview = {text: row.preview, truncated: row.preview_truncated === 1};
  if (typeof row.resource_count === 'number') summary.resourceCount = row.resource_count;
  if (row.schema === 'feedback-annotation') {
    summary.target = {
      resolution: checked ? row.target_resolution as CurrentSummaryTarget['resolution'] : 'unchecked',
      ...(row.target_kind === 'file' || row.target_kind === 'directory' || row.target_kind === 'resource' ? {kind: row.target_kind} : {}),
      ...(typeof row.target_ref === 'string' ? {ref: row.target_ref} : {}),
      ...(checked && row.target_resolution === 'resolved' && typeof row.target_address === 'string' ? {address: row.target_address} : {}),
    };
  }
  if (row.applicability === 'direct' || row.applicability === 'scope') summary.applicability = row.applicability;
  if (checked && typeof row.target_issue === 'string') diagnostics.push({
    code: row.target_issue,
    message: row.target_issue === 'invalid_annotation_target' ? 'Annotation has no usable target declaration.'
      : row.target_issue === 'wrong_reference_schema' ? 'Target must be a valid feedback-resource record.' : 'Target does not match its declared kind.',
    subject: {path: summary.address},
  });
  return summary;
}
