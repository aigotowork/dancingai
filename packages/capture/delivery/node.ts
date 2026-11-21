/** Durable, bounded Node binding for the portable no-replay capture coordinator. */
import { DatabaseSync } from 'node:sqlite';
import { mkdir, lstat, realpath } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { asProjectId, parseContract } from '@dancingai/feedback/history-model';
import { type CommandRequest } from '@dancingai/feedback/clients';
import type { CapturedAttachment } from '../src/index.js';
import type { CaptureTarget, CaptureIntent, CaptureIntentRecord, CaptureDeliveryState, CaptureDeliverySession, CaptureDeliveryOutcome, CaptureDeliveryStore } from './contracts.js';
import { dispatchCapture, recoverCapture } from './coordinator.js';

export type CaptureJournalRecord = CaptureIntentRecord & { readonly digest: string };
export type CaptureJournalOptions = { readonly directory: string; readonly target: CaptureTarget; readonly maxEntries: number; readonly maxBytes: number };
export type CaptureJournal = {
  prepare(reference: string, input: { readonly request: CommandRequest<'submitCapture'>; readonly attachments: readonly CapturedAttachment[] }): Promise<CaptureJournalRecord>;
  inspect(reference: string): Promise<CaptureJournalRecord | undefined>;
  execute(reference: string, digest: string, session: CaptureDeliverySession, signal?: AbortSignal): Promise<CaptureDeliveryOutcome>;
  recover(reference: string, session: CaptureDeliverySession, signal?: AbortSignal): Promise<CaptureDeliveryOutcome>;
  /** Stops admission and drains admitted work. The caller still owns every borrowed Client/provider. */
  close(): Promise<void>;
};
import {encode, validateIntent, json, digest, bytes, type EncodedIntent} from './codec.js';
type Row = { intent: string; digest: string; revision: number; delivery: string };
/** Requires Node with node:sqlite. SQLite serializes cross-process admission; no PID lock or automatic resend. */
export async function openCaptureJournal(options: CaptureJournalOptions): Promise<CaptureJournal> {
  const { maxEntries, maxBytes } = options, target = structuredClone(options.target);
  if (!Number.isSafeInteger(maxEntries) || maxEntries < 1 || maxEntries > 4096 || !Number.isSafeInteger(maxBytes) || maxBytes < 1 || maxBytes > 256 * 1024 * 1024) throw new Error('Journal requires 1..4096 entries and 1..256 MiB retained UTF-8 byte budget.');
  if (!isAbsolute(options.directory) || !isAbsolute(target.dataDir) || !['sqlite', 'filesystem'].includes(target.backend) ||
    !parseContract('actor', target.actor).ok) throw new Error('Journal requires an absolute directory and explicit provider/project/full Actor target.');
  asProjectId(target.projectId);
  await mkdir(options.directory, { recursive: true, mode: 0o700 });
  if (!(await lstat(options.directory)).isDirectory()) throw new Error('Journal directory must be a real directory, not a symlink.');
  const path = join(await realpath(options.directory), 'capture-journal.sqlite');
  for (const suffix of ['', '-wal', '-shm', '-journal']) {
    const stat = await lstat(path + suffix).catch(error => { if (error.code === 'ENOENT') return undefined; throw error; });
    if (stat && (!stat.isFile() || stat.nlink !== 1)) throw new Error('Journal files must be regular unlinked files.');
  }
  const db = new DatabaseSync(path);
  function transaction<T>(work: () => T): T {
    db.exec('BEGIN IMMEDIATE');
    try { const result = work(); db.exec('COMMIT'); return result; } catch (error) { db.exec('ROLLBACK'); throw error; }
  }
  function budget(addEntries = 0, addBytes = 0): void {
    const size = db.prepare('SELECT COUNT(*) AS count, COALESCE(SUM(size),0) AS bytes FROM captures').get() as { count: number; bytes: number };
    if (size.count + addEntries > maxEntries || size.bytes + addBytes > maxBytes) throw new Error('Capture journal budget exceeded; retained intents were not evicted.');
  }
  try {
    db.exec('PRAGMA busy_timeout=5000; PRAGMA synchronous=FULL; PRAGMA journal_mode=DELETE;');
    transaction(() => {
      db.exec('CREATE TABLE IF NOT EXISTS metadata (id INTEGER PRIMARY KEY CHECK(id=1), value TEXT NOT NULL) STRICT; CREATE TABLE IF NOT EXISTS captures (id TEXT PRIMARY KEY, intent TEXT NOT NULL, digest TEXT NOT NULL, revision INTEGER NOT NULL, delivery TEXT NOT NULL, size INTEGER NOT NULL) STRICT;');
      const metadata = json({ format: 'harness.capture-journal/1', target, maxEntries, maxBytes });
      const existing = db.prepare('SELECT value FROM metadata WHERE id=1').get();
      if (existing && existing.value !== metadata) throw new Error('Journal belongs to a different original scope or retention policy.');
      if (!existing) db.prepare('INSERT INTO metadata VALUES(1,?)').run(metadata);
      budget();
    });
  } catch (error) { db.close(); throw error; }
  function read(id: string): CaptureJournalRecord | undefined {
    const row = db.prepare('SELECT intent,digest,revision,delivery FROM captures WHERE id=?').get(id) as Row | undefined;
    if (!row) return undefined;
    if (bytes(row.intent) + bytes(row.delivery) > maxBytes || digest(row.intent) !== row.digest) throw new Error('Corrupt or oversized journal record.');
    const encoded: EncodedIntent = JSON.parse(row.intent);
    const intent: CaptureIntent = { ...encoded, attachments: encoded.attachments.map(({ base64, ...attachment }) => ({ ...attachment, bytes: Uint8Array.from(Buffer.from(base64, 'base64')) })) };
    validateIntent(intent, target);
    if (intent.id !== id || encode(intent) !== row.intent || !Number.isSafeInteger(row.revision) || row.revision < 0) throw new Error('Corrupt original journal identity.');
    const delivery: CaptureDeliveryState = JSON.parse(row.delivery);
    if (!['prepared', 'dispatching', 'unknown', 'committed', 'rejected'].includes(delivery.status) || (delivery.status !== 'prepared' && !Array.isArray(delivery.stages))) throw new Error('Corrupt journal delivery state.');
    return { intent, revision: row.revision, delivery, digest: row.digest };
  }
  const store: CaptureDeliveryStore = {
    get: async id => read(id),
    compare: async (id, revision, delivery) => transaction(() => {
      const record = read(id);
      if (!record || record.revision !== revision) return undefined;
      const before = record.delivery.status;
      if (before === 'committed' || before === 'rejected' || delivery.status === 'prepared' || (before === 'prepared' && delivery.status !== 'dispatching')) throw new Error('Illegal capture delivery transition.');
      const encoded = json(delivery), delta = bytes(encoded) - bytes(json(record.delivery));
      budget(0, delta);
      db.prepare('UPDATE captures SET revision=revision+1,delivery=?,size=size+? WHERE id=?').run(encoded, delta, id);
      return { ...record, revision: revision + 1, delivery: structuredClone(delivery) };
    }),
  };
  let closing = false, closePromise: Promise<void> | undefined;
  const active = new Set<Promise<unknown>>();
  function admit<T>(work: () => T | Promise<T>): Promise<T> {
    if (closing) return Promise.reject(new Error('Capture journal is closing.'));
    const operation = Promise.resolve().then(work);
    active.add(operation);
    void operation.then(() => active.delete(operation), () => active.delete(operation));
    return operation;
  }
  return {
    prepare(reference, input) {
      const frozen = structuredClone(input);
      return admit(() => {
        const intent: CaptureIntent = { id: reference, target, key: { projectId: target.projectId, actorId: target.actor.actorId, operation: 'submitCapture', clientMutationId: frozen.request.clientMutationId }, ...frozen };
        validateIntent(intent, target);
        const encoded = encode(intent), signature = digest(encoded), delivery = json({ status: 'prepared' });
        if (bytes(encoded) + bytes(delivery) > maxBytes) throw new Error('Capture exceeds journal retained byte budget.');
        return transaction(() => {
          const existing = read(reference);
          if (existing) {
            if (existing.digest !== signature) throw new Error('Original reference already retains different capture content.');
            return existing;
          }
          const size = bytes(encoded) + bytes(delivery);
          budget(1, size);
          db.prepare('INSERT INTO captures VALUES(?,?,?,0,?,?)').run(reference, encoded, signature, delivery, size);
          return read(reference)!;
        });
      });
    },
    inspect: reference => admit(() => read(reference)),
    execute: (reference, expectedDigest, session, signal) => admit(async () => {
      const record = read(reference);
      if (!record || record.digest !== expectedDigest) return { status: 'not-dispatched', reason: 'Explicit approval does not match the exact retained capture digest.' };
      return dispatchCapture(store, session, reference, signal);
    }),
    recover: (reference, session, signal) => admit(() => recoverCapture(store, session, reference, signal)),
    close() {
      closing = true;
      return closePromise ??= Promise.allSettled([...active]).then(() => { db.close(); });
    },
  };
}
