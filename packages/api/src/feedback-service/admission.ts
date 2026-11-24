/** Explicit server-owned admission of existing records; never a path-prefix or target-ref grant. */
import type {PortableFeedback} from './provider.js';
import type {CurrentDocument} from '@dancingai/feedback/model';
import {checkCurrentRecord, currentRecordLocation} from '@dancingai/feedback/model';
import {readCurrentHandling} from '@dancingai/feedback/model/decisions';
import {posix} from 'node:path';
export class FeedbackAdmissionError extends Error {constructor(readonly status: number, message: string) {super(message);}}
export type ExistingRecordAccess = {access: 'read-write'};
export function recordAdmission(input: {feedback: PortableFeedback; directory: string; id: string; existingRecords?: ExistingRecordAccess}, serverId: string) {
  const read = async (address: string) => {
    const value = await input.feedback.service.queries.read(address);
    return 'items' in value && value.items[0]?.state === 'valid' ? value.items[0].record : undefined;
  };
  const inConfiguredNamespace = (address: string) => {
    try {
      if (input.feedback.storage?.kind === 'files') return input.feedback.handoff?.(address).directory === input.directory;
      return posix.dirname(currentRecordLocation(address).file) === input.directory;
    } catch {return false;}
  };
  const marker = (metadata: Record<string, unknown>) => {
    if (!Object.hasOwn(metadata, 'feedbackService')) return 'absent';
    const value = metadata.feedbackService as {serverId?: string; spaceId?: string} | undefined;
    return value?.serverId === serverId && value.spaceId === input.id ? 'matching' : 'foreign';
  };
  /** Check the service scope of one already validated, exact record. A reply still needs its full native ancestor walk. */
  const includesRecord = (value: CurrentDocument) => {
    const state = marker(value.metadata);
    return state === 'matching' || state === 'absent' && !!input.existingRecords && inConfiguredNamespace(value.address);
  };
  const admit = async (record: CurrentDocument): Promise<boolean> => {
    const handling = readCurrentHandling(record);
    if (handling.kind === 'handling') {
      const root = await read(handling.record.metadata.handling.basis.feedback.address);
      return !!root && root.metadata.schema === 'feedback-annotation' && includesRecord(root) && inConfiguredNamespace(record.address);
    }
    if (!includesRecord(record)) return false;
    if (record.metadata.schema === 'feedback-annotation' || record.metadata.schema === 'feedback-review') return true;
    if (record.metadata.schema !== 'feedback-response') return false;
    const root = await input.feedback.discussionRoot(record.address, async ancestor => {
      const current = await read(ancestor);
      return !!current && includesRecord(current);
    });
    if (!root.ok) return false;
    const annotation = await read(root.value);
    return annotation?.metadata.schema === 'feedback-annotation';
  };
  const admits = async (address: string, observed?: CurrentDocument): Promise<boolean> => {
    if (observed && observed.address !== address) return false;
    const record = observed ?? await read(address);
    if (!record || record.address !== address || !checkCurrentRecord(record).valid) return false;
    return admit(record);
  };
  return Object.assign(admits, {includesRecord});
}
