import {currentDocumentVersion} from '../../model/model/version.js';
/** @aiPurpose Implement ordinary atomic SQLite document and blob operations with finite inventory and owned lifetime. */
import {createHash} from 'node:crypto';
import type {SQLInputValue, SQLOutputValue} from 'node:sqlite';
import type {CurrentDocument, CurrentPatch, CurrentResult, CurrentWriteResult} from '../../model/model/index.js';
import type {SqliteFeedbackListInput, SqliteFeedbackOptions, SqliteFeedbackStore} from './contracts.js';
import {openDatabase} from './database.js';
import {scanSqliteAnnotations} from './scan.js';
import {checkByteLimit, checkedAddress, encodeContent, encodeMetadata, failure, patchedValues, StorageError} from './values.js';

function documentRow(row: Record<string, SQLOutputValue> | undefined, address?: string): CurrentDocument {
  if (!row) throw new StorageError('not_found', `No document exists at ${address}.`);
  if (typeof row.address !== 'string' || typeof row.metadata_json !== 'string' || typeof row.content_json !== 'string') throw new StorageError('invalid_document', 'Stored document has invalid column values.');
  try {
    const metadata: unknown = JSON.parse(row.metadata_json), content: unknown = JSON.parse(row.content_json);
    encodeMetadata(metadata); encodeContent(content);
    return {address: row.address, metadata: metadata as CurrentDocument['metadata'], content: content as string};
  } catch {throw new StorageError('invalid_document', 'Stored document is not an ordinary JSON document.');}
}

function inventory(input: SqliteFeedbackListInput): {where: string; values: SQLInputValue[]; limit: number; offset: number} {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new StorageError('invalid_input', 'Expected list options.');
  const limit = input.limit ?? 100, offset = input.offset ?? 0;
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 1000 || !Number.isSafeInteger(offset) || offset < 0 || offset > Number.MAX_SAFE_INTEGER - limit) throw new StorageError('invalid_input', 'Expected limit 1..1000 and a nonnegative safe offset.');
  const clauses: string[] = [], values: SQLInputValue[] = [];
  if (input.schema !== undefined) {
    if (typeof input.schema !== 'string') throw new StorageError('invalid_input', 'schema must be a string.');
    clauses.push('schema_name = ?'); values.push(input.schema);
  }
  if (input.prefix !== undefined) {
    if (typeof input.prefix !== 'string') throw new StorageError('invalid_input', 'prefix must be a string.');
    if (input.prefix) {
      checkedAddress(input.prefix);
      const prefix = input.prefix.replace(/\/+$/, '') || '/';
      const descendant = prefix.endsWith('/') ? prefix : `${prefix}/`;
      // In BINARY order, '0' follows '/'. Seek the enclosing range using the existing address index,
      // then retain the literal exact-or-descendant test for unrelated keys inside that range.
      clauses.push('address >= ? AND address < ? AND (address = ? OR substr(CAST(address AS BLOB), 1, ?) = CAST(? AS BLOB))');
      values.push(prefix, `${descendant.slice(0, -1)}0`, prefix, Buffer.byteLength(descendant), descendant);
    }
  }
  if (input.pageAnchor) {
    const {pageUrl, serverId, spaceId} = input.pageAnchor;
    if (![pageUrl, serverId, spaceId].every(value => typeof value === 'string' && value.length)) throw new StorageError('invalid_input', 'Expected exact page and service identity.');
    clauses.push(`schema_name = 'feedback-annotation' AND json_extract(metadata_json, '$.feedbackService.serverId') = ?
      AND json_extract(metadata_json, '$.feedbackService.spaceId') = ? AND EXISTS (
        SELECT 1 FROM json_each(metadata_json, '$.feedbackService.pageAnchors') AS anchor
        WHERE CASE WHEN anchor.type = 'object' THEN json_extract(anchor.value, '$.pageUrl') END = ?)`);
    values.push(serverId, spaceId, pageUrl);
  }
  if (input.sourceBuild) {
    const {projectId, buildId, serverId, spaceId} = input.sourceBuild;
    if (input.pageAnchor || ![projectId, buildId, serverId, spaceId].every(value => typeof value === 'string' && value.length)) throw new StorageError('invalid_input', 'Expected exact build and service identity.');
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
    values.push(serverId, spaceId, projectId, buildId, projectId, buildId);
  }
  if (input.direct) {
    const prefix = input.prefix ?? '';
    clauses.push("address <> ? AND instr(substr(address, ?), '/') = 0");
    values.push(prefix, prefix ? [...prefix].length + 2 : 1);
  }
  return {where: clauses.length ? `WHERE ${clauses.join(' AND ')}` : '', values, limit, offset};
}

/** @aiPurpose Open one real Node24 SQLite Feedback store. @aiUsage Await this factory and close the owned handle; open failures reject, normal operations return Core results, and no complete asynchronous Service transaction is implied. */
export async function openSqliteFeedbackStore(options: SqliteFeedbackOptions): Promise<SqliteFeedbackStore> {
  const db = openDatabase(options);
  let accepting = true;
  let closing: Promise<void> | undefined;
  const admitted = () => {if (!accepting) throw new StorageError('io_error', 'SQLite Feedback store is closed.', 'closed');};
  const get = (address: string) => documentRow(db.prepare('SELECT address, metadata_json, content_json FROM feedback_documents WHERE address = ?').get(checkedAddress(address)), address);

  // DatabaseSync finishes each admitted operation before its Promise is returned. There is no suspended I/O
  // between admission and completion; close therefore drains by running after those synchronous operations.
  const read = async <T>(action: () => T, address?: string): Promise<CurrentResult<T>> => {
    try {admitted(); return {ok: true, value: action()};} catch (error) {return {ok: false, error: failure(error, address)};}
  };
  const write = async (address: string, action: () => void): Promise<CurrentWriteResult<{address: string}>> => {
    let begun = false, committing = false;
    try {
      admitted(); checkedAddress(address);
      db.exec('BEGIN IMMEDIATE'); begun = true;
      action(); committing = true;
      db.exec('COMMIT');
      return {ok: true, value: {address}};
    } catch (error) {
      let effect: 'none' | 'unknown' = begun && committing ? 'unknown' : 'none';
      if (begun && db.isTransaction) {
        try {db.exec('ROLLBACK'); effect = 'none';} catch {effect = 'unknown'; accepting = false;}
      }
      return {ok: false, error: failure(error, address), effect};
    }
  };

  const update = (address: string, patch: CurrentPatch, expected?: string) => write(address, () => {
    const original = get(address);
    if (expected !== undefined && 'sha256:' + createHash('sha256').update(currentDocumentVersion(original)).digest('hex') !== expected)
      throw new StorageError('basis_conflict', 'The original record changed before the status write.');
    const values = patchedValues(original.metadata, original.content, patch);
    db.prepare('UPDATE feedback_documents SET metadata_json = ?, content_json = ? WHERE address = ?').run(values.metadata, values.content, address);
  });
  return {
    scanAnnotations: input => read(() => scanSqliteAnnotations(db, input, documentRow)),
    read: address => read(() => get(address), address),
    observe: address => read(() => {
      const document = get(address);
      return {document, fingerprint: createHash('sha256').update(JSON.stringify(document)).digest('hex')};
    }, address),
    create: document => write(document?.address, () => {
      const metadata = encodeMetadata(document.metadata), content = encodeContent(document.content);
      db.prepare('INSERT INTO feedback_documents(address, metadata_json, content_json) VALUES (?, ?, ?)').run(document.address, metadata, content);
    }),
    update: (address, patch) => update(address, patch),
    updateIf: update,
    remove: address => write(address, () => {
      const result = db.prepare('DELETE FROM feedback_documents WHERE address = ?').run(address);
      if (result.changes === 0) throw new StorageError('not_found', `No document exists at ${address}.`);
    }),
    list: (input = {}) => read(() => {
      const {where, values, limit, offset} = inventory(input);
      const rows = db.prepare(`SELECT address, metadata_json, content_json FROM feedback_documents ${where} ORDER BY address COLLATE BINARY LIMIT ? OFFSET ?`).all(...values, limit + 1, offset);
      const complete = rows.length <= limit;
      return {documents: rows.slice(0, limit).map(row => documentRow(row)), complete, ...(complete ? {} : {nextOffset: offset + limit})};
    }),
    readBytes: (address, maxBytes) => read(() => {
      checkedAddress(address); checkByteLimit(maxBytes);
      // SQLite evaluates the actual BLOB length and only materializes it when it fits this call's budget.
      const row = db.prepare('SELECT length(bytes) AS size, CASE WHEN length(bytes) <= ? THEN bytes END AS bytes FROM feedback_bytes WHERE address = ?').get(maxBytes, address);
      if (!row) throw new StorageError('not_found', `No bytes exist at ${address}.`);
      if (typeof row.size !== 'number' || row.size > maxBytes) throw new StorageError('invalid_input', 'Attachment exceeds maxBytes.', 'resource_too_large');
      if (!(row.bytes instanceof Uint8Array) || row.bytes.byteLength !== row.size) throw new StorageError('io_error', 'Stored attachment is not an intact BLOB.');
      return new Uint8Array(row.bytes);
    }, address),
    createBytes: (address, bytes, maxBytes) => write(address, () => {
      checkByteLimit(maxBytes);
      if (!(bytes instanceof Uint8Array)) throw new StorageError('invalid_input', 'Expected Uint8Array attachment bytes.');
      if (bytes.byteLength > maxBytes) throw new StorageError('invalid_input', 'Attachment exceeds maxBytes.', 'resource_too_large');
      db.prepare('INSERT INTO feedback_bytes(address, bytes) VALUES (?, ?)').run(address, new Uint8Array(bytes));
    }),
    close() {
      if (closing) return closing;
      accepting = false;
      try {db.close(); closing = Promise.resolve();} catch (error) {closing = Promise.reject(error);}
      return closing;
    },
  };
}
