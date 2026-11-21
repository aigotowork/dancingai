/** @aiPurpose Enumerate a finite Annotation key range while bounding actual document acquisition independently from result count. */
import type {DatabaseSync, SQLOutputValue, SQLInputValue} from 'node:sqlite';
import type {CurrentDocument} from '../../model/model/index.js';
import type {SqliteFeedbackAnnotationScanInput, SqliteFeedbackAnnotationScan} from './contracts.js';
import {checkedAddress, StorageError} from './values.js';

/** @aiPurpose Supply bounded source rows to the application-owned current-work observer. @aiUsage Exclusive after uses SQLite BINARY order; metadata/body bytes are fetched only when a matching row fits the remaining acquisition budget. No schema, event log or snapshot is created. */
export function scanSqliteAnnotations(db: DatabaseSync, input: SqliteFeedbackAnnotationScanInput,
  decode: (row: Record<string, SQLOutputValue> | undefined, address?: string) => CurrentDocument): SqliteFeedbackAnnotationScan {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new StorageError('invalid_input', 'Expected a bounded Annotation scan.');
  const {after, prefix, statuses, limit, maxReadBytes} = input;
  if (typeof after !== 'string' || typeof prefix !== 'string' || !Array.isArray(statuses) || !statuses.length || statuses.length > 32
    || statuses.some(value => typeof value !== 'string' || !value.trim()) || !Number.isSafeInteger(limit) || limit < 1 || limit > 1001
    || !Number.isSafeInteger(maxReadBytes) || maxReadBytes < 1 || maxReadBytes > 64 * 1024 * 1024) throw new StorageError('invalid_input', 'Invalid bounded Annotation scan.');
  const selected = JSON.stringify(statuses);
  if (Buffer.byteLength(selected) > 8192) throw new StorageError('invalid_input', 'Annotation scan statuses exceed 8192 UTF-8 JSON bytes.');
  if (after) checkedAddress(after);
  if (prefix) checkedAddress(prefix);
  const descendant = prefix + '/', member = prefix + '#';
  const values: SQLInputValue[] = [selected, after, prefix, prefix,
    Buffer.byteLength(descendant), descendant, Buffer.byteLength(member), member, limit];
  const rows = db.prepare(`SELECT address,
    EXISTS (SELECT 1 FROM json_each(?) x WHERE x.type = 'text' AND json_type(metadata_json, '$.status') = 'text'
      AND x.value = json_extract(metadata_json, '$.status') COLLATE BINARY) AS matches,
    length(CAST(metadata_json AS BLOB)) + length(CAST(content_json AS BLOB)) AS bytes
    FROM feedback_documents WHERE schema_name = 'feedback-annotation' AND address COLLATE BINARY > ?
      AND (? = '' OR address = ? OR substr(CAST(address AS BLOB), 1, ?) = CAST(? AS BLOB)
        OR substr(CAST(address AS BLOB), 1, ?) = CAST(? AS BLOB))
    ORDER BY address COLLATE BINARY LIMIT ?`).all(...values);
  const result: SqliteFeedbackAnnotationScan = {rows: [], exhausted: rows.length < limit, readBytes: 0};
  // Another process can edit between the inventory and this statement. Enforce
  // acquisition bytes in the same statement that returns the actual document.
  const load = db.prepare(`SELECT address, metadata_json, content_json,
    length(CAST(metadata_json AS BLOB)) + length(CAST(content_json AS BLOB)) AS bytes
    FROM feedback_documents WHERE address = ? AND schema_name = 'feedback-annotation'
      AND length(CAST(metadata_json AS BLOB)) + length(CAST(content_json AS BLOB)) <= ?`);
  for (const row of rows) {
    const address = String(row.address), matches = row.matches === 1;
    const item: SqliteFeedbackAnnotationScan['rows'][number] = {address, matches};
    if (matches) {
      const size = Number(row.bytes);
      if (Number.isSafeInteger(size) && size >= 0 && size <= maxReadBytes - result.readBytes) {
        const acquired = load.get(address, maxReadBytes - result.readBytes);
        if (!acquired) throw new StorageError('io_error', 'Annotation changed during bounded source acquisition; read the current page again.', 'source_changed');
        item.document = decode(acquired, address); result.readBytes += Number(acquired.bytes);
        const status = item.document.metadata.status;
        item.matches = typeof status === 'string' && statuses.includes(status);
      } else item.omitted = 'read_budget';
    }
    result.rows.push(item);
  }
  return result;
}
