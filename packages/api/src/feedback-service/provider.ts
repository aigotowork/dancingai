/** Storage-neutral API adapter; all record/resource effects go through the common Feedback facade. */
import {readPageFeedback} from './page-feedback.js';
import type {Feedback} from '@dancingai/feedback/node';
import type {CurrentRecord} from '@dancingai/feedback/model';
import {readCurrentHandling} from '@dancingai/feedback/model/decisions';
import {jsonObjectSchema} from '@dancingai/feedback/contract/schemas';
import type {IncomingMessage} from 'node:http';
import type {HostBinding} from '../host.js';
import type {FeedbackServiceDiscovery, FeedbackCreateInput, FeedbackReplyInput, FeedbackStatusInput, FeedbackRequestLookup, FeedbackMutationResult, FeedbackHandlingInput, FeedbackDecisionInput, FeedbackHandlingResult, FeedbackAttachments, FeedbackInspectionDiscovery, FeedbackSubmitInput, SourceBuildQuery, SourceBuildCatalogue} from './contract.js';
import {feedbackOperation} from './input.js';
import {implement, createRouterClient} from '@orpc/server';
import {feedbackServiceContract} from './schema.js';
import type {PortableFeedbackClient} from './contract.js';
import {SERVICE_PROTOCOL} from '../service/descriptor.js';
import {FEEDBACK_API_SUFFIX, parseServiceEndpoint} from '../service/endpoint.js';
import {FeedbackAdmissionError, recordAdmission, type ExistingRecordAccess} from './admission.js';
import {ProjectRequestJournal, type Entry, type Intent, type MutationIntent} from './journal.js';
import {handlingService, handlingSelection} from './handling/service.js';
import {observePortableCurrent} from './observation.js';
import {PortableConversations} from './conversations.js';
import {feedbackContext, validateContexts} from './contexts.js';
import {readMaterial} from './materials.js';
import {observationGrant, type FeedbackObservationGrant} from './observation-access.js';
import {directResolution, feedbackSourceCaptureSchema, type FeedbackSourceCapture, type FeedbackSourceResolution} from './source-position.js';
import {isPageOrigin} from '../service/http.js';
import {closeBuildFeedback, readBuildFeedbackProgress} from './build-feedback.js';
import {admitUploadedAttachments, lookupAttachmentUpload, uploadAttachment} from './attachment-upload.js';
import type {z} from 'zod';
import {ATTACHMENT_UPLOAD_METHOD, attachmentUploadIntent, type FeedbackAttachmentUploadLookupInput} from './attachment-upload-contract.js';
export type {FeedbackObservationGrant} from './observation-access.js';

export type PortableFeedback = Pick<Feedback, 'service' | 'paths' | 'conversations' | 'creationWithAdmission' |
  'decisionsWithAdmission' | 'discussionRoot' | 'observeCurrent' | 'resources' | 'readResource' | 'describeResource' |
  'importResource' | 'listDirectory'> & Partial<Pick<Feedback, 'storage' | 'handoff' | 'observeDiscussionAncestors'>>;
export type FeedbackServiceSpaceConfiguration = {id: string; name: string; feedback: PortableFeedback; directory: string; contextDirectory?: string;
  /** Explicitly map existing native directory records into this space without changing them. */
  existingRecords?: ExistingRecordAccess;
  resolveSourcePositions?: (capture: FeedbackSourceCapture) => Promise<FeedbackSourceResolution[]>;
  readSourceBuilds?: (input: SourceBuildQuery, signal?: AbortSignal) => Promise<Omit<Extract<SourceBuildCatalogue, {state: 'available'}>, 'serverId' | 'spaceId' | 'state'>>;
  /** Managed hosts all use the project Context Resource policy. */
  projectContext?: boolean;
  /** Cloudflare may retain large original JSON privately and keep only a reference in the journal. */
  requestIntents?: {retain(input: Intent): Promise<string | undefined>; read(reference: string): Promise<unknown>}};

export type FeedbackServiceProviderOptions = {
  server: {id: string; name: string};
  /** Omit only for an in-process caller without an HTTP endpoint. */
  endpoint?: string;
  /** The HTTP mount owns this single project's scope. In-process providers may still compose storage spaces. */
  projectId?: string;
  /** The host exposes the raw attachment transport for its configured spaces. */
  attachmentUpload?: boolean;
  spaces: readonly FeedbackServiceSpaceConfiguration[];
  inspection?: FeedbackInspectionDiscovery;
  access?: FeedbackServiceDiscovery['access'];
  allowedOrigins?: readonly string[];
};
export type FeedbackServiceBindingOptions = FeedbackServiceProviderOptions & {
  /** Authenticate every call and return the actor's finite admitted spaces. Omitted spaceIds admits all configured spaces. */
  actor(request: IncomingMessage): Promise<FeedbackActor | undefined>;
};
export type FeedbackServiceHostBinding = HostBinding & {allowsOrigin(origin: string): boolean;
  /** A listener-owning host may bind its actual address once, before opening admission. This never changes route paths. */
  bindEndpoint?(endpoint: string): void};
export type FeedbackActor = {id: string; displayName?: string; spaceIds?: readonly string[]; capabilities?: {create: boolean; reply: boolean; setStatus: boolean; observeCurrent?: boolean};
  projectRole?: 'submit' | 'manage';
  /** Explicit disclosure permission for each configured space's actual owner; ordinary space access never implies it. */
  observationGrants?: Readonly<Record<string, FeedbackObservationGrant>>};
export {FeedbackAdmissionError} from './admission.js';
/** @aiPurpose Execute portable Feedback use cases without a listener. @aiUsage Borrow configured providers and authenticate on every call and before each native write. */
export function createFeedbackServiceProvider(options: FeedbackServiceProviderOptions) {
  if (!options.server.id || options.server.id.length > 64 || !options.spaces.length || options.spaces.some(s => !s.id || s.id.length > 64) || new Set(options.spaces.map(s => s.id)).size !== options.spaces.length) throw new TypeError('Feedback service requires unique named spaces');
  if (options.projectId !== undefined && (options.spaces.length !== 1 || options.spaces[0]!.id !== options.projectId)) throw new TypeError('Project mount requires its exact store');
  if (options.spaces.some(space => space.existingRecords && (space.existingRecords.access !== 'read-write' || Object.keys(space.existingRecords).some(key => key !== 'access')))) throw new TypeError('Existing records require explicit read-write admission');
  let stopped = false;
  const stopping = new AbortController();
  const pending = new Set<Promise<unknown>>(), origins = new Set(options.allowedOrigins ?? []);
  for (const value of origins) if (!isPageOrigin(value) && !(value === '*' && origins.size === 1 && options.projectId !== undefined && options.access?.mode === 'token'))
    throw new TypeError('Feedback origins must be exact page or extension origins, or a wildcard for a managed token project');
  const lanes = new Map<string, Promise<unknown>>();
  async function execute(method: string, input: any, authenticate: () => Promise<FeedbackActor | undefined>, signal?: AbortSignal): Promise<unknown> {
    signal?.throwIfAborted();
    const operation = feedbackOperation(method)?.[1]['~orpc'];
    const publicRead = method !== 'discovery' && !!operation?.meta.httpGet && options.access?.mode === 'public';
    const actor = !stopped && await authenticate() || (publicRead ? {id: 'public'} : undefined);
    if (!actor) throw new FeedbackAdmissionError(401, 'unauthorized');
    if (actor.projectRole === 'submit' && operation?.meta.projectAccess !== 'submit')
      throw new FeedbackAdmissionError(403, 'operation-not-admitted');
    const spaces = publicRead ? options.spaces : options.spaces.filter(s => !actor.spaceIds || actor.spaceIds.includes(s.id));
    if (method === 'discovery') {
      const identity = {server: {...options.server}, actor: {id: actor.id, ...(actor.displayName ? {displayName: actor.displayName} : {})}, ...(options.access ? {access: {...options.access}} : {}),
        spaces: spaces.map(s => {const capabilities = actor.id === 'public' ? {create: false, reply: false, setStatus: false, observeCurrent: false} : actor.capabilities ?? {create: true, reply: true, setStatus: true, observeCurrent: true}; return {id: s.id, name: s.name, capabilities: {...capabilities, observeCurrent: actor.id === 'public' ? false : Boolean(observationGrant(actor, s.id)), handling: capabilities.reply && capabilities.setStatus, attachmentUpload: Boolean(options.attachmentUpload && capabilities.create)}};})};
      const configured = options.inspection;
      // Disclosure is opt-in and restricted to the actor's explicitly configured create target.
      const inspection = configured?.mode === 'local' ? (() => {
        const {feedbackExport, ...local} = configured;
        return {...local, ...(feedbackExport && identity.spaces.some(space => space.id === feedbackExport.spaceId && space.capabilities.create)
          ? {feedbackExport: {...feedbackExport, fields: [...feedbackExport.fields]}} : {})};
      })() : configured;
      const result: FeedbackServiceDiscovery = {...identity, protocol: SERVICE_PROTOCOL, endpoint: options.endpoint ? parseServiceEndpoint(options.endpoint).url : null, profile: inspection ? 'inspection' : 'feedback-only', ...(inspection ? {inspection: inspection.mode === 'authenticated' ? {...inspection, spaceBindings: inspection.spaceBindings.filter(binding => spaces.some(s => s.id === binding.spaceId))} : {...inspection}} : {})};
      return result;
    }
    let selected = spaces.find(s => s.id === input.spaceId);
    if (!selected && publicRead && input.feedbackId) {
      for (const candidate of spaces) if (await recordAdmission(candidate, options.server.id)(input.feedbackId)) {selected = candidate; break;}
    }
    if (!selected) throw new FeedbackAdmissionError(403, 'space-not-admitted');
    const observation = method === 'observe-current' ? observationGrant(actor, selected.id) : undefined;
    if (method === 'observe-current' && !observation) throw new FeedbackAdmissionError(403, 'observation-population-not-admitted');
    const handlingWrite = method === 'report-handling' || method === 'decide-handling';
    const capability = method === 'create' || method === 'submit' ? 'create' : method === 'reply' ? 'reply' : method === 'status' || method === 'close-source-build-feedback' || handlingWrite ? 'setStatus' : undefined;
    if (capability && actor.capabilities && !actor.capabilities[capability]) throw new FeedbackAdmissionError(403, 'operation-not-admitted');
    if (handlingWrite && actor.capabilities && !actor.capabilities.reply) throw new FeedbackAdmissionError(403, 'operation-not-admitted');
    const appending = method === 'submit' && (input as FeedbackSubmitInput).conversations.some(item => item.conversationId);
    if (appending && actor.capabilities && !actor.capabilities.reply) throw new FeedbackAdmissionError(403, 'operation-not-admitted');
    const authorize = async () => {
      signal?.throwIfAborted();
      const current = !stopped && await authenticate();
      if (!current || current.id !== actor.id || current.projectRole !== actor.projectRole) throw new FeedbackAdmissionError(401, 'original-authority-withdrawn');
      if (current.spaceIds && !current.spaceIds.includes(selected.id)) throw new FeedbackAdmissionError(403, 'space-not-admitted');
      if (capability && current.capabilities && !current.capabilities[capability] || (handlingWrite || appending) && current.capabilities && !current.capabilities.reply)
        throw new FeedbackAdmissionError(403, 'operation-not-admitted');
      if (method === 'observe-current') {
        const grant = observationGrant(current, selected.id);
        if (!grant) throw new FeedbackAdmissionError(403, 'observation-population-not-admitted');
        if (grant.generation !== observation?.generation) throw new FeedbackAdmissionError(409, 'observation-authority-changed');
      }
      signal?.throwIfAborted();
    };
    try {
      if (method === 'source-builds') {
        await authorize();
        if (!selected.readSourceBuilds) return {serverId: options.server.id, spaceId: selected.id, state: 'unconfigured'};
        const result = await selected.readSourceBuilds(input, signal);
        await authorize();
        return {serverId: options.server.id, spaceId: selected.id, state: 'available', ...result};
      }
      if (method === 'source-build-feedback-progress') {
        return await readBuildFeedbackProgress(selected, options.server.id, input, authorize, actor.capabilities?.setStatus ?? true, signal);
      }
      const admits = recordAdmission(selected, options.server.id);
      if (method === 'material') {
        const value = await readMaterial(selected, options.server.id, input, async () => {if (!publicRead) await authorize(); signal?.throwIfAborted();},
          actor);
        if (!value) throw new FeedbackAdmissionError(404, 'material-unavailable');
        return value;
      }
      if (method === 'observe-current') return await observePortableCurrent({serverId: options.server.id, space: selected, actor, input, signal, authorize});
      if (method === 'read-handling') {
        if (!await admits(input.address)) throw new FeedbackAdmissionError(404, 'object-unavailable');
        const decisions = selected.feedback.decisionsWithAdmission(async operation => {await authorize(); if (operation.kind !== 'read' || operation.address !== input.address) throw new Error('Handling read changed');});
        return await decisions.read(input.address);
      }
      if (method === 'observe-decision' || method === 'compare-decision') {
        const selection = method === 'observe-decision' ? input : handlingSelection(input);
        const {decisions} = await handlingService(selected, options.server.id, selection, authorize);
        return method === 'observe-decision' ? await decisions.observe(selection) : await decisions.compare(input.basis);
      }
      if (method === 'contexts' || method === 'context') {
        const directory = selected.contextDirectory ?? 'contexts';
        await authorize();
        const context = feedbackContext(selected, options.server.id, actor, authorize);
        try {
          if (method === 'context') return await context.read(input.resourceAddress, input.lane);
          const listed = await selected.feedback.listDirectory({directory, recursive: true, schema: 'feedback-resource', limit: input.limit ?? 50});
          if (!('items' in listed)) throw new Error('Context collection unavailable');
          const items = []; let unavailable = 0;
          for (const item of listed.items) {
            const resource = await selected.feedback.describeResource(item.address);
            if (!resource.ok) {unavailable++; continue;}
            if (resource.value.record.metadata.name !== 'context.json') continue;
            const result = await context.read(item.address, 'summary');
            if (result.state !== 'available') {unavailable++; continue;}
            items.push({resourceAddress: item.address, summary: result.value});
          }
          return {items, complete: listed.coverage.complete && unavailable === 0, unavailable};
        } finally {context.stopAdmission(); await context.whenDrained();}
      }
      if (method === 'conversation' || method === 'conversation-members' || method === 'conversations') {
        const nativeOptions = {admit: async () => {await authorize();}, accepts: async (record: CurrentRecord) => {
          signal?.throwIfAborted();
          const visible = await admits(record.address, record);
          signal?.throwIfAborted();
          return visible;
        }};
        if (method !== 'conversations') {
          if (!await admits(input.conversationId)) throw new FeedbackAdmissionError(404, 'object-unavailable');
          const conversations = selected.feedback.conversations;
          return await (method === 'conversation-members' ? conversations.readMembers : conversations.read)({address: input.conversationId}, nativeOptions);
        }
        return await selected.feedback.conversations.list({directory: selected.directory, options: {limit: input.limit ?? 100}}, nativeOptions);
      }
      if (method === 'request') return await lookup(selected, input.requestId, actor, signal, authorize);
      if (method === 'attachments') {
        if (!await admits(input.feedbackId)) throw new FeedbackAdmissionError(404, 'object-unavailable');
      }
      if (['feedback', 'feedback-subject', 'feedback-discussion', 'feedback-source-positions', 'resources'].includes(method)) {
        // Authorize the exact body that will be returned, before scheduling discussion or resources.
        const original = await selected.feedback.service.queries.read(input.feedbackId);
        signal?.throwIfAborted();
        const record = 'items' in original ? original.items[0] : undefined;
        if (record?.state !== 'valid' || !await admits(input.feedbackId, record.record)) throw new FeedbackAdmissionError(404, 'object-unavailable');
        signal?.throwIfAborted();
        const identity = {serverId: options.server.id, spaceId: selected.id, feedbackId: input.feedbackId};
        if (method === 'feedback-source-positions') {
          const marker = record.record.metadata.feedbackService as {sourceCapture?: unknown} | undefined;
          const capture = feedbackSourceCaptureSchema.safeParse(marker?.sourceCapture);
          if (!capture.success) return {...identity, positions: []};
          const positions = selected.resolveSourcePositions ? await selected.resolveSourcePositions(capture.data)
            : capture.data.positions.map(({markerId, evidence}) => directResolution(markerId, evidence));
          await authorize();
          return {...identity, positions};
        }
        let responses = method === 'feedback' || method === 'feedback-discussion' ? await selected.feedback.service.queries.responses(input.feedbackId) : undefined;
        signal?.throwIfAborted();
        if (responses && 'items' in responses) {
          const items = responses.items;
          const observe = method === 'feedback-discussion' ? selected.feedback.observeDiscussionAncestors : undefined;
          const candidates = observe && record.fingerprint && items.length > 0 ? items.flatMap(item =>
            item.read.state === 'valid' && item.read.fingerprint && readCurrentHandling(item.read.record).kind === 'ordinary'
              ? [{address: item.address, fingerprint: item.read.fingerprint}] : []) : undefined;
          const observed = observe && record.fingerprint && candidates?.length === items.length
            ? await observe.call(selected.feedback, {subject: {address: input.feedbackId, fingerprint: record.fingerprint}, responses: candidates},
              {admits: admits.includesRecord, ...(signal ? {signal} : {})})
            : undefined;
          signal?.throwIfAborted();
          const retained: typeof items = [];
          if (observed?.state === 'observed') {
            const accepted = new Set(observed.accepted);
            retained.push(...items.filter(item => accepted.has(item.address)));
          } else if (!observed || observed.state === 'strict') {
            for (const response of items) {
              signal?.throwIfAborted();
              if (response.read.state === 'valid' && await admits(response.address, response.read.record)) retained.push(response);
              signal?.throwIfAborted();
            }
          }
          // An unstable observation must never fall back to the earlier hydrated body.
          if (observed) await authorize();
          if (retained.length !== items.length) responses = {...responses, items: retained, coverage: {...responses.coverage, complete: false}};
        }
        if (method === 'feedback-discussion') return {...identity, responses};
        const links = await selected.feedback.resources(input.feedbackId);
        signal?.throwIfAborted();
        const attachments: FeedbackAttachments = links.ok ? {complete: links.value.complete, items: links.value.items.map(link => ({ref: link.ref,
          ...(link.address && link.resource ? {resourceId: link.address} : {}),
          ...(link.resource?.record.metadata.name ? {name: link.resource.record.metadata.name} : {}),
          ...(link.resource?.record.metadata.mediaType ? {mediaType: link.resource.record.metadata.mediaType} : {}),
          ...(link.error ? {error: link.error.message} : {})}))} : {items: [], complete: false, message: links.error.message};
        if (method === 'resources') return attachments;
        return {...identity, record, attachments, ...(method === 'feedback' ? {discussion: {record: original, responses}} : {})};
      }
      if (method === 'attachments') {
        const value = await selected.feedback.readResource(input.resourceId, {owner: input.feedbackId});
        if (!value.ok || value.value.state !== 'bytes') throw new FeedbackAdmissionError(404, 'object-unavailable');
        const content = value.value;
        return {serverId: options.server.id, spaceId: selected.id, feedbackId: input.feedbackId, resourceId: input.resourceId, name: content.resource.record.metadata.name ?? 'attachment', mediaType: content.resource.record.metadata.mediaType ?? 'application/octet-stream', bytesBase64: Buffer.from(content.bytes).toString('base64')};
      }
      if (method === 'page-feedback') return await readPageFeedback(selected, options.server.id, input.pageUrl, authorize);
      if (method === 'list') {
        signal?.throwIfAborted();
        const build = input.filter?.sourceBuild;
        const result = await selected.feedback.listDirectory({directory: selected.directory, schema: 'feedback-annotation', indexed: true, limit: input.filter?.limit ?? 100,
          ...(build ? {sourceBuild: {...build, serverId: options.server.id, spaceId: selected.id}} : {}),
          admit: async document => {
            signal?.throwIfAborted();
            const visible = await admits(document.address, document);
            signal?.throwIfAborted();
            return visible;
          }});
        signal?.throwIfAborted();
        if (build) await authorize();
        if (!('items' in result)) throw new Error('List unavailable');
        return {items: input.filter?.status ? result.items.filter(item => item.status === input.filter.status) : result.items, complete: result.coverage.complete};
      }
      return await schedule(selected.id, async () => {
        await authorize();
        const journal = new ProjectRequestJournal(selected, options.server.id);
        const conversations = new PortableConversations(options.server.id, selected, actor, authorize);
        const claimed = await journal.claim(method, actor.id, input, authorize);
        if (claimed.state === 'conflict' || claimed.state === 'unknown') return journal.unresolved(method, input, claimed.state === 'conflict');
        if (claimed.state === 'original') return originalResult(journal, conversations, claimed.original.entry, claimed.original.input);
        const {entry} = claimed;
        type Receipt = Extract<FeedbackRequestLookup, {state: 'found'}>['result'];
        const checkpoint = (result: Receipt) => journal.complete(entry, input.requestId, result);
        let result: Receipt;
        try {
          if (method === 'close-source-build-feedback') result = await closeBuildFeedback(selected, options.server.id, input, authorize, signal, checkpoint);
          else if (method === 'submit') result = await conversations.submit(input, entry.execution!);
          else if (method === 'reply') {
            result = await admits(input.feedbackId) ? await conversations.reply(input, entry.execution!) : refused(input, 'Feedback unavailable in this project', 'object-unavailable');
          } else if (method === 'status' && !await admits(input.feedbackId)) result = refused(input, 'Feedback unavailable in this project', 'object-unavailable');
          else result = handlingWrite ? await mutateHandling(selected, method, input, authorize, journal.executionKey(input.requestId)) : await perform(selected, actor, method, input, authorize);
        } catch (error) {
          if (error instanceof FeedbackAdmissionError && (error.status === 401 || error.message.endsWith('-identity-changed') || error.message === 'space-not-admitted') || signal?.aborted) throw error;
          return journal.unresolved(method, input);
        }
        // Native receipts already persist armed and known steps. Don't duplicate them in the project index.
        if (!entry.execution || result.state === 'refused' || result.state === 'returned' && !result.result.ok || 'delivery' in result && result.delivery && !result.delivery.ok)
          await checkpoint(result).catch(() => undefined);
        return result;
      });
    } catch (error) {if (signal?.aborted) throw signal.reason ?? error; if (error instanceof FeedbackAdmissionError) throw error; throw new FeedbackAdmissionError(503, 'Original operation unavailable; retain request and lookup without replay');}
  }
  function schedule<T>(spaceId: string, run: () => Promise<T>): Promise<T> {
    const previous = lanes.get(spaceId) ?? Promise.resolve();
    const task = previous.catch(() => undefined).then(run);
    lanes.set(spaceId, task);
    return task;
  }
  function track<T>(task: Promise<T>): Promise<T> {
    pending.add(task);
    return task.finally(() => {pending.delete(task);});
  }
  function attachment(input: FeedbackAttachmentUploadLookupInput,
    write: {intent: z.infer<typeof attachmentUploadIntent>; bytes: Uint8Array<ArrayBuffer>} | undefined,
    authenticate: () => Promise<FeedbackActor | undefined>, signal?: AbortSignal) {
    return track((async () => {
      const activeSignal = signal ? AbortSignal.any([signal, stopping.signal]) : stopping.signal;
      activeSignal.throwIfAborted();
      if (!options.attachmentUpload) throw new FeedbackAdmissionError(404, 'not-found');
      const actor = await authenticate();
      if (!actor) throw new FeedbackAdmissionError(401, 'unauthorized');
      const space = options.spaces.find(item => item.id === input.spaceId);
      if (!space || actor.spaceIds && !actor.spaceIds.includes(space.id)) throw new FeedbackAdmissionError(403, 'space-not-admitted');
      if (write && actor.capabilities?.create === false)
        throw new FeedbackAdmissionError(403, 'operation-not-admitted');
      const authorize = async () => {
        activeSignal.throwIfAborted();
        const current = await authenticate();
        if (!current || current.id !== actor.id || current.projectRole !== actor.projectRole)
          throw new FeedbackAdmissionError(401, 'original-authority-withdrawn');
        if (current.spaceIds && !current.spaceIds.includes(space.id)) throw new FeedbackAdmissionError(403, 'space-not-admitted');
        if (write && current.capabilities?.create === false)
          throw new FeedbackAdmissionError(403, 'operation-not-admitted');
        activeSignal.throwIfAborted();
      };
      const scope = {serverId: options.server.id, spaceId: space.id, actorId: actor.id};
      if (!write) {
        const found = await lookupAttachmentUpload(space, scope, input.requestId);
        await authorize();
        return found;
      }
      return schedule(space.id, async () => {
        await authorize();
        return uploadAttachment(space, scope, write.intent, write.bytes, address => {
          const url = new URL(FEEDBACK_API_SUFFIX + 'material', options.endpoint);
          url.search = new URLSearchParams({resourceId: address, ...(options.projectId ? {} : {spaceId: space.id})}).toString();
          return url.href;
        }, authorize);
      });
    })());
  }
  async function originalResult(journal: ProjectRequestJournal, conversations: PortableConversations, entry: Entry, input: Intent) {
    const result = journal.restore(entry, input) ?? (entry.execution ? await conversations.lookup(entry.method, entry.execution, input as FeedbackSubmitInput | FeedbackReplyInput) : undefined)
      ?? journal.unresolved(entry.method, input);
    return 'requestId' in result ? {...result, originalRequest: attachmentUploadIntent.parse(input)} : result;
  }
  async function lookup(space: FeedbackServiceSpaceConfiguration, requestId: string, actor: FeedbackActor, signal: AbortSignal | undefined, authorize: () => Promise<void>): Promise<FeedbackRequestLookup> {
    try {
      await authorize();
      const journal = new ProjectRequestJournal(space, options.server.id);
      const entry = await journal.read(requestId);
      signal?.throwIfAborted();
      if (!entry) return {state: 'not-found'};
      if (entry.actorId !== actor.id) return {state: 'unknown', message: 'Original request is not admitted'};
      const input = await journal.original(entry);
      const result = await originalResult(journal, new PortableConversations(options.server.id, space, actor, authorize), entry, input);
      await authorize();
      return feedbackServiceContract.lookupRequest['~orpc'].outputSchema!.parse({state: 'found', result});
    } catch (error) {
      if (signal?.aborted) throw signal.reason ?? error;
      if (error instanceof FeedbackAdmissionError) throw error;
      return {state: 'unknown', message: 'Original request journal unavailable'};
    }
  }
  async function mutateHandling(space: FeedbackServiceSpaceConfiguration, method: string, input: FeedbackHandlingInput | FeedbackDecisionInput, authorize: () => Promise<void>, execution: string): Promise<FeedbackHandlingResult> {
    const scope = {serverId: options.server.id, spaceId: space.id, originalRequest: input};
    let selected;
    try {selected = await handlingService(space, options.server.id, handlingSelection(input), authorize, execution);}
    catch (error) {
      if (error instanceof FeedbackAdmissionError && error.status === 404)
        return {...scope, state: 'refused', effect: 'none', code: 'object-unavailable', message: error.message};
      throw error;
    }
    const {decisions, destination} = selected;
    const native = {...input, address: destination!} as unknown as Parameters<typeof decisions.report>[0];
    return feedbackServiceContract.reportHandling['~orpc'].outputSchema!.parse({...scope, state: 'returned', result: method === 'report-handling' ? await decisions.report(native) : await decisions.decide({...native, choice: (input as FeedbackDecisionInput).choice})});
  }
  async function perform(space: FeedbackServiceSpaceConfiguration, actor: FeedbackActor, method: string, input: MutationIntent, authorize: () => Promise<void>): Promise<FeedbackMutationResult> {
    await authorize();
    const f = space.feedback;
    if (method === 'create') {
      const message = input as FeedbackCreateInput;
      const error = await validateContexts(space, options.server.id, actor, message.contextRefs, authorize);
      if (error) return refused(input, error);
      if (!await admitUploadedAttachments(space, options.server.id, actor.id, message.attachmentRefs, authorize)) return refused(input, 'Uploaded attachment not admitted');
    }
    const resources = 'attachmentRefs' in input ? input.attachmentRefs?.map(ref => ref.resourceId) ?? [] : [];
    await authorize();
    let result;
    if (method === 'create') {
      const create = input as FeedbackCreateInput;
      result = await f.creationWithAdmission(async () => {await authorize();}).createAnnotation({directory: space.directory, draft: {metadata: {schema: 'feedback-annotation', status: 'open',
        target: {kind: 'directory', ref: '.'}, author: actor.displayName ?? actor.id, resources, ...(create.title !== undefined ? {title: create.title} : {}),
        feedbackService: jsonObjectSchema.parse({serverId: options.server.id, spaceId: space.id, requestId: input.requestId, contextRefs: create.contextRefs, ...(create.target ? {target: create.target} : {})})}, content: create.body}});
    } else {const status = input as FeedbackStatusInput; result = await f.service.setStatus(status.feedbackId, status.status);}
    if (!result.ok) return result.effect === 'none' ? refused(input, result.error.message) : {state: 'unknown', originalRequest: input};
    return {state: 'saved', serverId: options.server.id, spaceId: space.id, feedbackId: 'feedbackId' in input ? input.feedbackId : result.value.address, originalRequest: input};
  }
  async function call(method: string, input: unknown, authenticate: () => Promise<FeedbackActor | undefined>, signal?: AbortSignal) {
    const operation = feedbackOperation(method)?.[1]['~orpc'];
    if (!operation) throw new TypeError('Invalid Feedback request');
    const parsed = operation.inputSchema!.parse(input);
    const activeSignal = signal ? AbortSignal.any([signal, stopping.signal]) : stopping.signal;
    const task = execute(method, parsed, authenticate, activeSignal).then(value => {
      const schema = feedbackOperation(method)![1]['~orpc'].outputSchema!;
      return schema!.parse(value);
    });
    pending.add(task); try {return await task;} finally {pending.delete(task);}
  }
  return {call, attachment, client(authenticate: () => Promise<FeedbackActor | undefined>): PortableFeedbackClient {
    const binding = implement(feedbackServiceContract);
    const router = binding.router(Object.fromEntries(Object.entries(feedbackServiceContract).map(([name, procedure]) => [name,
      (binding as any)[name].handler(({input, signal}: {input: unknown; signal?: AbortSignal}) => call(procedure['~orpc'].route.path!.split('/').at(-1)!, input, authenticate, signal)),
    ])) as any);
    return createRouterClient(router) as PortableFeedbackClient;
  }, stopAdmission() {stopped = true; stopping.abort(new Error('Feedback service is stopping'));}, async whenDrained() {while (pending.size) await Promise.allSettled([...pending]);}, async dispose() {stopped = true; stopping.abort(new Error('Feedback service is stopping')); await this.whenDrained();}};
}
function refused(input: MutationIntent, message: string, code?: 'object-unavailable'): FeedbackMutationResult {return {state: 'refused', effect: 'none', message, originalRequest: structuredClone(input), ...(code ? {code} : {})};}
