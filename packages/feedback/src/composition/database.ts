/** @aiPurpose Compose database Feedback use cases and lifetime from borrowed runtime ports. */
import {composeFeedbackConversations} from '../services/conversations.js';
import {createFeedbackCurrentObserver} from '../services/observation/observer.js';
import {readDatabaseCurrentWork} from '../bindings/database/observation/read.js';
import {createFeedbackShareStore} from '../storage/sharing/index.js';
import {composeFeedbackRecords, composeFeedbackCreation, composeFeedbackResources, discussionRoot, createFeedbackWriteLane} from '../services/index.js';
import type {FeedbackWriteLane} from '../services/index.js';
import {feedbackLifetime} from './lifetime.js';
import type {DatabaseFeedbackDocuments} from '../storage/database.js';
import type {DatabaseFeedbackTargets} from '../bindings/database/reading.js';
import {createDatabaseFeedbackQueries} from '../bindings/database/queries.js';
import {databaseFeedbackReferences as references, databaseFeedbackPlacement as placement, databaseImportPlacement, databaseKey} from '../bindings/database/placement.js';
import {composeCurrentFeedbackDecisions} from '../services/decisions/index.js';
import {composeCurrentImporting} from '../services/importing/index.js';
import {appendCurrentShareResponse} from '../services/sharing/responses/index.js';
import {createCurrentFeedbackSharing} from '../services/sharing/index.js';
import type {CurrentFeedbackDecisions} from '../services/decisions/index.js';
import type {CurrentFeedbackSharing} from '../services/sharing/contracts.js';
import {admitFeedbackCreation} from '../services/creation-admission.js';
import type {CreationAdmission, FeedbackCreation, FeedbackFacade, DecisionAdmission} from '../services/facade-contracts.js';
import type {CurrentBytesStore, CurrentDocumentReader, CurrentDocumentWriter, JsonValue} from '../model/model/index.js';

export type DatabaseFeedback = Omit<FeedbackFacade, 'handoff'> & {sharing: CurrentFeedbackSharing};
export type DatabaseFeedbackOwner = DatabaseFeedback & {close(): Promise<void>};

/** Borrow one authority's document and byte stores. Use logical addresses when no host target adapter is supplied. */
export interface DatabaseFeedbackOptions {
  documents: DatabaseFeedbackDocuments;
  bytes: CurrentBytesStore;
  workspaceRoot: string;
  /** Stable identity for the selected authority, used in fixed shares and by default in import previews. */
  source: string;
  /** A binding may retain an existing import identity for compatibility. */
  importIdentity?: JsonValue;
  maxRecords?: number;
  maxObservationBytes?: number;
  targets?: DatabaseFeedbackTargets;
  relativePath?(value: string): string;
  /** Queue an entire use case. The default lane orders only this owner; hosts must coordinate other writers to the same authority. */
  write?: FeedbackWriteLane['write'];
  /** Called once after admitted operations drain. By default the supplied ports are only borrowed. */
  close?(): Promise<void>;
}

export function composeDatabaseFeedbackOwner(input: DatabaseFeedbackOptions) {
  const {documents, bytes, source, targets, workspaceRoot: root, close: dispose, relativePath} = input;
  const lifetime = feedbackLifetime();
  let lane: FeedbackWriteLane | undefined;
  const schedule = input.write ?? (lane = createFeedbackWriteLane()).write;
  const rawQuery = createDatabaseFeedbackQueries({documents, bytes, references, maxRecords: input.maxRecords, targets});
  const observation = createFeedbackCurrentObserver(globalThis.crypto.randomUUID(), readDatabaseCurrentWork(documents, input.maxObservationBytes));
  const rawService = composeFeedbackRecords({reader: documents, writer: documents, queries: rawQuery.queries, references});
  const creation = composeFeedbackCreation({reader: documents, writer: documents, service: rawService, references, placement});
  const resources = composeFeedbackResources({reader: documents, writer: documents, bytes, service: rawService, references, placement,
    readLocation: async (location, limit) => {
      if (location.kind === 'blob') return bytes.readBytes(location.key, limit);
      return targets?.readBytes ? targets.readBytes(location.file, limit) : {ok: false, error: {code: 'out_of_scope',
        address: location.file, message: 'Workspace file access is unavailable for this Feedback owner.'}};
    }});
  const identity = input.importIdentity === undefined ? {kind: 'database', source, workspaceRoot: root} : input.importIdentity;
  const importing = composeCurrentImporting({placement: databaseImportPlacement(identity), reader: documents, writer: documents, bytes});
  const read = <A extends unknown[], R>(fn: (...args: A) => Promise<R>) => (...args: A) => lifetime.run(() => fn(...args));
  const write = <A extends unknown[], R>(fn: (...args: A) => Promise<R>) => (...args: A) => {
    const selected = structuredClone(args);
    return lifetime.run(() => schedule(() => fn(...selected)));
  };
  const queries = rawQuery.queries;
  const service = {...rawService,
    queries: {read: read(queries.read), discussion: read(queries.discussion), summaries: read(queries.summaries),
      forFile: read(queries.forFile), forProject: read(queries.forProject), fileContext: read(queries.fileContext),
      reviewMembers: read(queries.reviewMembers), responses: read(queries.responses)},
    create: write(rawService.create), edit: write(rawService.edit), setStatus: write(rawService.setStatus),
    setMembers: write(rawService.setMembers), remove: write(rawService.remove)};
  function creationWithAdmission(admit: CreationAdmission): FeedbackCreation {
    const {writer} = admitFeedbackCreation(documents, undefined, admit);
    const records = composeFeedbackRecords({reader: documents, writer, queries, references});
    const selected = composeFeedbackCreation({reader: documents, writer, service: records, references, placement});
    return {create: write(records.create), createAnnotation: write(selected.createAnnotation)};
  }
  const denied = (cause: unknown, address: string) => ({ok: false as const, error: {code: 'out_of_scope' as const, address, message: String(cause)}});
  function decisionsWithAdmission(admit?: DecisionAdmission): CurrentFeedbackDecisions {
    const reader: CurrentDocumentReader = {async read(address) {
      try {await admit?.({kind: 'read', address}); const result = await documents.read(address); await admit?.({kind: 'read', address}); return result;}
      catch (cause) {return denied(cause, address);}
    }};
    const writer: Pick<CurrentDocumentWriter, 'create'> = {async create(document) {
      try {await admit?.({kind: 'create', address: document.address});} catch (cause) {return {...denied(cause, document.address), effect: 'none'};}
      return documents.create(document);
    }};
    const decisions = composeCurrentFeedbackDecisions({reader, writer, reference: references.reference,
      validateDestination: address => {try {databaseKey(address); return true;} catch {return false;}},
      async setStatus(address, status, expected) {
        try {await admit?.({kind: 'setStatus', address});} catch (cause) {return {...denied(cause, address), effect: 'none'};}
        return rawService.setStatus(address, status, expected);
      }, async readResource(address, options) {
        try {await admit?.({kind: 'readResource', address}); const value = await resources.readResource(address, options); await admit?.({kind: 'readResource', address}); return value;}
        catch (cause) {return denied(cause, address);}
      }});
    return {observe: read(decisions.observe), read: read(decisions.read), compare: read(decisions.compare), report: write(decisions.report), decide: write(decisions.decide)};
  }
  const sharing = createCurrentFeedbackSharing({source: {source, queries, resources, resolveReference: references.reference}, store: createFeedbackShareStore({bytes})});
  const paths = {
    relative: relativePath ?? (value => databaseKey(value, true)),
    place(value: {directory: string; name: string; format?: string}) {
      if (value.format !== undefined) throw new Error('Record format is a file storage option.');
      return (databaseKey(value.directory, true) === '.' ? '' : value.directory + '/') + databaseKey(value.name);
    },
    sibling(value: {sibling: string; name: string; format?: string}) {
      if (value.format !== undefined) throw new Error('Record format is a file storage option.');
      const sibling = databaseKey(value.sibling), prefix = sibling.includes('/') ? sibling.slice(0, sibling.lastIndexOf('/') + 1) : '';
      return prefix + databaseKey(value.name);
    },
    resolve: (value: string) => databaseKey(value), reference: references.reference,
  };
  const rawConversations = composeFeedbackConversations({reader: documents, writer: documents, bytes, references, placement, paths, queries, listDirectory: rawQuery.listDirectory});
  // Callback authority remains borrowed; only JSON request values are snapshotted before queueing.
  const conversationWrite = <A, O, R>(operation: (input: A, options?: O) => Promise<R>) => (input: A, options?: O) => {
    const snapshot = structuredClone(input); return lifetime.run(() => schedule(() => operation(snapshot, options)));
  };
  const conversations = {read: read(rawConversations.read), readMembers: read(rawConversations.readMembers), list: read(rawConversations.list), lookup: read(rawConversations.lookup),
    create: conversationWrite(rawConversations.create), append: conversationWrite(rawConversations.append), submit: conversationWrite(rawConversations.submit), reply: conversationWrite(rawConversations.reply)};
  const facade: DatabaseFeedback = {conversations, workspace: {root}, creationWithAdmission, readingScope: {include: ['.'], exclude: [], ignore: 'none'}, service,
    observeCurrent: read(observation.observe),
    records: {read: service.queries.read, reviewMembers: service.queries.reviewMembers}, paths,
    createAnnotation: write(creation.createAnnotation), createReply: write(creation.createReply),
    importResource: write(resources.importResource), describeResource: read(resources.describeResource), readResource: read(resources.readResource),
    resources: read(resources.resources), attachResource: write(resources.attachResource), detachResource: write(resources.detachResource),
    listDirectory: read(rawQuery.listDirectory), materials: read(rawQuery.materials),
    discussionRoot: read((address, admits) => discussionRoot(documents, address, references, undefined, admits)),
    decisions: decisionsWithAdmission(), decisionsWithAdmission,
    shareResponses: {readTarget: read(documents.read.bind(documents)), append: write(value => appendCurrentShareResponse({reader: documents, writer: documents}, value))},
    importing: {preview: read(importing.preview), submit: write(importing.submit)},
    sharing: {get source() {lifetime.assertOpen(); return sharing.source;}, preview: read(sharing.preview), submit: write(sharing.submit), reader: {read: read(sharing.reader.read), readAsset: read(sharing.reader.readAsset)}},
  };
  const close = () => {
    const drained = observation.close();
    return lifetime.close(async () => {
      try {await drained;} finally {try {await lane?.close();} finally {await dispose?.();}}
    });
  };
  return {facade, close, lifetime};
}

/** Assemble database Feedback without acquiring Node or platform storage. Close after the host's final operation. */
export function composeDatabaseFeedback(input: DatabaseFeedbackOptions): DatabaseFeedbackOwner {
  const {facade, close} = composeDatabaseFeedbackOwner(input);
  return {...facade, close};
}
