/** @aiPurpose Select finite D1 inventories with the SQLite Feedback filter and ordering semantics. */
import {StorageError} from '../document-values.js';
import type {DatabaseFeedbackAnnotationScanInput, DatabaseFeedbackListInput} from '../database.js';
import {byteLength, checkedAddress} from './values.js';

// Bound row transfer before workerd materializes the D1 result. This leaves
// room below D1's result bound for escaped JSON and runtime copies.
export const D1_PAGE_BYTES = 4 * 1024 * 1024;
type Scalar = string | number;
type Selection = {where: string; values: Scalar[]};

const object = (value: unknown) => value !== null && typeof value === 'object' && !Array.isArray(value);
const nonempty = (value: unknown): value is string => typeof value === 'string' && value.length > 0;

export function inventory(namespace: string, input: DatabaseFeedbackListInput): Selection & {limit: number; offset: number} {
  if (!object(input)) throw new StorageError('invalid_input', 'Expected list options.');
  const {limit = 100, offset = 0} = input;
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 1000 || !Number.isSafeInteger(offset) || offset < 0 || offset > Number.MAX_SAFE_INTEGER - limit) {
    throw new StorageError('invalid_input', 'Expected limit 1..1000 and a nonnegative safe offset.');
  }
  const clauses = ['namespace = ?'], values: Scalar[] = [namespace];
  if (input.schema !== undefined) {
    if (typeof input.schema !== 'string') throw new StorageError('invalid_input', 'schema must be a string.');
    clauses.push('schema_name = ?'); values.push(input.schema);
  }
  let prefix = '', descendant = '';
  if (input.prefix !== undefined) {
    if (typeof input.prefix !== 'string') throw new StorageError('invalid_input', 'prefix must be a string.');
    if (input.prefix) {
      prefix = checkedAddress(input.prefix).replace(/\/+$/, '') || '/';
      descendant = prefix.endsWith('/') ? prefix : prefix + '/';
      // '0' immediately follows '/' in BINARY order. Retain a bytewise
      // exact/descendant predicate within the index range (no LIKE wildcards).
      clauses.push('address >= ? AND address < ? AND (address = ? OR substr(CAST(address AS BLOB), 1, ?) = CAST(? AS BLOB))');
      values.push(prefix, descendant.slice(0, -1) + '0', prefix, byteLength(descendant), descendant);
    }
  }
  if (input.pageAnchor !== undefined) {
    const anchor = input.pageAnchor;
    if (!object(anchor) || ![anchor.pageUrl, anchor.serverId, anchor.spaceId].every(nonempty)) {
      throw new StorageError('invalid_input', 'Expected exact page and service identity.');
    }
    clauses.push(`schema_name = 'feedback-annotation' AND json_extract(metadata_json, '$.feedbackService.serverId') = ?
      AND json_extract(metadata_json, '$.feedbackService.spaceId') = ? AND EXISTS (
        SELECT 1 FROM json_each(metadata_json, '$.feedbackService.pageAnchors') AS anchor
        WHERE CASE WHEN anchor.type = 'object' THEN json_extract(anchor.value, '$.pageUrl') END = ?)`);
    values.push(anchor.serverId, anchor.spaceId, anchor.pageUrl);
  }
  if (input.sourceBuild !== undefined) {
    const build = input.sourceBuild;
    if (!object(build) || input.pageAnchor !== undefined || ![build.projectId, build.buildId, build.serverId, build.spaceId].every(nonempty)) {
      throw new StorageError('invalid_input', 'Expected exact build and service identity without a page filter.');
    }
    clauses.push(`schema_name = 'feedback-annotation' AND json_extract(metadata_json, '$.feedbackService.serverId') = ?
      AND json_extract(metadata_json, '$.feedbackService.spaceId') = ?
      AND ((json_extract(metadata_json, '$.feedbackService.sourceBuild.projectId') = ?
        AND json_extract(metadata_json, '$.feedbackService.sourceBuild.buildId') = ?)
        OR (json_type(metadata_json, '$.feedbackService.sourceBuild') IS NULL
          AND json_type(metadata_json, '$.feedbackService.sourceCapture.positions') = 'array' AND EXISTS (
          SELECT 1 FROM json_each(metadata_json, '$.feedbackService.sourceCapture.positions') AS position
          WHERE CASE WHEN position.type = 'object' THEN json_extract(position.value, '$.evidence.kind') = 'generated'
            AND json_extract(position.value, '$.evidence.build.projectId') = ?
            AND json_extract(position.value, '$.evidence.build.buildId') = ? END
        )))`);
    values.push(build.serverId, build.spaceId, build.projectId, build.buildId, build.projectId, build.buildId);
  }
  if (input.direct) {
    clauses.push("address <> ? AND instr(substr(CAST(address AS BLOB), ?), x'2f') = 0");
    values.push(prefix, byteLength(descendant) + 1);
  }
  return {where: clauses.join(' AND '), values, limit, offset};
}

export function scanSelection(namespace: string, input: DatabaseFeedbackAnnotationScanInput):
  Selection & {statuses: string; limit: number; budget: number} {
  if (!object(input)) throw new StorageError('invalid_input', 'Expected a bounded Annotation scan.');
  const {after, prefix, statuses, limit, maxReadBytes} = input;
  if (typeof after !== 'string' || typeof prefix !== 'string' || !Array.isArray(statuses) || !statuses.length || statuses.length > 32
    || statuses.some(value => typeof value !== 'string' || !value.trim()) || !Number.isSafeInteger(limit) || limit < 1 || limit > 1001
    || !Number.isSafeInteger(maxReadBytes) || maxReadBytes < 1 || maxReadBytes > 64 * 1024 * 1024) {
    throw new StorageError('invalid_input', 'Invalid bounded Annotation scan.');
  }
  const encoded = JSON.stringify(statuses);
  if (byteLength(encoded) > 8192) throw new StorageError('invalid_input', 'Annotation scan statuses exceed 8192 UTF-8 JSON bytes.');
  if (after) checkedAddress(after);
  const clauses = ["namespace = ?", "schema_name = 'feedback-annotation'", 'address > ?'];
  const values: Scalar[] = [namespace, after];
  if (prefix) {
    checkedAddress(prefix);
    const child = prefix + '/', member = prefix + '#';
    clauses.push(`address >= ? AND address < ? AND (address = ? OR substr(CAST(address AS BLOB), 1, ?) = CAST(? AS BLOB)
      OR substr(CAST(address AS BLOB), 1, ?) = CAST(? AS BLOB))`);
    values.push(prefix, prefix + '0', prefix, byteLength(child), child, byteLength(member), member);
  }
  return {where: clauses.join(' AND '), values, statuses: encoded, limit, budget: Math.min(maxReadBytes, D1_PAGE_BYTES)};
}
