/** One conversation capability and durable original-request journal for both storage bindings. */
import {checkCurrentRecord, FeedbackConversation, FeedbackSubmission} from '../model/model/index.js';
import type {CurrentDocument, CurrentDocumentReader, CurrentDocumentWriter, CurrentBytesStore, CurrentFailure, CurrentResult, CurrentRecord, FeedbackConversationSubmit, FeedbackConversationReply, FeedbackConversationLookup, FeedbackConversationSubmission, FeedbackConversationStep, JsonObject} from '../model/model/index.js';
import {conversationSubmitSchema, conversationReplySchema, conversationSubmissionSchema} from '../contract/schemas/conversations.js';
import type {FeedbackConversations, FeedbackConversationOptions, FeedbackConversationSummary} from './conversation-contracts.js';
import type {FeedbackPaths} from './facade-contracts.js';
import type {FeedbackPlacement, FeedbackReferences} from './ports.js';
import type {CurrentFeedbackQueries} from './contracts.js';
import type {CurrentDirectoryQuery} from './creation-contracts.js';
import {composeFeedbackRecords} from './records.js';
import {checkResourceReferences} from './resources.js';
import {fingerprint, hashBytes} from './importing/model.js';
import {writeAttempt} from './write-attempt.js';
import {compactAddressKey} from './address-key.js';
import {discussionRoot, nextReplyNumber} from './discussion.js';

type Dependencies = {reader: CurrentDocumentReader; writer: CurrentDocumentWriter; bytes: CurrentBytesStore; references: FeedbackReferences; placement: FeedbackPlacement;
  paths: Pick<FeedbackPaths, 'place'>; queries: CurrentFeedbackQueries;
  listDirectory(input: CurrentDirectoryQuery): ReturnType<FeedbackConversations['list']>};
type Action = {step: FeedbackConversationStep; document?: CurrentDocument; bytes?: Uint8Array; patch?: JsonObject; basis?: CurrentDocument};
const issue = (message: string, code: CurrentFailure['code'] = 'invalid_input', address?: string): CurrentFailure => ({code, message, ...(address ? {address} : {})});
const failed = <T>(error: CurrentFailure): CurrentResult<T> => ({ok: false, error});
const json = (value: unknown): JsonObject => JSON.parse(JSON.stringify(value));

/** The composition owner serializes each complete mutation in its original write lane. No retry, rollback or multi-record transaction is invented. */
export function composeFeedbackConversations(deps: Dependencies): FeedbackConversations {
  const {references} = deps;
  const place = (directory: string, name: string) => deps.paths.place({directory, name});
  const requestAddress = async (input: FeedbackConversationLookup) => place(input.directory, 'request-' + (await fingerprint(input.requestId)).slice(7));
  function ports(options: FeedbackConversationOptions = {}) {
    const reader: CurrentDocumentReader = {async read(address) {try {await options.admit?.({kind: 'read', address}); return await deps.reader.read(address);} catch (cause) {return failed(issue(String(cause), 'out_of_scope', address));}}};
    const writer: CurrentDocumentWriter = {
      async create(document) {try {await options.admit?.({kind: 'create', address: document.address, document});} catch (cause) {return {...failed<never>(issue(String(cause), 'out_of_scope', document.address)), effect: 'none' as const};} return writeAttempt(document.address, () => deps.writer.create(document));},
      async update(address, patch) {try {
        const before = await reader.read(address); if (!before.ok) return {...before, effect: 'none' as const};
        const document = {...before.value, metadata: {...before.value.metadata, ...patch.metadata?.set}, ...(patch.content !== undefined ? {content: patch.content} : {})};
        await options.admit?.({kind: 'update', address, document});
      } catch (cause) {return {...failed<never>(issue(String(cause), 'out_of_scope', address)), effect: 'none' as const};} return writeAttempt(address, () => deps.writer.update(address, patch));},
      remove: address => deps.writer.remove(address),
    };
    return {reader, writer, service: composeFeedbackRecords({reader, writer, queries: deps.queries, references})};
  }
  async function lookup(input: FeedbackConversationLookup, options?: FeedbackConversationOptions): ReturnType<FeedbackConversations['lookup']> {
    try {
      const address = await requestAddress(input), read = await ports(options).reader.read(address);
      if (!read.ok) return read;
      const record = checkCurrentRecord(read.value);
      if (!record.valid || record.record.metadata.submission_format !== 'feedback-submission/1' || options?.accepts && !await options.accepts(record.record)) return failed(issue('Request journal is unavailable in this scope.', 'out_of_scope', address));
      const parsed = conversationSubmissionSchema.safeParse(record.record.metadata.submission);
      if (!parsed.success) return failed(issue('Invalid original request journal.', 'invalid_document', address));
      return {ok: true, value: new FeedbackSubmission(parsed.data).observation()};
    } catch (cause) {return failed(issue(String(cause)));}
  }
  async function execute(input: FeedbackConversationSubmit | FeedbackConversationReply, mode: 'submit' | 'reply', options?: FeedbackConversationOptions): ReturnType<FeedbackConversations['submit']> {
    const {reader, writer, service} = ports(options);
    let receipt: FeedbackConversationSubmission | undefined;
    let submission: FeedbackSubmission | undefined;
    let journal: CurrentDocument | undefined;
    let attempted: FeedbackConversationStep | undefined;
    let claimed = false;
    try {
      const parsed = mode === 'submit' ? conversationSubmitSchema.parse(input) : conversationReplySchema.parse(input);
      if (new TextEncoder().encode(JSON.stringify(parsed)).byteLength > 32 * 1024 * 1024) throw new Error('Complete submission exceeds 32MiB encoded input budget.');
      const signature = await fingerprint({mode, input: parsed}), address = await requestAddress(parsed);
      const seen = await reader.read(address);
      if (seen.ok) {
        const old = await lookup(parsed, options);
        if (!old.ok) return old;
        return old.value.signature === signature ? old : failed(issue('Request ID already belongs to different content.', 'already_exists', address));
      }
      if (seen.error.code !== 'not_found') return seen;
      const actions: Action[] = [], now = new Date().toISOString();
      const ids = new Set<string>(), targets = new Set<string>();
      const prefixes = {annotation:'anno', conversation:'conv', response:'resp'} as const;
      const destination = async (kind: keyof typeof prefixes, id: string) => place(input.directory, prefixes[kind] + '-' + (await compactAddressKey([input.requestId, id])).slice(-8));
      async function attachments(owner: string, rows: {name: string; mediaType: string; bytes: number[]; source?: JsonObject}[] | undefined, id: string) {
        const refs: string[] = [];
        for (const [index, row] of (rows ?? []).entries()) {
          const bytes = Uint8Array.from(row.bytes), key = await compactAddressKey([input.requestId, id, index]);
          const placed = deps.placement.resource({directory: input.directory, name: row.name, mediaType: row.mediaType, bytes}, key);
          const resource: CurrentDocument = {address: placed.address, content: '', metadata: {schema: 'feedback-resource', name: row.name, mediaType: row.mediaType,
            created_at: now, byteLength: bytes.byteLength, digest: await hashBytes(bytes), ...(row.source ? {source: row.source} : {}),
            location: {[placed.kind === 'blob' ? 'blob' : 'file']: references.authored(placed.address, placed.file)}}};
          if (!checkCurrentRecord(resource).valid) throw new Error('Invalid attachment metadata.');
          actions.push({step: {kind: 'bytes', id: id + '/attachment/' + index, address: placed.file, effect: 'none'}, bytes},
            {step: {kind: 'resource', id: id + '/attachment/' + index, address: placed.address, effect: 'none'}, document: resource});
          refs.push(references.authored(owner, placed.address));
        }
        return refs;
      }
      if (mode === 'submit') {
        const batch = parsed as FeedbackConversationSubmit;
        let comments = 0;
        for (const row of batch.conversations) {
          if (ids.has(row.id)) throw new Error('Duplicate conversation ID in request.');
          ids.add(row.id);
          const reviewAddress = row.address ?? await destination('conversation', row.id);
          if (targets.has(reviewAddress)) throw new Error('Duplicate conversation destination in request.');
          targets.add(reviewAddress);
          let review: CurrentDocument | undefined;
          if (row.address) {
            const existing = await reader.read(row.address); if (!existing.ok) return existing;
            const checked = checkCurrentRecord(existing.value);
            if (!checked.valid || checked.record.metadata.schema !== 'feedback-review') return failed(issue('Append requires a valid Review.', 'invalid_document', row.address));
            if (options?.accepts && !await options.accepts(checked.record)) return failed(issue('Conversation is outside this scope.', 'out_of_scope', row.address));
            review = existing.value;
          }
          const members: string[] = [];
          const memberIds = new Set<string>();
          for (const item of row.annotations) {
            if (++comments > 100) throw new Error('At most 100 comments per submission.');
            if (memberIds.has(item.id)) throw new Error('Duplicate comment ID in conversation.');
            memberIds.add(item.id);
            const id = row.id + '/' + item.id, annotationAddress = await destination('annotation', JSON.stringify([row.id, item.id]));
            const draft = item.draft, original = draft.metadata;
            // Input refs are canonical binding addresses, persisted refs retain their owner basis.
            const metadata = {...original, created_at: original.created_at ?? now,
              target: {...original.target, ref: references.authored(annotationAddress, original.target.ref)},
              ...(original.related ? {related: original.related.map(ref => references.authored(annotationAddress, ref))} : {}),
              resources: [...(original.resources ?? []).map(ref => references.authored(annotationAddress, ref)), ...await attachments(annotationAddress, item.attachments, id)]};
            const document: CurrentDocument = {address: annotationAddress, content: draft.content, metadata: json(metadata)};
            const checked = checkCurrentRecord(document); if (!checked.valid) return failed({...issue('Invalid Annotation.', 'invalid_input', annotationAddress), diagnostics: checked.diagnostics});
            const resources = await checkResourceReferences(reader, annotationAddress, (original.resources ?? []).map(ref => references.authored(annotationAddress, ref)), references);
            if (!resources.ok) return resources;
            actions.push({step: {kind: 'annotation', id, address: annotationAddress, effect: 'none'}, document});
            members.push(references.authored(reviewAddress, annotationAddress));
          }
          const metadata: JsonObject = {...row.metadata, schema: 'feedback-review', conversation: {format: 'feedback-conversation/1'},
            ...(row.title ? {title: row.title} : {}), members};
          if (review) {
            const appended = new FeedbackConversation(review).append(members);
            if (!appended.ok) return appended;
            members.splice(0, members.length, ...appended.value.snapshot().metadata.members);
          }
          actions.push({step: {kind: 'conversation', id: row.id, address: reviewAddress, effect: 'none'}, ...(review ? {patch: {members}, basis: review} :
            {document: {address: reviewAddress, content: '', metadata: {...metadata, created_at: now}}})});
        }
      } else {
        const row = parsed as FeedbackConversationReply, replyAddress = await destination('response', 'reply');
        const {requestId: _id, directory: _directory, to, content, attachments: material, metadata: extension, ...common} = row;
        const root = await discussionRoot(reader, to, references); if (!root.ok) return root;
        const original = await reader.read(root.value); if (!original.ok) return original;
        const sequence = nextReplyNumber(original.value.metadata);
        const outputs = [...(row.outputs ?? []).map(ref => references.authored(replyAddress, ref)), ...await attachments(replyAddress, material, 'reply')];
        const document: CurrentDocument = {address: replyAddress, content, metadata: json({...extension, ...common, schema: 'feedback-response', created_at: row.created_at ?? now,
          reply_to: references.authored(replyAddress, to), thread: references.authored(replyAddress, root.value), sequence, outputs})};
        if (!checkCurrentRecord(document).valid) throw new Error('Invalid Response.');
        const resources = await checkResourceReferences(reader, replyAddress, (row.outputs ?? []).map(ref => references.authored(replyAddress, ref)), references);
        if (!resources.ok) return resources;
        actions.push({step: {kind: 'sequence', id: 'reply-sequence', address: root.value, effect: 'none'}, patch: {next_reply: sequence + 1}, basis: original.value},
          {step: {kind: 'reply', id: 'reply', address: replyAddress, effect: 'none'}, document});
      }
      submission = FeedbackSubmission.claim({requestId: input.requestId, address, signature, steps: actions.map(action => action.step), ...(input.metadata ? {metadata: input.metadata} : {})});
      receipt = submission.snapshot();
      journal = {address, content: '', metadata: {...input.metadata, schema: 'feedback-resource', location: {uri: 'urn:dancingai:feedback:submission:' + signature.slice(7)},
        submission_format: 'feedback-submission/1', submission: json(receipt), created_at: now}};
      const claim = await writer.create(journal);
      if (!claim.ok) {
        if (claim.error.code === 'already_exists') {
          const previous = await lookup(input, options);
          return previous.ok && previous.value.signature === signature ? previous : failed(claim.error);
        }
        return claim.effect === 'unknown' ? {ok: true, value: {...receipt, state: 'unknown', error: claim.error}} : failed(claim.error);
      }
      claimed = true;
      const persist = async () => writer.update(address, {metadata: {set: {submission: json(receipt)}}});
      for (const [index, action] of actions.entries()) {
        // Write-ahead uncertainty: restart can never mistake an interrupted dispatch for permission to resend.
        submission.arm(index); receipt = submission.snapshot(); attempted = receipt.steps[index];
        const armed = await persist();
        if (!armed.ok) {submission.journalFailed(armed.error); return {ok: true, value: submission.snapshot()};}
        const result = action.bytes ? await (async () => {
          try {await options?.admit?.({kind: 'bytes', address: action.step.address});} catch (cause) {return {ok: false as const, effect: 'none' as const, error: issue(String(cause), 'out_of_scope', action.step.address)};}
          return writeAttempt(action.step.address, () => deps.bytes.createBytes(action.step.address, action.bytes!, 8 * 1024 * 1024));
        })() : action.patch ? await (async () => {
          const current = await reader.read(action.step.address);
          if (!current.ok) return {...current, effect: 'none' as const};
          if (action.basis && await fingerprint(current.value) !== await fingerprint(action.basis)) return {ok: false as const, effect: 'none' as const,
            error: issue('Original membership or reply basis changed before writing.', 'invalid_document', action.step.address)};
          return writer.update(action.step.address, {metadata: {set: action.patch}});
        })() : await (async () => {
          const checked = checkCurrentRecord(action.document!);
          if (!checked.valid) return {ok: false as const, effect: 'none' as const, error: issue('Prepared record became invalid.', 'invalid_document', action.step.address)};
          return action.step.kind === 'reply' ? writer.create(checked.record) : service.create(action.step.address, checked.record);
        })();
        submission.record(index, result.ok ? {effect: 'saved'} : {effect: result.effect, error: result.error});
        receipt = submission.snapshot();
        attempted = undefined;
        const recorded = await persist();
        if (!recorded.ok) {submission.journalFailed(recorded.error); return {ok: true, value: submission.snapshot()};}
        if (!result.ok) return {ok: true, value: receipt};
      }
      submission.complete(); receipt = submission.snapshot();
      const saved = await persist();
      if (!saved.ok) {submission.journalFailed(saved.error); receipt = submission.snapshot();}
      return {ok: true, value: receipt};
    } catch (cause) {
      const error = issue(String(cause), attempted ? 'io_error' : 'invalid_input', attempted?.address);
      if (!claimed || !receipt || !journal || !submission) return failed(error);
      submission.interrupt(error); receipt = submission.snapshot();
      await writer.update(journal.address, {metadata: {set: {submission: json(receipt)}}}).catch(() => undefined);
      return {ok: true, value: receipt};
    }
  }
  const submit: FeedbackConversations['submit'] = (input, options) => execute(input, 'submit', options);
  const readMembers: FeedbackConversations['readMembers'] = async (input, options) => {
    const {reader} = ports(options), original = await reader.read(input.address); if (!original.ok) return original;
    const checked = checkCurrentRecord(original.value);
    if (!checked.valid || checked.record.metadata.schema !== 'feedback-review') return failed(issue('Expected a valid Review.', 'invalid_document', input.address));
    if (options?.accepts && !await options.accepts(checked.record)) return failed(issue('Conversation is outside this scope.', 'out_of_scope', input.address));
    const members = await deps.queries.reviewMembers(input.address, input.options);
    const observed: (CurrentRecord | undefined)[] = Array(checked.record.metadata.members.length).fill(undefined);
    if ('items' in members) for (const member of members.items) {
      const value = member.read;
      if (value.state === 'valid' && value.record.metadata.schema === 'feedback-annotation') {
        const admitted = await reader.read(value.record.address);
        if (!admitted.ok || options?.accepts && !await options.accepts(value.record)) {
          member.read = {state: 'unavailable', address: value.record.address, reason: 'Member is outside the admitted scope.'}; observed[member.position] = undefined;
        } else observed[member.position] = value.record;
      } else {
        observed[member.position] = undefined;
        if (options?.accepts && value.state === 'invalid') member.read = {state: 'unavailable', address: value.document.address, reason: 'Invalid member cannot establish admitted ownership.'};
      }
    }
    return {ok: true, value: {review: checked.record, members, progress: new FeedbackConversation(checked.record).progress(observed)}};
  };
  const read: FeedbackConversations['read'] = async (input, options) => {
    const selected = await readMembers(input, options);
    if (!selected.ok) return selected;
    const {reader} = ports(options);
    const discussion = {record: await deps.queries.read(input.address, input.options), responses: await deps.queries.responses(input.address, {...input.options, includeMembers: true})};
    if ('items' in discussion.responses) {
      const visible = [];
      for (const item of discussion.responses.items) {
        const admitted = await reader.read(item.address);
        if (admitted.ok && (!options?.accepts || item.read.state === 'valid' && await options.accepts(item.read.record))) visible.push(item);
      }
      if (visible.length !== discussion.responses.items.length) discussion.responses.coverage.complete = false;
      discussion.responses.items = visible;
    }
    return {ok: true, value: {...selected.value, discussion}};
  };
  return {submit, lookup, read, readMembers,
    create: (input, options) => submit({requestId: input.requestId, directory: input.directory, metadata: input.metadata,
      conversations: [{id: 'conversation', title: input.title, metadata: input.metadata, annotations: input.annotations}]}, options),
    append: (input, options) => submit({requestId: input.requestId, directory: input.directory, metadata: input.metadata,
      conversations: [{id: 'conversation', address: input.address, annotations: input.annotations}]}, options),
    reply: (input, options) => execute(input, 'reply', options),
    async list(input, options) {
      const result = await deps.listDirectory({directory: input.directory, recursive: input.recursive, schema: 'feedback-review', ...input.options});
      if (!('items' in result)) return result;
      const items: FeedbackConversationSummary[] = [];
      const previews = new Map<string, Promise<FeedbackConversationSummary['memberPreview']>>();
      const {reader} = ports(options);
      async function memberPreview(address: string) {
        const read = await reader.read(address);
        if (!read.ok) return;
        const checked = checkCurrentRecord(read.value);
        if (!checked.valid || checked.record.metadata.schema !== 'feedback-annotation' || options?.accepts && !await options.accepts(checked.record)) return;
        const record = checked.record, text = [record.metadata.title, record.metadata.description, record.content].find(value => typeof value === 'string' && value.trim()) as string | undefined;
        if (!text) return;
        const points = [...text.trim()];
        return {address, text: points.slice(0,160).join(''), truncated: points.length > 160};
      }
      for (const item of result.items) {
        const record = await ports(options).reader.read(item.address);
        if (!record.ok) continue;
        const checked = checkCurrentRecord(record.value);
        if (!checked.valid || checked.record.metadata.schema !== 'feedback-review' || options?.accepts && !await options.accepts(checked.record)) continue;
        let preview: FeedbackConversationSummary['memberPreview'];
        if (![item.title, item.description, item.preview?.text].some(text => text?.trim())) {
          const ref = checked.record.metadata.members[0];
          if (ref) try {
            const address = references.reference(item.address, ref);
            if (!previews.has(address)) previews.set(address, memberPreview(address));
            preview = await previews.get(address);
          } catch { /* Invalid references do not become list titles or grant a read. */ }
        }
        items.push(preview ? {...item, memberPreview: preview} : item);
      }
      return {...result, items};
    },
  };
}
