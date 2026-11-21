/** @aiPurpose Preserve finite attachment operation knowledge without persisting large bytes or replaying writes. */

import {browserRecovery, type CurrentFilesRecovery} from '../recovery-storage.js';

/** @aiPurpose Retain the submitted file fingerprint and each independent resource/link effect. @aiUsage Missing browser bytes after navigation never authorizes a repeat import. */
export type AttachmentAttempt = {
  requestId: string; operation: 'import' | 'attach' | 'detach' | 'reply' | 'annotation';
  state: 'unknown' | 'saved' | 'refused' | 'partial'; input: Record<string, unknown>;
  resource?: string; address?: string; message?: string; details?: unknown;
};

/** @aiPurpose Bind attachment recovery to one exact message in an admitted workspace. @aiUsage Directory handles are ephemeral and cannot substitute for this original path. */
export function attachmentAttemptKey(workspace: string, address: string, purpose: string): string {
  return `workbench.attachments/v1/${encodeURIComponent(workspace)}/${encodeURIComponent(address)}/${encodeURIComponent(purpose)}`;
}

/** @aiPurpose Restore retained observations only. @aiUsage Corrupt local state refuses admission; no operation is dispatched by this reader. */
export function readAttachmentAttempts(key: string, storage: CurrentFilesRecovery = browserRecovery): AttachmentAttempt[] {
  const raw = storage.getItem(key); if (!raw) return [];
  const values: unknown = JSON.parse(raw);
  if (!Array.isArray(values) || values.some(value => !value || typeof value.requestId !== 'string' || !['import', 'attach', 'detach', 'reply', 'annotation'].includes(value.operation) || !['unknown', 'saved', 'refused', 'partial'].includes(value.state) || !value.input || typeof value.input !== 'object')) throw new Error('附件操作恢复状态不可读，已停止新的提交。');
  return values;
}

/** @aiPurpose Save uncertainty before dispatch, then update only that original request. @aiUsage Omit transport base64 explicitly but retain filename/type/length/digest; this journal cannot recreate or replay uploads. */
export function retainAttachmentAttempt(key: string, value: AttachmentAttempt, storage: CurrentFilesRecovery = browserRecovery): AttachmentAttempt[] {
  const items = readAttachmentAttempts(key, storage), index = items.findIndex(item => item.requestId === value.requestId);
  if (index === -1) items.push(value); else items[index] = value;
  storage.setItem(key, JSON.stringify(items)); return items;
}
