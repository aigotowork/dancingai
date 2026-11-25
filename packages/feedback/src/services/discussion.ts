/** @aiPurpose Resolve reply ancestry and allocate root-owned ordering under the current single-writer contract. */
import type {FeedbackReferences} from './ports.js';
import {writeAttempt} from './write-attempt.js';
import type {CurrentDocument, CurrentDocumentReader, CurrentDocumentWriter, CurrentDraft, JsonObject, CurrentResult, CurrentWriteResult} from '../model/model/index.js';

/** @aiPurpose Find a reply's root through actual parent records. @aiUsage Missing, cyclic and inconsistent chains fail before any sequence or body write. */
export async function discussionRoot(reader: CurrentDocumentReader, parent: string, references: Pick<FeedbackReferences, 'reference'>, newAddress?: string, admits?: (address: string) => boolean | Promise<boolean>): Promise<CurrentResult<string>> {
  const result = await walkDiscussion(reader, parent, references, newAddress, admits);
  return result.ok ? {ok: true, value: result.value.address} : result;
}

/** Resolve ancestry from the exact documents supplied by the operation's reader. */
export async function walkDiscussion(reader: CurrentDocumentReader, parent: string, references: Pick<FeedbackReferences, 'reference'>, newAddress?: string, admits?: (address: string) => boolean | Promise<boolean>): Promise<CurrentResult<CurrentDocument>> {
  const seen = new Set<string>(newAddress ? [newAddress] : []), declared: string[] = [];
  let address = parent;
  for (let count = 0; count < 500; count++) {
    if (admits && !await admits(address)) return {ok: false, error: {code: 'out_of_scope', address, message: 'Reply ancestry leaves the admitted discussion scope.'}};
    if (seen.has(address)) return {ok: false, error: {code: 'invalid_input', address, message: 'Reply ancestry contains a cycle.'}};
    seen.add(address);
    const read = await reader.read(address); if (!read.ok) return read;
    if (read.value.address !== address) return {ok: false, error: {code: 'invalid_document', address, message: 'Reply ancestry changed record identity.'}};
    const metadata = read.value.metadata;
    if (metadata.schema === 'feedback-annotation' || metadata.schema === 'feedback-review') {
      if (declared.some(root => root !== address)) return {ok: false, error: {code: 'invalid_input', address, message: 'Reply thread disagrees with its parent ancestry.'}};
      return read;
    }
    if (metadata.schema !== 'feedback-response' || typeof metadata.reply_to !== 'string') return {ok: false, error: {code: 'invalid_input', address, message: 'Reply parent is not a discussion message.'}};
    try {
      if (typeof metadata.thread === 'string') declared.push(references.reference(address, metadata.thread));
      address = references.reference(address, metadata.reply_to);
    } catch (error) {return {ok: false, error: {code: 'invalid_input', address, message: String(error)}};}
  }
  return {ok: false, error: {code: 'invalid_input', address, message: 'Reply ancestry exceeds 500 messages.'}};
}

/** @aiPurpose Share discussion sequence/key allocation between explicit and placed replies. @aiUsage External r-number keys advance the watermark even without sequence; deleting a reply does not rewind next_reply. */
export function nextReplyNumber(metadata: JsonObject): number {
  const stored = Object.hasOwn(metadata, 'next_reply') ? metadata.next_reply : 1;
  if (typeof stored !== 'number' || !Number.isSafeInteger(stored) || stored < 1) throw new Error('Invalid discussion next_reply counter.');
  let next = stored;
  const replies = metadata.replies;
  if (replies && typeof replies === 'object' && !Array.isArray(replies)) for (const [key, value] of Object.entries(replies)) {
    const sequence = value && typeof value === 'object' && !Array.isArray(value) ? (value as JsonObject).sequence : undefined;
    const numbers = [...(/^r[0-9]+$/.test(key) ? [Number(key.slice(1))] : []), ...(sequence === undefined ? [] : [sequence])];
    for (const number of numbers) {
      if (typeof number !== 'number' || !Number.isSafeInteger(number) || number < 0) throw new Error('Invalid discussion reply sequence/key.');
      next = Math.max(next, number + 1);
    }
  }
  if (!Number.isSafeInteger(next) || next >= Number.MAX_SAFE_INTEGER) throw new Error('Discussion sequence is exhausted.');
  return next;
}

/** @aiPurpose Reserve one monotonically increasing root sequence before creating a response. @aiUsage Gaps after failed creates are valid; caller must never replay unknown body writes. */
export async function prepareReply(reader: CurrentDocumentReader, writer: CurrentDocumentWriter, address: string, draft: CurrentDraft, references: FeedbackReferences): Promise<CurrentWriteResult<CurrentDraft>> {
  if (draft.metadata.schema !== 'feedback-response') return {ok: true, value: draft};
  let parent: string;
  try {parent = references.reference(address, draft.metadata.reply_to);} catch (error) {return {ok: false, effect: 'none', error: {code: 'invalid_input', address, message: String(error)}};}
  const root = await discussionRoot(reader, parent, references, address);
  if (!root.ok) return {...root, effect: 'none'};
  try {
    if (draft.metadata.thread && references.reference(address, draft.metadata.thread) !== root.value) return {ok: false, effect: 'none', error: {code: 'invalid_input', address, message: 'Reply belongs to a different discussion.'}};
  } catch (error) {return {ok: false, effect: 'none', error: {code: 'invalid_input', address, message: String(error)}};}
  const owner = await reader.read(root.value); if (!owner.ok) return {...owner, effect: 'none'};
  let next: number;
  try {next = nextReplyNumber(owner.value.metadata);} catch (error) {return {ok: false, effect: 'none', error: {code: 'invalid_document', address: root.value, message: String(error)}};}
  const value: CurrentDraft = {...draft, metadata: {...draft.metadata, reply_to: parent, thread: root.value, sequence: next}};
  const reserved = await writeAttempt(root.value, () => writer.update(root.value, {metadata: {set: {next_reply: next + 1}}}));
  if (!reserved.ok) return reserved;
  return {ok: true, value};
}
