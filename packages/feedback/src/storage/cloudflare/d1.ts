/** @aiPurpose Implement asynchronous D1 document operations for one Feedback authority. */
import {currentDocumentFingerprint} from '../../model/model/version.js';
import type {CurrentDocument, CurrentPatch} from '../../model/model/index.js';
import type {DatabaseFeedbackAnnotationScan} from '../database.js';
import {encodeContent, encodeMetadata, patchedValues, StorageError} from '../document-values.js';
import type {CloudflareFeedbackScope, D1FeedbackBinding, D1FeedbackStore} from './contracts.js';
import {D1_PAGE_BYTES, inventory, scanSelection} from './queries.js';
import {byteLength, checkedAddress, hash, MAX_D1_DOCUMENT_BYTES, namespaceOf, reading, writing} from './values.js';

type DocumentRow = {address: string; metadata_json: string; content_json: string};
type VersionedRow = DocumentRow & {revision: string};
const maxAttempts = 8;
const readFailure = 'Could not read Feedback documents from D1.';
const writeFailure = 'Could not confirm the D1 Feedback write.';

function validateSize(metadata: string, content: string): void {
  if (byteLength(metadata) + byteLength(content) > MAX_D1_DOCUMENT_BYTES) {
    throw new StorageError('invalid_input', 'Feedback document exceeds the D1 document byte budget.', 'resource_too_large');
  }
}

function decode(row: DocumentRow): CurrentDocument {
  try {
    if (typeof row.address !== 'string' || typeof row.metadata_json !== 'string' || typeof row.content_json !== 'string') throw new Error();
    const metadata: CurrentDocument['metadata'] = JSON.parse(row.metadata_json);
    const content: string = JSON.parse(row.content_json);
    encodeMetadata(metadata); encodeContent(content);
    return {address: row.address, metadata, content};
  } catch {
    throw new StorageError('invalid_document', 'Stored D1 document is not an ordinary JSON document.');
  }
}

/** @aiPurpose Supply the existing async Feedback document and bounded query ports over D1. @aiUsage CAS protects a single document, not a complete Feedback use case. Single-document fingerprints do not imply snapshot or observation generations. */
export function createD1FeedbackStore(db: D1FeedbackBinding, scope: CloudflareFeedbackScope): D1FeedbackStore {
  const namespace = namespaceOf(scope);
  const all = async <T>(sql: string, ...values: (string | number)[]): Promise<T[]> => {
    const result = await db.prepare(sql).bind(...values).all<T>();
    if (result.success !== true || !Array.isArray(result.results)) throw new Error('Invalid D1 read result.');
    return result.results;
  };
  const get = async (address: string) => {
    const [row] = await all<VersionedRow>(`SELECT address, metadata_json, content_json, revision FROM feedback_documents
      WHERE namespace = ? AND address = ?`, namespace, checkedAddress(address));
    if (!row) throw new StorageError('not_found', `No document exists at ${address}.`);
    return row;
  };
  const mutate = async (uncertain: (pending: boolean) => void, sql: string, ...values: (string | number)[]) => {
    const statement = db.prepare(sql).bind(...values);
    uncertain(true);
    const {success, meta} = await statement.run();
    if (success !== true || (meta?.changes !== 0 && meta?.changes !== 1)) throw new Error('Invalid D1 write result.');
    uncertain(false);
    return meta.changes;
  };
  const update = (address: string, patch: CurrentPatch, expected?: string) => writing(address, async uncertain => {
      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        const row = await get(address);
        const original = decode(row);
        if (expected !== undefined && await currentDocumentFingerprint(original) !== expected)
          throw new StorageError('basis_conflict', 'The original record changed before the status write.');
        const {metadata, content} = patchedValues(original.metadata, original.content, patch);
        validateSize(metadata, content);
        // Each insert and update assigns a new token. A delete and recreate
        // cannot make a stale read look current, even with identical content.
        const changed = await mutate(uncertain, `UPDATE feedback_documents SET metadata_json = ?, content_json = ?,
          revision = lower(hex(randomblob(16))) WHERE namespace = ? AND address = ? AND revision = ?`,
        metadata, content, namespace, address, row.revision);
        if (changed) return;
        if (expected !== undefined) throw new StorageError('basis_conflict', 'The original record changed before the status write.');
        // Retry only a confirmed zero-row write, against a fresh document.
      }
      throw new StorageError('io_error', 'Feedback document changed during each conditional update.', 'write_conflict');
    }, writeFailure);
  return {
    read: address => reading(async () => decode(await get(address)), readFailure, address),
    observe: address => reading(async () => {
      const document = decode(await get(address));
      return {document, fingerprint: await hash(JSON.stringify(document))};
    }, readFailure, address),
    create: document => writing(document?.address, async uncertain => {
      const metadata = encodeMetadata(document.metadata), content = encodeContent(document.content);
      validateSize(metadata, content);
      const changed = await mutate(uncertain, `INSERT INTO feedback_documents(namespace, address, metadata_json, content_json)
        VALUES (?, ?, ?, ?) ON CONFLICT(namespace, address) DO NOTHING`, namespace, document.address, metadata, content);
      if (!changed) throw new StorageError('already_exists', `A document already exists at ${document.address}.`);
    }, writeFailure),
    update: (address, patch) => update(address, patch),
    updateIf: update,
    remove: address => writing(address, async uncertain => {
      const changed = await mutate(uncertain, 'DELETE FROM feedback_documents WHERE namespace = ? AND address = ?', namespace, address);
      if (!changed) throw new StorageError('not_found', `No document exists at ${address}.`);
    }, writeFailure),
    list: (input = {}) => reading(async () => {
      const {where, values, limit, offset} = inventory(namespace, input);
      const rows = await all<DocumentRow & {candidates: number}>(`WITH candidates AS MATERIALIZED (
        SELECT address, document_bytes + length(CAST(address AS BLOB)) AS bytes
        FROM feedback_documents WHERE ${where}
        ORDER BY address LIMIT ? OFFSET ?
      ), page AS (
        SELECT address, count(*) OVER () AS candidates,
          row_number() OVER (ORDER BY address) AS position, sum(bytes) OVER (ORDER BY address) AS bytes
        FROM candidates
      ) SELECT d.address, d.metadata_json, d.content_json, page.candidates
        FROM page JOIN feedback_documents d ON d.namespace = ? AND d.address = page.address
        WHERE page.position <= ? AND page.bytes <= ? ORDER BY page.address`,
      ...values, limit + 1, offset, namespace, limit, D1_PAGE_BYTES);
      const complete = !rows.length || rows[0]!.candidates === rows.length;
      return {documents: rows.map(decode), complete, ...(complete ? {} : {nextOffset: offset + rows.length})};
    }, readFailure),
    scanAnnotations: input => reading(async () => {
      const {where, values, statuses, limit, budget} = scanSelection(namespace, input);
      // Read the candidate keys and acquire fitting matching documents in
      // one statement. A large match is reported as omitted without using
      // its budget, so a smaller later match can still be returned.
      const rows = await all<DocumentRow & {matches: number; take: number; used_bytes: number; candidates: number}>(`WITH RECURSIVE
        candidates AS MATERIALIZED (
          SELECT address, document_bytes, length(CAST(address AS BLOB)) AS key_bytes,
            EXISTS (SELECT 1 FROM json_each(?) x WHERE x.type = 'text' AND json_type(metadata_json, '$.status') = 'text'
              AND x.value = json_extract(metadata_json, '$.status') COLLATE BINARY) AS matches
          FROM feedback_documents WHERE ${where} ORDER BY address LIMIT ?
        ), ranked AS MATERIALIZED (
          SELECT *, row_number() OVER (ORDER BY address) AS position, count(*) OVER () AS candidates,
            sum(key_bytes) OVER (ORDER BY address) AS key_total FROM candidates
        ), acquired(position, take, used_bytes) AS (
          SELECT 0, 0, 0
          UNION ALL
          SELECT p.position, p.matches AND p.document_bytes <= ? - a.used_bytes,
            a.used_bytes + CASE WHEN p.matches AND p.document_bytes <= ? - a.used_bytes THEN p.document_bytes ELSE 0 END
          FROM acquired a JOIN ranked p ON p.position = a.position + 1 WHERE p.key_total <= ?
        )
        SELECT p.address, p.matches, p.candidates, a.take, a.used_bytes, d.metadata_json, d.content_json
        FROM acquired a JOIN ranked p USING(position)
        LEFT JOIN feedback_documents d ON a.take AND d.namespace = ? AND d.address = p.address
        ORDER BY p.position`,
      statuses, ...values, limit, budget, budget, D1_PAGE_BYTES, namespace);
      const last = rows.at(-1);
      return {
        rows: rows.map((row): DatabaseFeedbackAnnotationScan['rows'][number] => ({
          address: row.address, matches: row.matches === 1,
          ...(row.take ? {document: decode(row)} : row.matches ? {omitted: 'read_budget' as const} : {}),
        })),
        exhausted: !last || (last.candidates === rows.length && rows.length < limit),
        readBytes: last?.used_bytes ?? 0,
      };
    }, readFailure),
  };
}
