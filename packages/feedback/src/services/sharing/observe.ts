/** @aiPurpose Capture an ordered feedback selection, scoped discussion and canonical attachment bytes without source mutations. */
import type {CurrentReviewSelection} from '../../model/model/reviews/index.js';
import {feedbackShareJson} from '../../model/model/sharing/index.js';
import type {FixedFeedbackAsset, FixedFeedbackContent, FixedFeedbackRead, FixedFeedbackResource} from '../../model/model/sharing/index.js';
import type {CurrentRecord, JsonObject} from '../../model/model/index.js';
import type {CurrentQueryResponse} from '../contracts.js';
import type {CurrentFeedbackSharingSource, CurrentFeedbackSharingLimits} from './contracts.js';

export const jsonCopy = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
export async function versionOf(value: unknown): Promise<string> {
  const bytes = typeof value === 'string' ? new TextEncoder().encode(value) : value instanceof Uint8Array ? value : new TextEncoder().encode(feedbackShareJson(value));
  const hash = await globalThis.crypto.subtle.digest('SHA-256', new Uint8Array(bytes));
  return `sha256:${Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('')}`;
}
export class ObservationError extends Error {
  constructor(readonly code: 'invalid_input' | 'limit_exceeded', message: string) {super(message);}
}
export function sharingLimits(input: CurrentFeedbackSharingLimits = {}) {
  const result = {members: 200, repliesPerOwner: 200, resourceLinks: 1000, resourceBytes: 8 * 1024 * 1024, totalAssetBytes: 32 * 1024 * 1024, contentBytes: 8 * 1024 * 1024, ...input};
  if (Object.values(result).some(value => !Number.isSafeInteger(value) || value < 1)) throw new ObservationError('invalid_input', 'Sharing limits must be positive safe integers.');
  return result;
}
function evidence<T>(result: CurrentQueryResponse<T>): JsonObject {
  if ('error' in result) return jsonCopy(result) as unknown as JsonObject;
  const {items: _items, embeddedResponses: _embedded, ...rest} = result;
  return jsonCopy(rest) as unknown as JsonObject;
}
function complete<T>(result: CurrentQueryResponse<T>): boolean {
  return !('error' in result) && result.coverage.complete && !result.coverage.truncated && ['valid', 'unchecked'].includes(result.relations.validity);
}
function unavailable(address: string, reason: string): FixedFeedbackRead {return {state: 'unavailable', address, reason};}

export async function observeFeedback(source: CurrentFeedbackSharingSource, selected: CurrentReviewSelection, limits: ReturnType<typeof sharingLimits>) {
  const selection = jsonCopy(selected);
  if (!selection || !['review', 'addresses'].includes(selection.kind)
    || (selection.kind === 'review' ? typeof selection.address !== 'string' || !selection.address.trim()
      : !Array.isArray(selection.addresses) || !selection.addresses.length || selection.addresses.some(address => typeof address !== 'string' || !address.trim()))) {
    throw new ObservationError('invalid_input', 'Select a review or a nonempty ordered list of feedback addresses.');
  }
  const content: FixedFeedbackContent = {selection, members: [], discussions: [], resources: [], coverage: {complete: true, observation: 'sequential', targets: 'references-only', gaps: []}};
  let textBytes = 0;
  function reserve(value: unknown) {
    textBytes += new TextEncoder().encode(JSON.stringify(value)).byteLength;
    if (textBytes > limits.contentBytes) throw new ObservationError('limit_exceeded', 'Captured text and observation evidence exceed the configured bound.');
  }
  reserve(selection);
  const gap = (kind: FixedFeedbackContent['coverage']['gaps'][number]['kind'], address: string, reason: string) => {
    const value = {kind, address, reason}; reserve(value); content.coverage.gaps.push(value); content.coverage.complete = false;
  };
  const observed = new Map<string, FixedFeedbackRead>(), assets = new Map<string, FixedFeedbackAsset>();
  const resourceVersions = new Map<string, string>();
  let totalBytes = 0;
  async function read(address: string): Promise<FixedFeedbackRead> {
    const result = await source.queries.read(address);
    if ('error' in result) return unavailable(address, result.error.message);
    const value = result.items[0];
    return value ? jsonCopy(value) : unavailable(address, 'The selected read returned no record.');
  }
  async function remember(address: string) {
    const previous = observed.get(address);
    if (previous) return previous;
    const value = await read(address); observed.set(address, value); return value;
  }
  let refs: string[], reviewAddress: string | undefined;
  if (selection.kind === 'review') {
    const review = await remember(selection.address);
    if (review.state !== 'valid' || review.record.metadata.schema !== 'feedback-review') throw new ObservationError('invalid_input', 'Review selection requires a readable valid current Review.');
    reserve(review); content.review = review; reviewAddress = review.record.address; refs = [...review.record.metadata.members];
  } else refs = [...selection.addresses];
  if (refs.length > limits.members) throw new ObservationError('limit_exceeded', 'Selected members exceed the configured bound; no slots were silently dropped.');
  for (const [position, ref] of refs.entries()) {
    let address: string;
    try {address = reviewAddress ? source.resolveReference(reviewAddress, ref) : ref;}
    catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      const member = {position, ref, read: unavailable(ref, reason)}; reserve(member); content.members.push(member); gap('member', ref, reason); continue;
    }
    const value = await remember(address);
    const member = {position, ref, address: value.state === 'valid' ? value.record.address : address, read: value}; reserve(member); content.members.push(member);
    if (value.state !== 'valid' || value.record.metadata.schema !== 'feedback-annotation') gap('member', address, value.state === 'unavailable' ? value.reason : 'Selected member is not a valid annotation.');
  }
  const owners = new Map<string, CurrentRecord>();
  if (content.review?.state === 'valid') owners.set(content.review.record.address, content.review.record);
  for (const member of content.members) if (member.read.state === 'valid' && member.read.record.metadata.schema === 'feedback-annotation') owners.set(member.read.record.address, member.read.record);
  // Each root discussion includes its threaded replies through the canonical current query.
  for (const owner of [...owners.keys()]) {
    const result = await source.queries.responses(owner, {limit: limits.repliesPerOwner});
    const isComplete = complete(result);
    const responses: FixedFeedbackRead[] = 'error' in result ? [] : result.items.map(item => jsonCopy(item.read));
    const discussion = {owner, responses, complete: isComplete, evidence: evidence(result)}; reserve(discussion); content.discussions.push(discussion);
    if (!isComplete) gap('discussion', owner, 'Reply discovery was unavailable, incomplete or bounded; consult retained query evidence.');
    for (const response of responses) {
      const address = response.state === 'valid' ? response.record.address : response.state === 'invalid' ? response.document.address : response.address;
      const prior = observed.get(address);
      if (prior && feedbackShareJson(prior) !== feedbackShareJson(response)) gap('changed_source', address, 'The same record differed between observations.');
      else observed.set(address, response);
      if (response.state === 'valid' && response.record.metadata.schema === 'feedback-response') owners.set(address, response.record);
      else gap('discussion', address, 'A discovered reply was not a readable valid response.');
    }
  }
  for (const record of owners.values()) {
    const refs = record.metadata.schema === 'feedback-annotation' ? record.metadata.resources ?? [] : record.metadata.schema === 'feedback-response' ? record.metadata.outputs ?? [] : [];
    for (const ref of refs) {
      if (content.resources.length >= limits.resourceLinks) throw new ObservationError('limit_exceeded', 'Selected resource relationships exceed the configured bound.');
      const resource: FixedFeedbackResource = {owner: record.address, ref, content: {state: 'unavailable', reason: 'Resource not read.'}};
      content.resources.push(resource);
      try {
        const address = source.resolveReference(record.address, ref); resource.address = address;
        const value = await source.resources.readResource(address, {maxBytes: limits.resourceBytes});
        if (!value.ok) {resource.content = {state: 'unavailable', reason: value.error.message}; gap('resource', address, value.error.message); continue;}
        resource.record = jsonCopy(value.value.resource.record);
        // Preserve the descriptor returned with these bytes, never a later live descriptor.
        const descriptorRead: FixedFeedbackRead = {state: 'valid', record: resource.record};
        if (!observed.has(address)) observed.set(address, descriptorRead);
        if (value.value.state === 'external') {resource.content = {state: 'external', uri: value.value.uri}; gap('resource', address, 'External URI retained without fetching bytes.'); continue;}
        const bytes = new Uint8Array(value.value.bytes), digest = await versionOf(bytes);
        if (!assets.has(digest)) {
          if (totalBytes + bytes.byteLength > limits.totalAssetBytes) {resource.content = {state: 'unavailable', reason: 'Total copied attachment byte bound exceeded.'}; gap('resource', address, resource.content.reason); continue;}
          totalBytes += bytes.byteLength; assets.set(digest, {id: digest, bytes});
        }
        resource.content = {state: 'copied', asset: digest, digest, byteLength: bytes.byteLength};
        const earlier = resourceVersions.get(address);
        if (earlier && earlier !== digest) gap('changed_source', address, 'The same resource yielded different bytes during sampling; each copied observation retains its own digest.');
        resourceVersions.set(address, digest);
      } catch (error) {
        if (error instanceof ObservationError) throw error;
        const reason = error instanceof Error ? error.message : String(error);
        resource.content = {state: 'unavailable', reason}; gap('resource', resource.address ?? ref, reason);
      } finally {reserve(resource);}
    }
  }
  // Recheck observed records to report known churn; this does not claim locks or atomicity.
  for (const [address, before] of observed) {
    const after = await read(address);
    const withoutFingerprint = (value: FixedFeedbackRead) => {const copy = {...value}; if ('fingerprint' in copy) delete copy.fingerprint; return copy;};
    if (feedbackShareJson(withoutFingerprint(before)) !== feedbackShareJson(withoutFingerprint(after))) gap('changed_source', address, 'Source changed while sampling; the retained earlier observation is still readable.');
  }
  const normalized = jsonCopy(content);
  if (new TextEncoder().encode(feedbackShareJson(normalized)).byteLength > limits.contentBytes) throw new ObservationError('limit_exceeded', 'Captured text and observation evidence exceed the configured bound.');
  return {content: normalized, assets: [...assets.values()]};
}
