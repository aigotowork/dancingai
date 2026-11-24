/** @aiPurpose Read retained file attempts without turning damaged or old records into write intent. */
import {localFeedbackContract, localFeedbackConversationIntentSchema, localFeedbackConversationResultSchema} from '@dancingai/api/local-feedback';
import type {LocalFeedbackBinding, LocalFeedbackSaveIntent, LocalFeedbackSubmitIntent, LocalFeedbackConversationIntent, LocalFeedbackConversationResult} from '@dancingai/api/local-feedback';
import type {PromptContent} from '../feedback-ui/context-composer/contracts.js';
import {sameJson, validatePromptContent} from '../feedback-ui/context-composer/model.js';
import type {RecoveryFile} from '../feedback-ui/recovery-download.js';

type SingleIntent = LocalFeedbackSaveIntent | LocalFeedbackSubmitIntent;
type Intent = SingleIntent | LocalFeedbackConversationIntent;
type Scope = Pick<LocalFeedbackBinding, 'rootId' | 'instanceId' | 'directory' | 'document'>;
type Details = {requestId?: string; address?: string; originalContent?: string};
type KnownAttempt = {requestId: string; startedAt: string; state: 'pending' | 'unknown' | 'partial' | 'saved'; scope?: Scope; address?: string; originalContent?: string};
type Attempt = (KnownAttempt & {kind: 'single'; intent: SingleIntent}) | (KnownAttempt & {kind: 'conversation'; intent: LocalFeedbackConversationIntent; receipt?: LocalFeedbackConversationResult; contents?: PromptContent[]});
type Original = Details & {kind: 'original'; reason: 'legacy' | 'invalid' | 'scope'};
type Read = {kind: 'empty'} | {kind: 'unavailable'} | {kind: 'retained'; attempt: Attempt | Original; file: RecoveryFile};

const saveResult = localFeedbackContract.save['~orpc'].outputSchema!;
const record = (value: unknown): Record<string, unknown> | undefined => value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
const string = (value: unknown) => typeof value === 'string' ? value : undefined;
function sameScope(value: unknown, scope: Scope) {
  const other = record(value);
  return !!other && other.rootId === scope.rootId && other.instanceId === scope.instanceId && other.directory === scope.directory && sameJson(other.document, scope.document);
}
function interpret(raw: string, scope: Scope): Attempt | Original {
  let value: Record<string, unknown> | undefined;
  try {value = record(JSON.parse(raw));} catch {return {kind: 'original', reason: 'invalid'};}
  if (!value) return {kind: 'original', reason: 'invalid'};
  const details = {requestId: string(value.requestId), address: string(value.address), originalContent: string(value.originalContent) ?? string(record(value.intent)?.content)};
  const original = (reason: Original['reason']): Original => ({kind: 'original', reason, ...details});
  const {requestId, startedAt, state} = value;
  const {address, originalContent} = details;
  if (typeof requestId !== 'string' || !requestId || typeof startedAt !== 'string' || !startedAt || (state !== 'pending' && state !== 'unknown' && state !== 'partial' && state !== 'saved') || (value.address !== undefined && address === undefined) || (value.originalContent !== undefined && typeof value.originalContent !== 'string')) return original('invalid');
  if (value.scope !== undefined && !sameScope(value.scope, scope)) return original('scope');
  const base: KnownAttempt = {requestId, startedAt, state, ...(value.scope !== undefined ? {scope} : {}), ...(address !== undefined ? {address} : {}), ...(originalContent !== undefined ? {originalContent} : {})};
  const native = localFeedbackConversationIntentSchema.safeParse(value.intent);
  if (native.success && (value.kind === undefined || value.kind === 'conversation')) {
    if (native.data.requestId !== requestId) return original('invalid');
    let receipt: LocalFeedbackConversationResult | undefined;
    if (value.receipt !== undefined) {
      const receiptValue = record(value.receipt), receiptScope = record(receiptValue?.scope);
      // The journal retains effect evidence, not the browser's grant token. Only the wire schema needs this placeholder.
      const projected = value.kind === 'conversation' && value.scope !== undefined && receiptScope && !('bindingId' in receiptScope)
        ? {...receiptValue, scope: {...receiptScope, bindingId: 'retained-evidence'}} : value.receipt;
      const parsed = localFeedbackConversationResultSchema.safeParse(projected);
      if (!parsed.success || !sameJson(parsed.data.originalRequest, native.data)) return original('invalid');
      if (!sameScope(parsed.data.scope, scope)) return original('scope');
      receipt = parsed.data;
    }
    // Older journals can prove their original Document via a matching receipt.
    if (value.scope === undefined && !receipt) return original('legacy');
    let contents: PromptContent[] | undefined;
    if (value.contents !== undefined) {
      if (!Array.isArray(value.contents) || !value.contents.length) return original('invalid');
      try {value.contents.forEach(validatePromptContent); contents = value.contents;} catch {return original('invalid');}
    }
    return {...base, kind: 'conversation', scope, intent: native.data, ...(receipt ? {receipt} : {}), ...(contents ? {contents} : {})};
  }
  const single = saveResult.safeParse({state: 'unknown', originalRequest: value.intent, materials: [], gaps: []});
  if (single.success && single.data.state === 'unknown' && (value.kind === 'single' && value.scope !== undefined ||
    value.kind === undefined && 'observation' in single.data.originalRequest)) {
    if (single.data.originalRequest.requestId !== requestId || value.receipt !== undefined || value.contents !== undefined || state === 'partial' || state === 'saved' && !address) return original('invalid');
    return {...base, kind: 'single', intent: single.data.originalRequest};
  }
  return original(value.kind === undefined && !record(value.intent)?.conversations ? 'legacy' : 'invalid');
}

/** @aiPurpose Admit at most one write under an admitted scope. @aiUsage Read only this page's exact session key; retained originals can be exported but never overwritten by this controller. */
export function createFileAttemptJournal(document: Document, workspace: string, binding: LocalFeedbackBinding) {
  const {rootId, instanceId, directory, document: source} = binding;
  const scope: Scope = {rootId, instanceId, directory, ...(source ? {document: structuredClone(source)} : {})};
  const key = `dancingai.page-tools.file-attempt:${workspace}/${directory}:${document.location.pathname}`;
  let currentRaw: string | null | undefined;
  let owned = false;
  let lastRead: Read = {kind: 'empty'};
  const storage = () => {
    const value = document.defaultView?.sessionStorage;
    if (!value) throw new Error('Tab storage unavailable');
    return value;
  };
  function read(): Read {
    let raw: string | null;
    try {raw = storage().getItem(key);} catch {return {kind: 'unavailable'};}
    if (raw === null) return lastRead = {kind: 'empty'};
    let attempt: Attempt | Original;
    try {attempt = interpret(raw, scope);} catch {attempt = {kind: 'original', reason: 'invalid'};}
    return lastRead = {kind: 'retained', attempt, file: {name: 'file-attempt.json', label: '下载原请求记录', raw}};
  }
  function write(value: Attempt | undefined, expected: string | null) {
    try {
      const target = storage();
      if (target.getItem(key) !== expected) return false;
      let next = value ? JSON.stringify(value) : null;
      if (value?.kind === 'conversation' && value.scope && value.receipt) {
        const {bindingId: _grant, ...readScope} = value.receipt.scope;
        next = JSON.stringify({...value, receipt: {...value.receipt, scope: readScope}});
      }
      if (next === null) target.removeItem(key); else target.setItem(key, next);
      currentRaw = next;
      return true;
    } catch {return false;}
  }
  function update(state: KnownAttempt['state'], changes: {receipt?: LocalFeedbackConversationResult; address?: string} = {}, expected = currentRaw) {
    const result = read();
    if (result.kind !== 'retained' || result.attempt.kind === 'original' || result.file.raw !== expected) return false;
    const {receipt, address} = changes;
    if (receipt && (result.attempt.kind !== 'conversation' || !sameScope(receipt.scope, scope) || !sameJson(result.attempt.intent, receipt.originalRequest))) return false;
    return write({...result.attempt, state, ...(address === undefined ? {} : {address}), ...(receipt ? {receipt} : {})}, result.file.raw);
  }
  return {
    read,
    readFile() {const result = read(); return result.kind === 'retained' ? result.file : result.kind === 'unavailable' && lastRead.kind === 'retained' ? lastRead.file : undefined;},
    available() {try {storage().getItem(key); return true;} catch {return false;}},
    begin(intent: Intent, originalContent?: string, contents?: readonly PromptContent[]) {
      const base = {requestId: intent.requestId, startedAt: new Date().toISOString(), scope, state: 'pending' as const, ...(originalContent !== undefined ? {originalContent} : {})};
      const attempt: Attempt = 'conversations' in intent ? {...base, kind: 'conversation', intent, ...(contents ? {contents: structuredClone([...contents])} : {})} : {...base, kind: 'single', intent};
      if (interpret(JSON.stringify(attempt), scope).kind === 'original') return false;
      owned = write(attempt, null);
      return owned;
    },
    unknown(receipt?: LocalFeedbackConversationResult, address?: string) {if (owned) update('unknown', {receipt, address});},
    partial(receipt: LocalFeedbackConversationResult, expected?: string) {return (owned || expected !== undefined) && update('partial', {receipt}, expected);},
    saved(address: string, receipt?: LocalFeedbackConversationResult, expected?: string) {return (owned || expected !== undefined) && update('saved', {address, receipt}, expected);},
    clearRefused() {if (owned && typeof currentRaw === 'string' && write(undefined, currentRaw)) owned = false;},
    clearSaved() {
      const result = read();
      return result.kind === 'empty' || result.kind === 'retained' && result.attempt.kind !== 'original' && result.attempt.state === 'saved' && write(undefined, result.file.raw);
    },
  };
}
