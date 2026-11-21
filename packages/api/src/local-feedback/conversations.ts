/** Directory admission adapts the native conversation owner without a second journal or workflow. */
import {isDeepStrictEqual} from 'node:util';
import type {FileFeedback} from '@dancingai/feedback/node';
import {currentRecordLocation, type CurrentRecord, type FeedbackConversationSubmit} from '@dancingai/feedback/model';
import {jsonObjectSchema} from '@dancingai/feedback/contract';
import type {LocalFeedbackBinding, LocalFeedbackConversationInput, LocalFeedbackConversationResult, LocalFeedbackOperations} from './contract.js';
import {localFeedbackContract} from './contract.js';
import {localFeedbackConversationIntentSchema, localFeedbackConversationResultSchema} from './schema/conversations.js';
import {localFeedbackConversationIntent} from './conversation-transfer.js';
import {decodeResourceTransfer} from './resource-transfer.js';
import {checkedWireValue} from './schema/wire.js';

type Authority = {feedback: FileFeedback; scope: LocalFeedbackBinding; check(write?: boolean): Promise<void>; address(value: string): string;
  attempt<T>(method: string, input: {requestId: string}, run: () => Promise<T>): Promise<T>};

/** Own grant/transport projection; Feedback owns allocation, references, effects and recovery. */
export class LocalConversations {
  constructor(private readonly authority: Authority) {}
  private selected(value: string) {
    this.authority.address(value);
    const {directory} = this.authority.scope, file = currentRecordLocation(value).file;
    if (directory !== '.' && !file.startsWith(directory + '/')) throw new Error('Conversation destination is outside the selected directory');
  }
  private options() {
    return {
      admit: async (operation: {kind: 'read' | 'create' | 'update' | 'bytes'; address: string}) => {
        await this.authority.check(operation.kind !== 'read');
        this.authority.address(operation.address);
        if (operation.kind !== 'read') this.selected(operation.address);
      },
      accepts: (record: CurrentRecord) => {try {this.selected(record.address); return true;} catch {return false;}},
    };
  }
  async submit(input: LocalFeedbackConversationInput): Promise<LocalFeedbackConversationResult> {
    const originalRequest = await localFeedbackConversationIntent(input), scope = structuredClone(this.authority.scope);
    return this.authority.attempt('submitConversations', input, async () => {
      try {await this.authority.check(true); input.conversations.forEach(row => {if (row.address) this.selected(row.address);});}
      catch (error) {return {state: 'refused', effect: 'none', message: String(error), scope, originalRequest};}
      const native: FeedbackConversationSubmit = {
        ...input, directory: scope.directory,
        metadata: jsonObjectSchema.parse({...input.metadata, localFeedback: {document: scope.document ?? null, originalRequest}}),
        conversations: input.conversations.map(row => ({...row, annotations: row.annotations.map(annotation => ({...annotation,
          attachments: (annotation.attachments ?? []).map(({base64, ...descriptor}) => ({...descriptor, bytes: Array.from(decodeResourceTransfer(base64))})),
        }))})),
      };
      try {return checkedWireValue(localFeedbackConversationResultSchema, {state: 'returned', scope, originalRequest, result: await this.authority.feedback.conversations.submit(native, this.options())});}
      catch {return {state: 'unknown', scope, originalRequest};}
    });
  }
  async lookup(input: {requestId: string}): Promise<LocalFeedbackConversationResult | null> {
    await this.authority.check();
    const scope = structuredClone(this.authority.scope);
    const result = await this.authority.feedback.conversations.lookup({...input, directory: scope.directory}, this.options());
    await this.authority.check();
    if (!result.ok) {if (result.error.code === 'not_found') return null; throw new Error(result.error.message);}
    const marker = result.value.metadata?.localFeedback;
    if (!marker || typeof marker !== 'object' || Array.isArray(marker) || !isDeepStrictEqual(marker.document, scope.document ?? null)) throw new Error('Original submission belongs to another Document');
    const originalRequest = localFeedbackConversationIntentSchema.parse(marker.originalRequest);
    if (originalRequest.requestId !== input.requestId) throw new Error('Original request identity differs');
    return checkedWireValue(localFeedbackConversationResultSchema, {state: 'returned', scope, originalRequest, result});
  }
  async read(input: Parameters<LocalFeedbackOperations['readConversation']>[0]): ReturnType<LocalFeedbackOperations['readConversation']> {
    this.selected(input.address);
    return checkedWireValue(localFeedbackContract.readConversation['~orpc'].outputSchema!, await this.authority.feedback.conversations.read({address: input.address, ...(input.options ? {options: {
      ...(input.options.limit === undefined ? {} : {limit: input.options.limit}), ...(input.options.refresh ? {refresh: input.options.refresh} : {}),
    }} : {})}, this.options()));
  }
  async list(input: Parameters<LocalFeedbackOperations['listConversations']>[0]): ReturnType<LocalFeedbackOperations['listConversations']> {
    return checkedWireValue(localFeedbackContract.listConversations['~orpc'].outputSchema!, await this.authority.feedback.conversations.list({directory: this.authority.scope.directory, ...(input.recursive === undefined ? {} : {recursive: input.recursive})}, this.options()));
  }
}
