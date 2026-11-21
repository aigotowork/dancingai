/** @aiPurpose Open only the independently identified Feedback SQLite format and initialize new databases atomically. */
import {statSync} from 'node:fs';
import {isAbsolute} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import type {SqliteFeedbackOptions} from './contracts.js';
import {StorageError} from './values.js';

const applicationId = 0x46444231;
const version = 1;
const schema = new Map([
  ['feedback_documents', `CREATE TABLE feedback_documents (
    address TEXT PRIMARY KEY NOT NULL COLLATE BINARY,
    metadata_json TEXT NOT NULL CHECK(json_valid(metadata_json) AND json_type(metadata_json) = 'object'),
    content_json TEXT NOT NULL CHECK(json_valid(content_json) AND json_type(content_json) = 'text'),
    schema_name TEXT GENERATED ALWAYS AS (CASE WHEN json_type(metadata_json, '$.schema') = 'text' THEN json_extract(metadata_json, '$.schema') END) STORED
  ) STRICT`],
  ['feedback_documents_schema', 'CREATE INDEX feedback_documents_schema ON feedback_documents(schema_name, address)'],
  ['feedback_bytes', `CREATE TABLE feedback_bytes (
    address TEXT PRIMARY KEY NOT NULL COLLATE BINARY,
    bytes BLOB NOT NULL
  ) STRICT`],
]);

function inspect(db: DatabaseSync): 'empty' | 'recognized' {
  const id = db.prepare('PRAGMA application_id').get()!.application_id;
  const actualVersion = db.prepare('PRAGMA user_version').get()!.user_version;
  const objects = db.prepare("SELECT name, sql FROM sqlite_schema WHERE name NOT GLOB 'sqlite_*' ORDER BY name").all();
  if (id === 0 && actualVersion === 0 && objects.length === 0) return 'empty';
  if (id !== applicationId || actualVersion !== version || objects.length !== schema.size || objects.some(row => typeof row.name !== 'string' || row.sql !== schema.get(row.name))) {
    throw new StorageError('invalid_input', 'Unrecognized Feedback SQLite database format; no migration or overwrite was attempted.', 'unsupported_database');
  }
  return 'recognized';
}

/** @aiPurpose Acquire the connection and its independent versioned schema. @aiUsage Unknown nonempty files are rejected before any schema or journal configuration changes. */
export function openDatabase(options: SqliteFeedbackOptions): DatabaseSync {
  if (!options || typeof options.database !== 'string' || !isAbsolute(options.database) || options.database.includes('\0')) throw new StorageError('invalid_input', 'database must be an absolute local file path.');
  const timeout = options.busyTimeoutMs ?? 5000;
  if (!Number.isInteger(timeout) || timeout < 0 || timeout > 2147483647) throw new StorageError('invalid_input', 'busyTimeoutMs must be an integer from 0 to 2147483647.');
  let wasEmpty = true;
  try {wasEmpty = statSync(options.database).size === 0;} catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error;
  }
  const db = new DatabaseSync(options.database, {timeout, enableDoubleQuotedStringLiterals: false, allowExtension: false});
  try {
    const format = inspect(db);
    if (format === 'empty') {
      if (!wasEmpty) throw new StorageError('invalid_input', 'An existing nonempty unmarked database cannot be initialized as Feedback.', 'unsupported_database');
      db.exec('BEGIN IMMEDIATE');
      // Another connection may have initialized this newly created file while we waited for the lock.
      if (inspect(db) === 'empty') {
        for (const sql of schema.values()) db.exec(sql);
        db.exec(`PRAGMA application_id = ${applicationId}; PRAGMA user_version = ${version}`);
      }
      db.exec('COMMIT');
    }
    return db;
  } catch (error) {
    try {if (db.isTransaction) db.exec('ROLLBACK');} finally {db.close();}
    throw error;
  }
}
