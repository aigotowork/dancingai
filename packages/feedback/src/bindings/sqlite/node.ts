/** @aiPurpose Own SQLite connections, workspace targets and the per-database lane for shared Feedback composition. */
import {isAbsolute, resolve, relative, sep} from 'node:path';
import {realpath} from 'node:fs/promises';
import {isDeepStrictEqual} from 'node:util';
import {openSqliteFeedbackStore} from '../../storage/sqlite/index.js';
import {createFeedbackWriteLane, type FeedbackWriteLane} from '../../services/index.js';
import {composeDatabaseFeedbackOwner} from '../../composition/database.js';
import type {Feedback, FeedbackOwner, FeedbackInput, NodeFeedbackBindings, SqliteFeedbackInput} from '../../composition/contracts.js';
import {createSqliteWorkspaceTargets} from './targets.js';
import {databaseKey} from '../database/placement.js';

const lanes = new Map<string, {lane: FeedbackWriteLane; owners: number}>();
/** SQLite transactions serialize individual writes; this shared lane orders complete same-process use cases. */
function borrowLane(database: string) {
  const current = lanes.get(database) ?? {lane: createFeedbackWriteLane(), owners: 0};
  current.owners++; lanes.set(database, current);
  return {write: current.lane.write, async release() {
    if (--current.owners === 0) {lanes.delete(database); await current.lane.close();}
  }};
}
function refuseFiles(input: SqliteFeedbackInput) {
  if (input.configFile !== undefined && input.configFile !== false || input.placement !== undefined || input.query !== undefined) throw new Error('File configuration, placement and index options require file storage.');
  if (input.scan !== undefined) throw new Error('SQLite record selection does not use a file scan configuration.');
}

export async function openSqliteFeedback(input: SqliteFeedbackInput, bindings?: NodeFeedbackBindings): Promise<FeedbackOwner> {
  input = structuredClone(input);
  refuseFiles(input);
  if (!isAbsolute(input.cwd) || input.workspaceRoot && !isAbsolute(input.workspaceRoot)) throw new Error('Feedback workspace paths must be absolute.');
  const root = resolve(input.workspaceRoot ?? input.cwd), storage = {...input.storage};
  const store = await openSqliteFeedbackStore(storage);
  let database: string;
  try {database = await realpath(storage.database);} catch (error) {await store.close(); throw error;}
  storage.database = database; Object.freeze(storage);
  const lane = borrowLane(database);
  const dispose = async () => {try {await store.close();} finally {await lane.release();}};
  try {
    const targets = await createSqliteWorkspaceTargets(root, input.budgets);
    const {facade: shared, close, lifetime} = composeDatabaseFeedbackOwner({
      documents: store, bytes: bindings?.bytes ?? store, workspaceRoot: root, source: `sqlite:${database}`,
      importIdentity: {kind: 'sqlite', database, workspaceRoot: root}, maxRecords: input.maxRecords, targets,
      maxObservationBytes: Math.min(input.budgets?.max_total_bytes ?? 64 * 1024 * 1024, 64 * 1024 * 1024),
      relativePath(absolutePath) {
        if (!isAbsolute(absolutePath)) throw new Error('Expected an absolute target path.');
        const value = relative(root, absolutePath).split(sep).join('/'); return databaseKey(value || '.', true);
      },
      write: lane.write, close: dispose,
    });
    const facade: Feedback = {...shared, storage,
      handoff(address, directory = '.') {lifetime.assertOpen(); return {workspace: root, address: databaseKey(address), directory: databaseKey(directory, true), storage};},
    };
    const unsupported = async () => {lifetime.assertOpen(); return {error: {code: 'context_unavailable', message: 'File index input evidence is not available for SQLite storage.'}};};
    return {...facade, close, terminateReads: close,
      bind: (next: FeedbackInput) => lifetime.run(async () => {
        if (!isAbsolute(next.cwd) || next.workspaceRoot && !isAbsolute(next.workspaceRoot)) throw new Error('Feedback workspace paths must be absolute.');
        if (next.storage.kind !== 'sqlite' || await realpath(next.storage.database) !== database || resolve(next.workspaceRoot ?? next.cwd) !== root) throw new Error('Changing storage or workspace requires a new Feedback owner.');
        refuseFiles(next as SqliteFeedbackInput);
        if (next.storage.busyTimeoutMs !== input.storage.busyTimeoutMs || (next as SqliteFeedbackInput).maxRecords !== input.maxRecords || !isDeepStrictEqual(next.budgets, input.budgets)) throw new Error('Changing SQLite limits requires a new Feedback owner.');
        return facade;
      }),
      invalidate: async () => {lifetime.assertOpen();}, reconcile: async () => {lifetime.assertOpen(); return {kind: 'unobserved'};},
      readInputs: unsupported, exportInputs: unsupported,
    };
  } catch (error) {await dispose(); throw error;}
}
