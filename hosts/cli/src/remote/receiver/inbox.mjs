import {DatabaseSync} from 'node:sqlite';
import {mkdirSync, realpathSync, existsSync, lstatSync, chmodSync} from 'node:fs';
import {isAbsolute, join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {canonical, bytes, ReceiverCapacityError} from './values.mjs';

const APPLICATION_ID = 1230130754;
const TERMINAL = new Set(['reported', 'conflict', 'failed', 'refused', 'superseded']);

/** Two databases: one OS-released lifetime ownership lock; one transactional progress store. */
export function openInbox({stateDirectory, binding, limits}) {
  if (!isAbsolute(stateDirectory)) throw new TypeError('stateDirectory must be an explicit absolute path');
  mkdirSync(stateDirectory, {recursive: true, mode: 0o700});
  if (lstatSync(stateDirectory).isSymbolicLink()) throw new Error('Receiver stateDirectory must not be a symlink');
  const directory = realpathSync(stateDirectory);
  function openOwned(name) {
    const path = join(directory, name), present = existsSync(path);
    if (present && (!lstatSync(path).isFile() || lstatSync(path).isSymbolicLink())) throw new Error('Invalid receiver state file');
    const db = new DatabaseSync(path);
    try {
      if (present && db.prepare('PRAGMA application_id').get().application_id !== APPLICATION_ID) throw new Error('Unrecognized receiver database; choose a fresh stateDirectory');
      db.exec('PRAGMA busy_timeout=0');
      if (!present) db.exec('PRAGMA application_id=' + APPLICATION_ID);
      chmodSync(path, 0o600);
      return db;
    } catch (error) {db.close(); throw error;}
  }
  let lock, db;
  try {
    lock = openOwned('receiver-lock.sqlite');
    // A persistent exclusive rollback-journal transaction is the dispatch exclusion.
    // SQLite releases it when the process exits, including SIGKILL; no stale-PID takeover.
    lock.exec('PRAGMA journal_mode=DELETE; BEGIN EXCLUSIVE');
    db = openOwned('inbox.sqlite');
    db.exec(`PRAGMA journal_mode=DELETE; PRAGMA synchronous=FULL;
      CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS heads (address TEXT PRIMARY KEY, version INTEGER NOT NULL, selected INTEGER NOT NULL, input TEXT, epoch INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS work (id TEXT PRIMARY KEY, address TEXT NOT NULL, version INTEGER NOT NULL, active INTEGER NOT NULL, phase TEXT NOT NULL, value TEXT NOT NULL, UNIQUE(address,version));
      CREATE UNIQUE INDEX IF NOT EXISTS one_active_record ON work(address) WHERE active=1;`);
    const saved = db.prepare("SELECT value FROM meta WHERE key='binding'").get();
    if (saved && saved.value !== canonical(binding)) throw new Error('Receiver binding changed; inspect existing work and choose an explicitly separate stateDirectory');
    if (!saved) db.prepare("INSERT INTO meta VALUES ('binding',?)").run(canonical(binding));
  } catch (error) {db?.close(); lock?.close(); throw error;}
  let closed = false;
  const meta = key => {const row = db.prepare('SELECT value FROM meta WHERE key=?').get(key); return row ? JSON.parse(row.value) : null;};
  const setMeta = (key, value) => db.prepare('INSERT INTO meta VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key, canonical(value));
  const read = id => {const row = db.prepare('SELECT value FROM work WHERE id=?').get(id); return row ? JSON.parse(row.value) : null;};
  function put(work) {
    const text = canonical(work);
    db.prepare('INSERT INTO work VALUES (?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET active=excluded.active, phase=excluded.phase, value=excluded.value')
      .run(work.id, work.address, work.version, work.active ? 1 : 0, work.phase, text);
  }
  function usage() {
    const row = db.prepare('SELECT count(*) AS count, coalesce(sum(length(CAST(value AS BLOB))),0) AS size FROM work').get();
    const headBytes = db.prepare('SELECT coalesce(sum(length(CAST(input AS BLOB))),0) AS size FROM heads').get().size;
    const metaBytes = db.prepare('SELECT coalesce(sum(length(CAST(value AS BLOB))),0) AS size FROM meta').get().size;
    return {count: row.count, size: row.size + headBytes + metaBytes};
  }
  function budget() {
    const current = usage();
    if (current.count > limits.maxItems || current.size > limits.maxBytes) throw new ReceiverCapacityError();
  }
  function transaction(action) {
    if (closed) throw new Error('Receiver is closed');
    db.exec('BEGIN IMMEDIATE');
    try {const result = action(); budget(); db.exec('COMMIT'); return result;}
    catch (error) {db.exec('ROLLBACK'); throw error;}
  }
  function acceptPage({items, position, roundComplete = false, coverageComplete = false}) {
    if (!Array.isArray(items) || items.length > 500) throw new TypeError('One bounded receiver page is required');
    return transaction(() => {
      const epoch = meta('epoch') ?? 1, accepted = [];
      for (const item of items) {
        if (typeof item.address !== 'string' || !item.address || item.address.length > 4096 || typeof item.selected !== 'boolean') throw new TypeError('Invalid receiver item');
        const head = db.prepare('SELECT * FROM heads WHERE address=?').get(item.address);
        if (!item.selected) {
          if (head) db.prepare('UPDATE heads SET selected=0,epoch=? WHERE address=?').run(epoch, item.address);
          continue;
        }
        const over = item.input !== null && bytes(item.input) > limits.maxInputBytes;
        const complete = item.input !== null && !over && !item.blocked;
        const input = complete ? canonical(item.input) : null;
        // A failed read never advances/replaces the last complete semantic input.
        if (head?.selected && input !== null && input === head.input) {
          db.prepare('UPDATE heads SET epoch=? WHERE address=?').run(epoch, item.address); continue;
        }
        const last = head ? db.prepare('SELECT value FROM work WHERE address=? AND version=?').get(item.address, head.version) : null;
        if (!complete && last && JSON.parse(last.value).phase === 'blocked') {
          db.prepare('UPDATE heads SET epoch=? WHERE address=?').run(epoch, item.address); continue;
        }
        const version = (head?.version ?? 0) + 1;
        const work = {id: randomUUID(), address: item.address, version, phase: complete ? 'queued' : 'blocked', active: false,
          input: complete ? item.input : null, reason: complete ? null : over ? 'input-budget' : item.blocked ?? 'input-unavailable',
          dispatch: null, report: null, result: null};
        put(work);
        db.prepare('INSERT INTO heads VALUES (?,?,?,?,?) ON CONFLICT(address) DO UPDATE SET version=excluded.version,selected=1,input=excluded.input,epoch=excluded.epoch')
          .run(item.address, version, 1, input, epoch);
        accepted.push(work.id);
      }
      // Current rounds are not snapshots. Even complete traversal cannot prove
      // an absent record left the selection; only a direct read may do that.
      setMeta('position', position);
      if (roundComplete) setMeta('epoch', epoch + 1);
      return accepted;
    });
  }
  function update(id, change) {
    return transaction(() => {
      const original = read(id);
      if (!original) throw new Error('Unknown local work');
      const next = change(structuredClone(original));
      if (next.id !== original.id || next.address !== original.address || next.version !== original.version || canonical(next.input) !== canonical(original.input)) throw new Error('Work identity/input is immutable');
      next.active = TERMINAL.has(next.phase) ? false : next.active;
      put(next); return structuredClone(next);
    });
  }
  function list() {return db.prepare('SELECT value FROM work ORDER BY rowid').all().map(row => JSON.parse(row.value));}
  return {
    acceptPage, update, read,
    resetPosition: () => transaction(() => {setMeta('position', null); setMeta('epoch', (meta('epoch') ?? 1) + 1);}),
    position: () => meta('position'),
    head: address => db.prepare('SELECT version,selected FROM heads WHERE address=?').get(address) ?? null,
    inspect: () => ({binding: structuredClone(binding), position: meta('position'), work: list()}),
    list,
    atCapacity: () => {const current = usage(); return current.count >= limits.maxItems || current.size >= limits.maxBytes;},
    /** Explicit pruning retains heads as input tombstones. Active/unknown effects are never removed. */
    prune: ids => transaction(() => {for (const id of ids) {const work = read(id); if (!work || !TERMINAL.has(work.phase)) throw new Error('Only settled work may be pruned'); db.prepare('DELETE FROM work WHERE id=?').run(id);}}),
    close() {if (!closed) {closed = true; db.close(); lock.close();}},
  };
}
