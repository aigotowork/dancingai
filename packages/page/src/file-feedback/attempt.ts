/** Retain original local submissions across reload without granting replay authority. */
import {localFeedbackConversationIntentSchema, localFeedbackConversationResultSchema} from '@dancingai/api/local-feedback';
import type {LocalFeedbackSaveIntent, LocalFeedbackSubmitIntent, LocalFeedbackConversationIntent, LocalFeedbackConversationResult} from '@dancingai/api/local-feedback';
import type {PromptContent} from '../feedback-ui/context-composer/contracts.js';
import {validatePromptContent} from '../feedback-ui/context-composer/model.js';
export type FileAttemptIntent = LocalFeedbackSaveIntent | LocalFeedbackSubmitIntent | LocalFeedbackConversationIntent;
type Attempt = {intent?: FileAttemptIntent; requestId: string; startedAt: string; state: 'pending' | 'unknown' | 'partial' | 'saved'; address?: string; originalContent?: string; receipt?: LocalFeedbackConversationResult; contents?: PromptContent[]};

/** The existing tab journal owns dispatch exclusion; compact native receipts extend its original format. */
export function createFileAttemptJournal(document: Document, directory: string) {
  const key = `dancingai.page-tools.file-attempt:${directory}:${document.location.pathname}`;
  let current: Attempt | undefined, available = true;
  function read(): Attempt | undefined {
    try {
      const value = JSON.parse(document.defaultView?.sessionStorage.getItem(key) ?? 'null');
      if (!value || typeof value.requestId !== 'string' || typeof value.startedAt !== 'string' || !['pending', 'unknown', 'partial', 'saved'].includes(value.state)) return undefined;
      const native = localFeedbackConversationIntentSchema.safeParse(value.intent), receipt = localFeedbackConversationResultSchema.safeParse(value.receipt);
      let contents: PromptContent[] | undefined;
      if (Array.isArray(value.contents)) {try {value.contents.forEach(validatePromptContent); contents = value.contents;} catch { /* Keep the original attempt even if its optional draft snapshot is damaged. */ }}
      const legacy = value.intent && typeof value.intent.content === 'string' ? value.intent as LocalFeedbackSaveIntent | LocalFeedbackSubmitIntent : undefined;
      return {requestId: value.requestId, startedAt: value.startedAt, state: value.state === 'saved' ? 'saved' : value.state === 'partial' ? 'partial' : 'unknown',
        ...(typeof value.address === 'string' ? {address: value.address} : {}), ...(typeof value.originalContent === 'string' ? {originalContent: value.originalContent} : {}),
        ...(native.success ? {intent: native.data} : legacy ? {intent: legacy} : {}), ...(receipt.success ? {receipt: receipt.data} : {}), ...(contents ? {contents} : {})};
    } catch {available = false; return current;}
  }
  current = read();
  function write(value: Attempt | undefined) {
    current = value;
    try {
      const storage = document.defaultView?.sessionStorage;
      if (!storage) throw new Error('Tab storage unavailable');
      if (value) storage.setItem(key, JSON.stringify(value)); else storage.removeItem(key);
    } catch {available = false;}
  }
  return {
    read: () => current,
    available: () => available,
    begin(requestId: string, intent?: FileAttemptIntent, originalContent?: string, contents?: readonly PromptContent[]) {
      // A second mounted consumer cannot overwrite a pending original request.
      const retained = read();
      if (retained) {current = retained; return false;}
      if (!available) return false;
      write({requestId, startedAt: new Date().toISOString(), state: 'pending', ...(intent ? {intent} : {}), ...(originalContent ? {originalContent} : {}), ...(contents ? {contents: structuredClone([...contents])} : {})});
      return available;
    },
    unknown(receipt?: LocalFeedbackConversationResult) {if (current) write({...current, state: 'unknown', ...(receipt ? {receipt} : {})});},
    partial(receipt: LocalFeedbackConversationResult) {if (current) write({...current, state: 'partial', receipt});},
    saved(address: string, receipt?: LocalFeedbackConversationResult) {if (current) write({...current, state: 'saved', address, ...(receipt ? {receipt} : {})});},
    clear() {write(undefined);},
  };
}
