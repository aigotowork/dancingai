/** @aiPurpose Read explicitly selected workspace targets independently of SQLite record authority. */
import {openPathAccess} from '@icomment/xschema/access';
import {openFileFeedbackReader, resolveFileFeedbackWorkspace} from '../../storage/files/index.js';
import type {FileFeedbackReader} from '../../storage/files/index.js';
import type {QueryBudgets} from '@icomment/xschema';
import type {DatabaseFeedbackTargets} from '../database/reading.js';

export async function createSqliteWorkspaceTargets(root: string, budgets?: QueryBudgets): Promise<DatabaseFeedbackTargets> {
  const workspace = await resolveFileFeedbackWorkspace({cwd: root, workspaceRoot: root, configFile: false});
  const maxFileBytes = budgets?.max_file_bytes ?? 8 * 1024 * 1024, maxTotalBytes = budgets?.max_total_bytes ?? 64 * 1024 * 1024;
  if (![maxFileBytes, maxTotalBytes].every(value => Number.isSafeInteger(value) && value > 0)) throw new Error('Target byte budgets must be positive safe integers.');
  const use = async <T>(action: (reader: FileFeedbackReader) => Promise<T>): Promise<T> => {
    const access = await openPathAccess(root, {selection: {include: workspace.scan.include, exclude: workspace.scan.exclude},
      sourcePolicy: {ignore: workspace.scan.ignore, denied: [], symlinks: 'observe-only'}, budgets: {max_file_bytes: maxFileBytes, max_total_bytes: maxTotalBytes}});
    let reader: FileFeedbackReader | undefined;
    try {
      reader = openFileFeedbackReader(workspace, {maxFileBytes, maxTotalBytes, maxDirectoryEntries: 1, maxRecords: 1,
      async admit(path) {
        const answer = await access.check(path);
        return answer.kind === 'admitted' ? {ok: true, value: answer} : {ok: false, error: {code: 'out_of_scope', address: path,
          message: answer.kind === 'denied' ? answer.detail : answer.error.message}};
      }});
      return await action(reader);
    } finally {try {await reader?.close();} finally {await access.close();}}
  };
  return {
    async readBytes(address, maxBytes) {
      if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) return {ok: false, error: {code: 'invalid_input', address, message: 'maxBytes must be a positive safe integer.'}};
      try {return await use(reader => reader.readBytes(address, Math.min(maxBytes, maxFileBytes)));}
      catch (cause) {return {ok: false, error: {code: 'out_of_scope', address, message: String(cause)}};}
    },
    async inspect(address) {
      try {return await use(async reader => {
        const value = await reader.inspect(address);
        return value.ok ? {kind: value.value.kind} : {kind: 'unavailable', reason: value.error.message};
      });} catch (cause) {return {kind: 'unavailable', reason: String(cause)};}
    },
    async readText(address, maxChars) {
      if (!Number.isSafeInteger(maxChars) || maxChars < 1) return {ok: false, reason: 'maxChars must be a positive safe integer.'};
      try {return await use(async reader => {
        const value = await reader.readText(address);
        if (!value.ok) return {ok: false, reason: value.error.message};
        return {ok: true, text: value.value.slice(0, maxChars), complete: value.value.length <= maxChars};
      });} catch (cause) {return {ok: false, reason: String(cause)};}
    },
  };
}
