/** @aiPurpose Validate untrusted fixed-share replies and import only explicitly confirmed current discussion writes. */
import {checkCurrentRecord, isFeedbackAddress} from '../../../model/model/index.js';
import type {CurrentDocument, CurrentAnnotation, CurrentRecord} from '../../../model/model/index.js';
import {feedbackShareJson} from '../../../model/model/sharing/index.js';
import type {FeedbackShareFailure, FeedbackShareResult} from '../../../model/model/sharing/index.js';
import {parseShareResponses, SHARE_RESPONSES_LIMITS, isCurrentShareResponseBasis} from '../../../model/model/sharing/responses/index.js';
import type {CurrentShareResponseBasis, ShareResponseResource} from '../../../model/model/sharing/responses/index.js';
import {versionOf} from '../observe.js';
import type {CurrentShareResponses, CurrentShareResponsesDependencies, ShareResponsesInput, ShareResponsesPreview, ShareResponseImportStep, ShareResponsePreviewEntry} from './contracts.js';

class Refusal extends Error {
  constructor(readonly failure: FeedbackShareFailure) {super(failure.message);}
}
const refuse = (message: string, code: FeedbackShareFailure['code'] = 'invalid_input', address?: string): never => {throw new Refusal({code, message, ...(address ? {address} : {})});};
const errorOf = (error: unknown): FeedbackShareFailure => error instanceof Refusal ? error.failure : {code: 'invalid_input', message: error instanceof Error ? error.message : String(error)};
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
function standalone(address: unknown): address is string {return isFeedbackAddress(address) && !address.includes('#') && /\.(?:ya?ml|md|markdown)$/i.test(address);}
const document = (record: CurrentDocument): CurrentDocument => ({address: record.address, metadata: record.metadata, content: record.content});

/** @aiPurpose Compose strict preview and explicit import over independent fixed and current authorities. @aiUsage Compare expectedVersion before dispatch, then append sequentially through the owner's admitted write lane. No method changes handling state or automatically repeats any write. */
export function createCurrentShareResponses(deps: CurrentShareResponsesDependencies): CurrentShareResponses {
  async function preview(original: ShareResponsesInput): Promise<FeedbackShareResult<ShareResponsesPreview>> {
    try {
      const draft = parseShareResponses(original.response);
      if (!isFeedbackAddress(original.share) || original.share.includes('#') || typeof original.author !== 'string' || !original.author.trim() || original.author.length > 512
        || !Array.isArray(original.destinations) || original.destinations.length !== draft.replies.length || !original.destinations.every(standalone)
        || new Set(original.destinations).size !== original.destinations.length) return refuse('Select a manifest, author and one unique standalone response destination per reply.');
      const input = {share: original.share, author: original.author, destinations: [...original.destinations]};
      const fixed = await deps.fixed.read(input.share, draft.shareDigest);
      if (!fixed.ok) return fixed;
      if (fixed.value.digest !== draft.shareDigest) return refuse('Fixed reader returned another manifest digest.', 'conflict', input.share);
      const share = fixed.value.share;
      if (share.source !== deps.source) return refuse('The fixed source differs from the selected current workspace; choose its original workspace.', 'out_of_scope', input.share);
      const inputVersion = await versionOf(draft), entries: ShareResponsePreviewEntry[] = [];
      const assetReads = new Map<string, {availability: 'available' | 'unavailable'; reason?: string}>();
      let previewBytes = new TextEncoder().encode(JSON.stringify(draft)).byteLength;
      for (const [ordinal, reply] of draft.replies.entries()) {
        const member = share.content.members[reply.position];
        if (!member || member.position !== reply.position || member.address !== reply.address || member.read.state !== 'valid'
          || member.read.record.address !== reply.address || member.read.record.metadata.schema !== 'feedback-annotation') return refuse('Reply member position/address is not a readable original fixed annotation.', 'invalid_input', reply.address);
        const destination = input.destinations[ordinal]!;
        if (draft.replies.some(value => value.address === destination) || destination === input.share) return refuse('Response destination cannot replace a selected source or fixed manifest.', 'invalid_input', destination);
        const allowedOwners = new Set([reply.address]);
        for (const discussion of share.content.discussions) if (discussion.owner === reply.address) {
          for (const response of discussion.responses) if (response.state === 'valid' && response.record.metadata.schema === 'feedback-response') allowedOwners.add(response.record.address);
        }
        const resources: ShareResponseResource[] = [];
        for (const index of reply.resources) {
          const resource = share.content.resources[index];
          if (!resource || !allowedOwners.has(resource.owner)) return refuse('Cited resource is absent or belongs to another fixed member/discussion.', 'invalid_input', reply.address);
          if (resource.content.state === 'external') resources.push({index, resource: clone(resource), availability: 'external', reason: 'Original external URI was not fetched.'});
          else if (resource.content.state === 'unavailable') resources.push({index, resource: clone(resource), availability: 'unavailable', reason: resource.content.reason});
          else {
            let availability = assetReads.get(resource.content.asset);
            if (!availability) {
              const bytes = await deps.fixed.readAsset(fixed.value, resource.content.asset);
              availability = bytes.ok ? {availability: 'available'} : {availability: 'unavailable', reason: bytes.error.message};
              assetReads.set(resource.content.asset, availability);
            }
            resources.push({index, resource: clone(resource), ...availability});
          }
        }
        const current = await deps.current.readTarget(reply.address);
        if (!current.ok) return current;
        const checked = checkCurrentRecord(current.value);
        if (!checked.valid || checked.record.metadata.schema !== 'feedback-annotation' || checked.record.address !== reply.address) return refuse('The original current target is unavailable or no longer a valid annotation.', 'invalid_document', reply.address);
        const basis: CurrentShareResponseBasis = {format: 'feedback-share-response-basis/1', share: {address: input.share, digest: fixed.value.digest, version: share.version,
          source: share.source, title: share.title, createdAt: share.createdAt}, member: {position: reply.position, address: reply.address, record: clone(member.read.record) as CurrentRecord<CurrentAnnotation>}, resources, inputVersion};
        if (!isCurrentShareResponseBasis(basis)) return refuse('Retained fixed response basis is invalid or exceeds 2 MiB.', 'limit_exceeded', reply.address);
        const entry: ShareResponsePreviewEntry = {destination, to: reply.address, content: reply.content, current: clone(document(current.value)), basis, resources,
          currentState: feedbackShareJson(document(current.value)) === feedbackShareJson(document(member.read.record)) ? 'unchanged' : 'changed'};
        previewBytes += new TextEncoder().encode(JSON.stringify(entry)).byteLength;
        if (previewBytes > SHARE_RESPONSES_LIMITS.previewBytes) return refuse('External reply preview exceeds 8 MiB.', 'limit_exceeded');
        entries.push(entry);
      }
      const version = await versionOf({share: input.share, draft, author: input.author, entries});
      return {ok: true, value: {version, draft, author: input.author, entries}};
    } catch (error) {return {ok: false, error: errorOf(error)};}
  }
  return {preview,
    async import(original) {
      // Snapshot user-controlled inputs before the first await; no later reread of the response file occurs here.
      let input: typeof original;
      try {input = structuredClone(original);} catch (error) {return {ok: false, effect: 'none', error: errorOf(error), steps: []};}
      if (typeof input.expectedVersion !== 'string' || !/^sha256:[a-f0-9]{64}$/.test(input.expectedVersion)) return {ok: false, effect: 'none', error: {code: 'invalid_input', message: 'Import requires the exact confirmed preview version.'}, steps: []};
      const inspected = await preview(input);
      if (!inspected.ok) return {...inspected, effect: 'none', steps: []};
      const value = inspected.value;
      const steps: ShareResponseImportStep[] = value.entries.map(entry => ({position: entry.basis.member.position, to: entry.to, address: entry.destination, effect: 'not_attempted'}));
      if (value.version !== input.expectedVersion) return {ok: false, effect: 'none', error: {code: 'conflict', message: 'External replies, selected destinations, fixed resources or current targets changed since preview.'}, steps};
      for (const [index, entry] of value.entries.entries()) {
        let result;
        try {result = await deps.current.append({address: entry.destination, to: entry.to, expectedTarget: entry.current, author: value.author, content: entry.content, basis: entry.basis});}
        catch (error) {result = {ok: false as const, effect: 'unknown' as const, error: errorOf(error)};}
        const step = steps[index]!;
        if (!result.ok) {
          step.effect = result.effect; step.error = result.error;
          return {ok: false, effect: result.effect === 'unknown' ? 'unknown' : steps.some(step => step.effect === 'saved') ? 'partial' : 'none', error: result.error, steps};
        }
        step.effect = 'saved';
      }
      return {ok: true, value: {addresses: steps.map(step => step.address), version: value.version}, steps};
    },
  };
}
