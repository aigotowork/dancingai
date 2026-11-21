/** @aiPurpose Read a closed SQLite v1 copy with immutable read-only URI mode and no WAL/schema maintenance. */
import {DatabaseSync} from 'node:sqlite';
import {lstat} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {absent} from './files.js';
import type {HistoryFiles} from './files.js';
import {fail, json, kinds, record} from './format.js';
import type {HistoryKind} from './contracts.js';
import type {Fact, Limits, Snapshot} from './format.js';
export async function sqliteSnapshot(files: HistoryFiles, projectId: string, limit: Limits): Promise<Snapshot> {
  for (const name of ['metadata.sqlite-wal', 'metadata.sqlite-journal']) {
    try { const info = await lstat(await files.path([name])); if (!info.isFile() || info.isSymbolicLink() || info.size) fail('unsupported', 'SQLite history requires a closed checkpointed copy with no pending WAL or rollback journal.'); } catch (error) { if (!absent(error)) throw error; }
  }
  const path = await files.path(['metadata.sqlite']), info = await lstat(path);
  if (!info.isFile() || info.isSymbolicLink()) fail('integrity', 'Historical SQLite must be a regular file.');
  const bytes = await files.read(['metadata.sqlite'], limit.metadataBytes);
  const snapshotId = `sqlite:1:sha256:${createHash('sha256').update(bytes).digest('hex')}`;
  const sql = new DatabaseSync(`${pathToFileURL(path).href}?immutable=1`, {readOnly: true, allowExtension: false, enableDoubleQuotedStringLiterals: false});
  try {
    if (sql.prepare('PRAGMA application_id').get()?.application_id !== 0x49434f4d || sql.prepare('PRAGMA user_version').get()?.user_version !== 1 || sql.prepare('SELECT state FROM storage_meta WHERE id=1').get()?.state !== 'ready') fail('unsupported', 'Only ready original SQLite schema 1 is supported.');
    const project = sql.prepare('SELECT data FROM projects WHERE project_id=?').get(projectId);
    if (!project) fail('missing', 'The exact historical project is absent.');
    let count = 0, consumed = bytes.length;
    function rows(query: string): Record<string, unknown>[] {
      const output: Record<string, unknown>[] = [];
      for (const row of sql.prepare(query).iterate(projectId)) {
        count++; consumed += Buffer.byteLength(JSON.stringify(row));
        if (count > limit.records || consumed > limit.metadataBytes) fail('limit', 'Historical rows exceed the selected budget.');
        output.push(row);
      }
      return output;
    }
    const records = rows('SELECT kind,id,version,data FROM records WHERE project_id=?').map(row => record({projectId, kind: row.kind, id: row.id, version: row.version, value: json(String(row.data))}, projectId));
    const heads = rows('SELECT kind,id,version FROM heads WHERE project_id=?').map(row => {if (!kinds.includes(row.kind as HistoryKind) || typeof row.id !== 'string' || !Number.isSafeInteger(row.version) || Number(row.version) < 1) fail('integrity', 'Invalid original provider head.'); return {kind: row.kind as HistoryKind, id: row.id, version: Number(row.version)};});
    function facts(query: string, key: (row: Record<string, unknown>) => string, column = 'data'): Fact[] { return rows(query).map(row => ({key: key(row), value: json(String(row[column]))})); }
    const tuple = (row: Record<string, unknown>) => JSON.stringify([projectId, row.evidence_id, row.revision_id]);
    const manifests = facts('SELECT evidence_id,revision_id,data FROM manifests WHERE project_id=?', tuple);
    const bindings = facts('SELECT evidence_id,revision_id,data FROM bindings WHERE project_id=?', tuple);
    const stages = facts('SELECT stage_id,data FROM stages WHERE project_id=?', row => String(row.stage_id));
    const receipts = rows('SELECT actor_id,operation,mutation_id,signature,value_json,retain_until FROM receipts WHERE project_id=?').map(row => ({key: JSON.stringify([projectId, row.actor_id, row.operation, row.mutation_id]), value: {signature: String(row.signature), value: json(String(row.value_json)), retainUntil: String(row.retain_until)}}));
    const after = await files.read(['metadata.sqlite'], limit.metadataBytes);
    if (createHash('sha256').update(after).digest('hex') !== snapshotId.slice('sqlite:1:sha256:'.length)) fail('integrity', 'SQLite copy changed during history reading.');
    return {snapshotId, project: json(String(project.data)), records, heads, manifests, bindings, stages, receipts};
  } finally { sql.close(); }
}
