/** The project ledger claims the public request ID before any Feedback effects. */
import {createHash} from 'node:crypto';
import type {FeedbackServiceSpaceConfiguration} from './provider.js';
import type {FeedbackCreateInput, FeedbackReplyInput, FeedbackStatusInput, FeedbackHandlingInput, FeedbackDecisionInput, FeedbackSubmitInput, CloseSourceBuildFeedbackInput, FeedbackRequestLookup} from './contract.js';
import {ATTACHMENT_UPLOAD_METHOD, type FeedbackAttachmentUploadResult, type attachmentUploadIntent} from './attachment-upload-contract.js';
import type {z} from 'zod';
import {equalIntent} from '../service/intent.js';

export type MutationIntent = FeedbackCreateInput | FeedbackReplyInput | FeedbackStatusInput;
export type AttachmentIntent = z.infer<typeof attachmentUploadIntent>;
export type Intent = AttachmentIntent | MutationIntent | FeedbackHandlingInput | FeedbackDecisionInput | CloseSourceBuildFeedbackInput | FeedbackSubmitInput;
type LookupResult = Extract<FeedbackRequestLookup, {state: 'found'}>['result'];
type Result = LookupResult | FeedbackAttachmentUploadResult;
export type Entry = {method: string; actorId: string; execution?: string; result?: object; includeOriginal?: true} &
  ({input: Intent; reference?: never} | {reference: string; input?: never});
type Resolved = {entry: Entry; input: Intent};
const format = 'urn:dancingai:feedback:request/2';
const conflictMessage = 'requestId already belongs to a different immutable request';

export class ProjectRequestJournal {
  constructor(private readonly space: FeedbackServiceSpaceConfiguration, private readonly serverId: string) {}
  executionKey(requestId: string) {
    return createHash('sha256').update(JSON.stringify([this.serverId, this.space.id, requestId])).digest('hex');
  }
  private address(requestId: string) {
    return this.space.feedback.paths.place({directory: this.space.directory, name: 'project-request-' + this.executionKey(requestId)});
  }
  async read(requestId: string): Promise<Entry | undefined> {
    const read = await this.space.feedback.service.queries.read(this.address(requestId));
    if ('error' in read) throw Error('Request journal unavailable');
    const item = read.items[0];
    if (item?.state === 'unavailable' && ['not_found', 'ENOENT', 'ENOTDIR'].includes(item.reason)) return;
    const location = item?.state === 'valid' && item.record.metadata.location;
    if (item?.state !== 'valid' || item.record.metadata.schema !== 'feedback-resource' || typeof location !== 'object' || !location || !('uri' in location) || location.uri !== format) throw Error('Invalid request journal');
    return JSON.parse(item.record.content) as Entry;
  }
  async original(entry: Entry): Promise<Intent> {
    const input = entry.reference === undefined ? entry.input : await this.space.requestIntents?.read(entry.reference);
    if (typeof input !== 'object' || !input || !('requestId' in input)) throw Error('Original request unavailable');
    return input as Intent;
  }
  async claim(method: string, actorId: string, input: Intent, authorize: () => Promise<void>): Promise<
    {state: 'new'; entry: Entry} | {state: 'original'; original: Resolved} | {state: 'conflict'} | {state: 'unknown'}> {
    const existing = async (entry: Entry) => {
      if (actorId !== entry.actorId || method !== entry.method) return {state: 'conflict'} as const;
      const original = await this.original(entry);
      return equalIntent(original, input) ? {state: 'original', original: {entry, input: original}} as const : {state: 'conflict'} as const;
    };
    const prior = await this.read(input.requestId);
    if (prior) return existing(prior);
    await authorize();
    const reference = await this.space.requestIntents?.retain(input);
    const entry: Entry = {method, actorId, ...(reference === undefined ? {input} : {reference}),
      ...(method === 'submit' || method === 'reply' ? {execution: this.executionKey(input.requestId)} : {})};
    await authorize();
    const created = await this.space.feedback.service.create(this.address(input.requestId),
      {metadata: {schema: 'feedback-resource', location: {uri: format}}, content: JSON.stringify(entry)});
    if (created.ok) return {state: 'new', entry};
    if (created.error.code === 'already_exists') {
      const winner = await this.read(input.requestId);
      if (winner) return existing(winner);
    }
    return {state: 'unknown'};
  }
  async complete(entry: Entry, requestId: string, result: Result) {
    // The original input lives once in this ledger; the public receipt restores it on lookup.
    const {originalRequest, ...receipt} = result as Result & {originalRequest?: Intent};
    const saved = await this.space.feedback.service.edit(this.address(requestId), {
      content: JSON.stringify({...entry, result: receipt, ...(originalRequest ? {includeOriginal: true} : {})}),
    });
    if (!saved.ok) throw Error('Request receipt could not be confirmed');
  }
  restore(entry: Entry, input: Intent): Result | undefined {
    if (entry.result) return {...entry.result, ...(entry.includeOriginal ? {originalRequest: input} : {})} as Result;
  }
  unresolved(method: string, input: Intent, conflict = false): Result {
    const scope = {serverId: this.serverId, spaceId: this.space.id, originalRequest: input};
    const message = conflictMessage;
    const refused = {state: 'refused', effect: 'none', code: 'request-conflict', message} as const;
    const unknown = {state: 'unknown'} as const;
    switch (method) {
      case ATTACHMENT_UPLOAD_METHOD: return {serverId: this.serverId, spaceId: this.space.id, requestId: input.requestId,
        ...(conflict ? {state: 'refused', code: 'request-conflict', message} as const : unknown)} satisfies FeedbackAttachmentUploadResult;
      case 'close-source-build-feedback': return {...scope, ...(conflict ? {state: 'refused', reason: 'request-conflict'} as const : unknown)} as Result;
      case 'submit':
      case 'report-handling':
      case 'decide-handling': return {...scope, ...(conflict ? refused : unknown)} as Result;
      default: return {originalRequest: input as MutationIntent, ...(conflict ? refused : unknown)};
    }
  }
}
