/** @aiPurpose Retain current-file write uncertainty across navigation and host restart without replay. */
import {browserRecovery, type CurrentFilesRecovery} from './recovery-storage.js';
type JsonInput = Record<string, unknown>;
/** @aiPurpose Preserve one explicit UI operation separately from current-file observations. @aiUsage Unknown may be inspected but never reset by a read result or new host generation. */
export type FileAttempt = {kind: 'reply' | 'status'; input: JsonInput; phase: 'unknown' | 'saved' | 'refused'; message?: string; address?: string};

/** @aiPurpose Bind recovery to original physical directory preference and canonical address. @aiUsage A newly admitted root client still must validate this directory before any inspection. */
export function fileAttemptKey(directory: string, address: string, kind: FileAttempt['kind']): string {
  return `workbench.file-attempt/v1/${encodeURIComponent(directory)}/${encodeURIComponent(address)}/${kind}`;
}

/** @aiPurpose Load retained knowledge without executing or reconstructing a request. @aiUsage Corrupt recovery state must block writes instead of silently permitting a second attempt. */
export function readFileAttempt(key: string, storage: CurrentFilesRecovery = browserRecovery): FileAttempt | undefined {
  const raw = storage.getItem(key);
  if (!raw) return undefined;
  const value = JSON.parse(raw);
  if (!value || !['reply', 'status'].includes(value.kind) || !['unknown', 'saved', 'refused'].includes(value.phase) || !value.input || typeof value.input !== 'object') throw new Error('原操作恢复状态不可读，请保留浏览器状态并核对文件。');
  return value;
}

/** @aiPurpose Persist uncertainty before admitting one mutation. @aiUsage Storage failure prevents dispatch; the host preserves receipts even if the selected view unmounts. */
export function retainFileAttempt(key: string, attempt: FileAttempt, storage: CurrentFilesRecovery = browserRecovery): void {storage.setItem(key, JSON.stringify(attempt));}
