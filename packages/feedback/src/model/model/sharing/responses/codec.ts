/** @aiPurpose Parse bounded external reply values and interpret persisted fixed provenance without executing suggested actions. */
import {checkCurrentRecord, isFeedbackAddress} from '../../validation.js';
import type {CurrentDocument} from '../../records.js';
import type {CurrentShareResponseBasis, CurrentShareResponseRead, CurrentShareResponseRecord, ShareResponsesDraft} from './contracts.js';

const digest = (value: unknown): value is string => typeof value === 'string' && /^sha256:[a-f0-9]{64}$/.test(value);
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const text = (value: unknown): value is string => typeof value === 'string' && !!value.trim();
const index = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;
function exact(value: unknown, keys: string[]): Record<string, unknown> {
  if (!object(value) || Object.keys(value).some(key => !keys.includes(key)) || keys.some(key => !(key in value))) throw new TypeError(`Expected exactly: ${keys.join(', ')}.`);
  return value;
}
function utf8Length(value: string) {
  let count = 0;
  for (const char of value) {const code = char.codePointAt(0)!; count += code <= 0x7f ? 1 : code <= 0x7ff ? 2 : code <= 0xffff ? 3 : 4;}
  return count;
}
/** @aiPurpose Bound an external reply document and retained original basis. @aiUsage Limits count UTF-8 JSON bytes; callers reading files must bound raw input before JSON.parse. */
export const SHARE_RESPONSES_LIMITS = Object.freeze({inputBytes: 1024 * 1024, replies: 50, resourcesPerReply: 100, basisBytes: 2 * 1024 * 1024, previewBytes: 8 * 1024 * 1024});
/** @aiPurpose Parse a strict external text-only reply document. @aiUsage Throws TypeError for unknown fields, duplicate members/addresses/resource indexes or malformed paths/digests; no external field grants author, write destination, action or status authority. */
export function parseShareResponses(input: unknown): ShareResponsesDraft {
  const root = exact(input, ['format', 'shareDigest', 'replies']);
  if (root.format !== 'feedback-share-responses/1' || !digest(root.shareDigest) || !Array.isArray(root.replies) || !root.replies.length || root.replies.length > SHARE_RESPONSES_LIMITS.replies) throw new TypeError('Expected a fixed digest and 1–50 replies.');
  const positions = new Set<number>(), addresses = new Set<string>();
  const replies = root.replies.map(value => {
    const item = exact(value, ['position', 'address', 'content', 'resources']);
    if (!index(item.position) || !isFeedbackAddress(item.address) || !text(item.content) || item.content.length > SHARE_RESPONSES_LIMITS.inputBytes
      || !Array.isArray(item.resources) || item.resources.length > SHARE_RESPONSES_LIMITS.resourcesPerReply || !item.resources.every(index)) throw new TypeError('Invalid external reply member, content or resources.');
    if (positions.has(item.position) || addresses.has(item.address) || new Set(item.resources).size !== item.resources.length) throw new TypeError('Duplicate reply member/address or resource index.');
    positions.add(item.position); addresses.add(item.address);
    return {position: item.position, address: item.address, content: item.content, resources: [...item.resources] as number[]};
  });
  const result: ShareResponsesDraft = {format: root.format, shareDigest: root.shareDigest, replies};
  if (utf8Length(JSON.stringify(result)) > SHARE_RESPONSES_LIMITS.inputBytes) throw new TypeError('External reply JSON exceeds 1 MiB.');
  return result;
}
/** @aiPurpose Decode a bounded UTF-8 reply document already supplied as text. @aiUsage Hosts bound file bytes before decoding; this browser-safe codec performs no filesystem or network access. */
export function decodeShareResponses(text: string): ShareResponsesDraft {
  if (typeof text !== 'string' || text.length > SHARE_RESPONSES_LIMITS.inputBytes || utf8Length(text) > SHARE_RESPONSES_LIMITS.inputBytes) throw new TypeError('External reply JSON exceeds 1 MiB.');
  return parseShareResponses(JSON.parse(text));
}
/** @aiPurpose Validate saved fixed basis independently of the original external reply file. @aiUsage Structural validity does not authenticate a writer or prove the copied asset still exists. */
export function isCurrentShareResponseBasis(value: unknown): value is CurrentShareResponseBasis {
  try {
    if (!object(value) || value.format !== 'feedback-share-response-basis/1' || !digest(value.inputVersion) || !object(value.share) || !object(value.member)
      || !Array.isArray(value.resources) || value.resources.length > SHARE_RESPONSES_LIMITS.resourcesPerReply) return false;
    const {share, member} = value;
    if (!isFeedbackAddress(share.address) || share.address.includes('#') || !digest(share.digest) || !digest(share.version) || !text(share.source) || !text(share.title)
      || !text(share.createdAt) || !Number.isFinite(Date.parse(share.createdAt)) || !index(member.position) || !isFeedbackAddress(member.address)
      || !object(member.record) || member.record.address !== member.address) return false;
    const checked = checkCurrentRecord(member.record as CurrentDocument);
    if (!checked.valid || checked.record.metadata.schema !== 'feedback-annotation') return false;
    const seen = new Set<number>();
    for (const selected of value.resources) {
      if (!object(selected) || !index(selected.index) || seen.has(selected.index) || !object(selected.resource) || !['available', 'external', 'unavailable'].includes(String(selected.availability))
        || (selected.reason !== undefined && typeof selected.reason !== 'string')) return false;
      seen.add(selected.index);
      const resource = selected.resource;
      if (!isFeedbackAddress(resource.owner) || !text(resource.ref) || !object(resource.content)) return false;
      if (resource.address !== undefined && !isFeedbackAddress(resource.address)) return false;
      if (resource.record !== undefined) {
        if (!object(resource.record)) return false;
        const checked = checkCurrentRecord(resource.record as CurrentDocument);
        if (!checked.valid || checked.record.metadata.schema !== 'feedback-resource') return false;
      }
      const content = resource.content;
      if (content.state === 'copied') {
        if (!digest(content.asset) || content.asset !== content.digest || !index(content.byteLength) || !resource.record || selected.availability === 'external') return false;
      } else if (content.state === 'external') {if (!text(content.uri) || selected.availability !== 'external') return false;}
      else if (content.state === 'unavailable') {if (typeof content.reason !== 'string' || selected.availability !== 'unavailable') return false;}
      else return false;
    }
    return utf8Length(JSON.stringify(value)) <= SHARE_RESPONSES_LIMITS.basisBytes;
  } catch {return false;}
}
/** @aiPurpose Interpret ordinary versus imported replies while retaining malformed externally edited provenance. @aiUsage Never treat text or share_response as a handling decision or current status. */
export function readCurrentShareResponse(document: CurrentDocument): CurrentShareResponseRead {
  if (document.metadata.share_response === undefined) return {kind: 'ordinary', document};
  const basis = document.metadata.share_response;
  const checked = checkCurrentRecord(document);
  if (!checked.valid || checked.record.metadata.schema !== 'feedback-response' || !text(document.metadata.author) || !isCurrentShareResponseBasis(basis)
    || document.metadata.reply_to !== basis.member.address || document.metadata.thread !== basis.member.address) return {kind: 'invalid', document, reason: 'Invalid fixed-share response provenance or original discussion target.'};
  return {kind: 'shared-response', record: checked.record as CurrentShareResponseRecord};
}
