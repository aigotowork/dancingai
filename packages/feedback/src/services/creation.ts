/** @aiPurpose Create annotations and replies using common rules and borrowed address policies. */
import {checkCurrentRecord} from '../model/model/index.js';
import type {CurrentCollectionWriter, CurrentDocumentReader, CurrentDocumentWriter, CurrentWriteResult, JsonObject} from '../model/model/index.js';
import type {FeedbackReferences, FeedbackPlacement} from './ports.js';
import type {CurrentFeedbackService} from './contracts.js';
import type {CurrentFileAnnotationInput, CurrentFileReplyInput} from './creation-contracts.js';
import {discussionRoot, nextReplyNumber, prepareReply} from './discussion.js';
import {checkResourceReferences} from './resources.js';
import {writeAttempt} from './write-attempt.js';

const failed = (error: unknown, address?: string): CurrentWriteResult<{address: string}> => ({ok: false, effect: 'none', error: {code: 'invalid_input', message: error instanceof Error ? error.message : String(error), ...(address ? {address} : {})}});

/** @aiPurpose Compose creation commands from the same borrowed service and storage ports. @aiUsage The caller serializes the complete use case and supplies an unqueued service; address placement alone has no persistence effect. */
export function composeFeedbackCreation(dependencies: {reader: CurrentDocumentReader; writer: CurrentDocumentWriter; collections?: CurrentCollectionWriter; service: CurrentFeedbackService; references: FeedbackReferences; placement: FeedbackPlacement}) {
  const {reader, writer, collections, service, references, placement} = dependencies;
  const durable = (address: string, ref: string, directory = false) => references.authored(address, references.reference(address, ref, directory));
  return {
    async createAnnotation(input: CurrentFileAnnotationInput): Promise<CurrentWriteResult<{address: string}>> {
      let address: string | undefined;
      try {
        address = placement.annotation(input);
        const original = input.draft.metadata;
        const draft = {...input.draft, metadata: {...original, created_at: original.created_at ?? new Date().toISOString(),
          target: {...original.target, ref: durable(address, original.target.ref, original.target.kind === 'directory')},
          ...(original.resources ? {resources: original.resources.map(ref => durable(address!, ref))} : {}),
          ...(original.related ? {related: original.related.map(ref => durable(address!, ref))} : {}),
        }};
        const checked = checkCurrentRecord({...draft, address});
        if (draft.metadata.schema !== 'feedback-annotation' || !checked.valid) return failed('Expected a valid Annotation draft.', address);
        const attachments = await checkResourceReferences(reader, address, draft.metadata.resources, references);
        if (!attachments.ok) return {...attachments, effect: 'none'};
        const collection = placement.collection(address);
        if (collection !== undefined && !collections) return failed('Placement requires a collection writer.', address);
        const destination = address;
        return collection !== undefined
          ? writeAttempt(collection, () => collections!.createAnnotation(collection, draft))
          : writeAttempt(destination, () => service.create(destination, draft));
      } catch (error) {return failed(error, address);}
    },
    async createReply(input: CurrentFileReplyInput): Promise<CurrentWriteResult<{address: string}>> {
      let address: string | undefined;
      try {
        const root = await discussionRoot(reader, input.to, references);
        if (!root.ok) return {...root, effect: 'none'};
        const owner = await reader.read(root.value);
        if (!owner.ok) return {...owner, effect: 'none'};
        const sequence = nextReplyNumber(owner.value.metadata);
        address = placement.reply(root.value, sequence, input);
        const {to, content, format: _format, name: _name, ...metadata} = input;
        const draft = {metadata: {...metadata, ...(input.outputs ? {outputs: input.outputs.map(ref => durable(address!, ref))} : {}), schema: 'feedback-response' as const, reply_to: to}, content};
        const checked = checkCurrentRecord({...draft, address});
        if (!checked.valid) return failed('Expected a valid Response draft.', address);
        const attachments = await checkResourceReferences(reader, address, /\S/.test(content) ? undefined : draft.metadata.outputs, references);
        if (!attachments.ok) return {...attachments, effect: 'none'};
        // Resolve all fallible authored values before the root reservation has an effect.
        const persisted = {reply_to: durable(address, input.to), thread: durable(address, root.value), created_at: draft.metadata.created_at ?? new Date().toISOString()};
        const prepared = await prepareReply(reader, writer, address, draft, references);
        if (!prepared.ok) return prepared;
        const destination = address;
        return writeAttempt(destination, () => writer.create({address: destination, content, metadata: {...prepared.value.metadata, ...persisted} as JsonObject}));
      } catch (error) {return failed(error, address);}
    },
  };
}
