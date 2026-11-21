/** @aiPurpose Preserve original file selection in the platform's inert location codec. */
import {currentRecordLocation} from '@dancingai/feedback/model';
import type {WorkbenchModule, LocatorResult} from '../../application/index.js';
import type {FeedbackSelection} from './contracts.js';

function decode(value: unknown): LocatorResult<FeedbackSelection> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {kind: 'invalid', message: '文件意见位置无效。'};
  const item = value as Record<string, unknown>;
  const path = (value: unknown) => typeof value === 'string' && !!value && !value.includes('\0') && !value.startsWith('/') && !value.split('/').includes('..');
  if (Object.keys(item).some(key => !['version', 'directory', 'mode', 'target', 'address'].includes(key)) || (item.version !== undefined && item.version !== 1) || !path(item.directory) || !['direct', 'subtree', 'target'].includes(String(item.mode)) || (item.mode === 'target' ? !path(item.target) : item.target !== undefined)) return {kind: 'invalid', message: '文件意见范围或版本无效。'};
  if (item.address !== undefined) {
    if (typeof item.address !== 'string' || !path(item.address)) return {kind: 'invalid', message: '原意见地址无效。'};
    try {currentRecordLocation(item.address);} catch {return {kind: 'invalid', message: '原意见地址无效。'};}
  }
  return {kind: 'valid', locator: {directory: item.directory as string, mode: item.mode as FeedbackSelection['mode'], ...(item.target ? {target: item.target as string} : {}), ...(item.address ? {address: item.address as string} : {})}};
}
/** @aiPurpose Contribute current-file navigation without creating Project or Run identity. @aiUsage Source is independently supplied by the host; no permission or draft is serialized. */
export const feedbackModule: WorkbenchModule<FeedbackSelection> = {
  id: 'feedback', label: '文件意见', codec: {
    decode,
    encode: value => ({version: 1, ...value}),
    key: value => JSON.stringify([value.directory, value.mode, value.target ?? null, value.address ?? null]),
  },
};
