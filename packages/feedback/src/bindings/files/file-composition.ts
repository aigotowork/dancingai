import {composeFeedbackConversations} from '../../services/conversations.js';
/** @aiPurpose Compose exact Storage reads and indexed Feedback queries under one Node owner. */
import {resolveFileFeedbackWorkspace, openFileFeedbackStore, fileFeedbackPath, fileFeedbackAddress, fileFeedbackSiblingAddress, isFileFeedbackCandidate, resolveFileFeedbackAddress, fileFeedbackDirectory} from '../../storage/files/index.js';
import type {FileWorkspaceInput, FileFeedbackWorkspace, FileFeedbackScope} from '../../storage/files/index.js';
import type {QueryBudgets} from '@icomment/xschema';
import {composeFeedbackRecords} from '../../services/records.js';
import type {CurrentFileQueryInput} from './query/facade.js';
import type {CurrentFeedbackService, CurrentFeedbackQueries, CurrentQueryResponse, CurrentRecordSummary} from '../../services/contracts.js';
import {absorb} from './query/read.js';
import type {CurrentBytesStore, CurrentCollectionWriter, CurrentDocumentWriter, CurrentFailure} from '../../model/model/index.js';
import {discussionRoot} from '../../services/discussion.js';
import {currentReference, fileFeedbackReferences as references} from './references.js';
import {createFileFeedbackPlacement} from './placement.js';
import {createFeedbackWriteLane} from '../../services/write-lane.js';
import {composeFeedbackCreation} from '../../services/creation.js';
import type {CurrentDirectoryQuery} from '../../services/creation-contracts.js';
import {admitFeedbackCreation} from '../../services/creation-admission.js';
import type {CreationAdmission, FeedbackCreation, DecisionAdmission, DiscussionAncestorObserver, FeedbackFacade} from '../../services/facade-contracts.js';
import type {CurrentFileResources} from '../../services/resource-contracts.js';
import {composeFeedbackResources} from '../../services/resources.js';
import {withDirectReader} from './direct.js';
import {observeFileDiscussion} from './discussion-ancestry.js';
import type {CurrentFileIndexOptions} from './owner-contracts.js';
import {composeCurrentFeedbackDecisions} from '../../services/decisions/index.js';
import type {CurrentFeedbackDecisions} from '../../services/decisions/index.js';
import {appendCurrentShareResponse} from '../../services/sharing/responses/index.js';
import type {CurrentShareResponseWriter} from '../../services/sharing/responses/index.js';
import {composeCurrentImporting} from '../../services/importing/index.js';
import type {CurrentImporting} from '../../services/importing/index.js';
import {createFileImportPlacement} from './import-placement.js';

/** @aiPurpose Preserve the original file admission type as a common-contract alias. @aiUsage The same decision boundary is shared with other bindings; file material remains explicitly optional. */
export type CurrentFileDecisionAdmission = DecisionAdmission;

/** @aiPurpose Expose direct record operations and current commands alongside indexed discovery. @aiUsage Facades borrow their owner's lifetime and are revoked when its configuration changes. */
export type CurrentFileFeedback = Omit<FeedbackFacade, 'workspace' | 'readingScope'> & {
  workspace: FileFeedbackWorkspace;
  readingScope: FileFeedbackScope;
  observeDiscussionAncestors: DiscussionAncestorObserver;
};
export type {FileWorkspaceInput} from '../../storage/files/index.js';
/** @aiPurpose Supply finite source budgets and an optional lazy index policy. @aiUsage Direct reads use scan admission but never enumerate the scan. Configuration is re-resolved only at creation/bind. */
export type CurrentFileFeedbackInput = FileWorkspaceInput & {budgets?: QueryBudgets; query?: CurrentFileIndexOptions};
// This process-owned lane is shared by every file facade, including overlapping roots.
// Individual facade owners drain their admitted calls; they do not close the shared lane.
const fileWriteLane = createFeedbackWriteLane();
const currentFileWrite = fileWriteLane.write;
const MiB = 1024 * 1024;
/** @aiPurpose Keep every default composition finite, including callers that supply no budgets. */
export const currentFileReadBudgets = Object.freeze({max_file_bytes: 8 * MiB, max_total_bytes: 64 * MiB, max_cell_bytes: 2 * MiB,
  max_result_bytes: 8 * MiB, max_response_bytes: 12 * MiB, max_sources: 1000, max_diagnostics: 100});
/** @aiPurpose Resolve configuration without walking directories or opening query resources. */
export async function prepareFileFeedback(input: CurrentFileFeedbackInput) {
  const workspace = await resolveFileFeedbackWorkspace(input), files = openFileFeedbackStore(workspace), readingScope = workspace.scan;
  const queryInput: CurrentFileQueryInput = {workspace: workspace.root, selection: {include: [...readingScope.include], exclude: [...readingScope.exclude]}, budgets: {...currentFileReadBudgets, ...input.budgets},
    isRecordPath: address => isFileFeedbackCandidate(workspace, address)};
  return {workspace, readingScope, files, queryInput};
}

/** @aiPurpose Compose operations from exact readers and an owner-provided query adapter. @aiUsage Read operations share one carrier cache each; writes retain the existing single-writer lane and original mutation ports. */
export function composeFileFeedback(prepared: Awaited<ReturnType<typeof prepareFileFeedback>>, queries: CurrentFeedbackQueries,
  listSubtree: (input: CurrentDirectoryQuery) => Promise<CurrentQueryResponse<CurrentRecordSummary>>,
  writer: CurrentDocumentWriter = prepared.files, collections: CurrentCollectionWriter = prepared.files,
  bytes: CurrentBytesStore = prepared.files): Omit<CurrentFileFeedback, 'observeCurrent'> {
  const {workspace, readingScope} = prepared;
  const placement = createFileFeedbackPlacement(workspace);
  const write = <T>(action: Parameters<typeof withDirectReader<T>>[1]) => currentFileWrite(() => withDirectReader(prepared, action));
  const service: CurrentFeedbackService = {queries,
    create: (...args) => write(direct => composeFeedbackRecords({reader: direct.reader, writer, queries, references}).create(...args)),
    edit: (...args) => write(direct => composeFeedbackRecords({reader: direct.reader, writer, queries, references}).edit(...args)),
    setStatus: (...args) => write(direct => composeFeedbackRecords({reader: direct.reader, writer, queries, references}).setStatus(...args)),
    setMembers: (...args) => write(direct => composeFeedbackRecords({reader: direct.reader, writer, queries, references}).setMembers(...args)),
    remove: (...args) => write(direct => composeFeedbackRecords({reader: direct.reader, writer, queries, references}).remove(...args)),
  };
  // Nested creation uses the unqueued service: the complete top-level intent already owns the write lane.
  const creation = <T>(action: (value: ReturnType<typeof composeFeedbackCreation>) => Promise<T>) => write(direct =>
    action(composeFeedbackCreation({reader: direct.reader, writer, collections, references, placement, service: composeFeedbackRecords({reader: direct.reader, writer, queries, references})})));
  function creationWithAdmission(admit: CreationAdmission): FeedbackCreation {
    const admitted = admitFeedbackCreation(writer, collections, admit);
    const records = (reader: Parameters<typeof composeFeedbackRecords>[0]['reader']) => composeFeedbackRecords({reader, writer: admitted.writer, queries, references});
    return {
      create: (...args) => {const snapshot = structuredClone(args); return write(direct => records(direct.reader).create(...snapshot));},
      createAnnotation: input => {const snapshot = structuredClone(input); return write(direct => composeFeedbackCreation({reader: direct.reader,
        writer: admitted.writer, collections: admitted.collections, references, placement, service: records(direct.reader)}).createAnnotation(snapshot));},
    };
  }
  const resources = <T>(action: (value: CurrentFileResources) => Promise<T>, mutate = false) => {
    const operation = () => withDirectReader(prepared, direct => action(composeFeedbackResources({reader: direct.reader, writer, references, placement,
      bytes: {readBytes: (path, limit) => direct.reader.readBytes(path, limit), createBytes: bytes.createBytes.bind(bytes)},
      readLocation: (location, limit) => location.kind === 'file' ? direct.reader.readBytes(location.file, limit)
        : Promise.resolve({ok: false, error: {code: 'invalid_input', address: location.key, message: 'A blob key requires its original blob storage; file storage cannot resolve it as a file.'}}),
      service: composeFeedbackRecords({reader: direct.reader, writer, queries, references})})));
    return mutate ? currentFileWrite(operation) : operation();
  };
  // Each basis comparison observes fresh bytes; sharing a cached direct reader across the full action would hide edits.
  function decisionsWithAdmission(admit?: CurrentFileDecisionAdmission): CurrentFeedbackDecisions {
    const failure = (cause: unknown, address: string): CurrentFailure => ({code: 'out_of_scope', address, message: cause instanceof Error ? cause.message : String(cause)});
    const handling = composeCurrentFeedbackDecisions({reader: {async read(address) {
      try {await admit?.({kind: 'read', address}); const result = await withDirectReader(prepared, direct => direct.reader.read(address)); await admit?.({kind: 'read', address}); return result;}
      catch (cause) {return {ok: false, error: failure(cause, address)};}
    }}, writer: {async create(document) {
      try {await admit?.({kind: 'create', address: document.address});} catch (cause) {return {ok: false, effect: 'none', error: failure(cause, document.address)};}
      return writer.create(document);
    }}, async setStatus(address, status, expected) {
      try {await admit?.({kind: 'setStatus', address});} catch (cause) {return {ok: false, effect: 'none', error: failure(cause, address)};}
      return withDirectReader(prepared, direct => composeFeedbackRecords({reader: direct.reader, writer: {...writer, async updateIf(value, patch, fingerprint) {
        try {await admit?.({kind: 'setStatus', address: value});} catch (cause) {return {ok: false, effect: 'none', error: failure(cause, value)};}
        return writer.updateIf ? writer.updateIf(value, patch, fingerprint) : {ok: false, effect: 'none', error: {code: 'io_error', address: value, message: 'Conditional status writes are unavailable.'}};
      }}, queries, references}).setStatus(address, status, expected));
    }, reference: currentReference, async readResource(address, options) {
      try {
        await admit?.({kind: 'readResource', address});
        const descriptor = await resources(value => value.describeResource(address));
        if (!descriptor.ok) return descriptor;
        const file = descriptor.value.location.kind === 'file' ? descriptor.value.location.file : undefined;
        await admit?.({kind: 'readResource', address, ...(file ? {file} : {})});
        const result = await resources(value => value.readResource(address, options));
        await admit?.({kind: 'readResource', address, ...(result.ok && result.value.state === 'bytes' && 'file' in result.value ? {file: result.value.file} : {})});
        return result;
      } catch (cause) {return {ok: false, error: failure(cause, address)};}
    }});
    return {...handling,
      report: input => {const snapshot = structuredClone(input); return currentFileWrite(() => handling.report(snapshot));},
      decide: input => {const snapshot = structuredClone(input); return currentFileWrite(() => handling.decide(snapshot));}};
  }
  const shareResponses: CurrentShareResponseWriter = {
    readTarget: address => withDirectReader(prepared, direct => direct.reader.read(address)),
    append: input => {const snapshot = structuredClone(input); return write(direct => appendCurrentShareResponse({reader: direct.reader, writer}, snapshot));},
  };
  const importService = composeCurrentImporting({placement: createFileImportPlacement(workspace), writer,
    reader: {read: address => withDirectReader(prepared, direct => direct.reader.read(address))},
    bytes: {readBytes: (address, limit) => withDirectReader(prepared, direct => direct.reader.readBytes(address, limit)), createBytes: bytes.createBytes.bind(bytes)}});
  const importing: CurrentImporting = {preview: importService.preview,
    submit: input => {const snapshot = structuredClone(input); return currentFileWrite(() => importService.submit(snapshot));}};
  const paths = {relative: (absolutePath: string) => fileFeedbackPath(workspace, absolutePath), place: (value: Parameters<FeedbackFacade['paths']['place']>[0]) => fileFeedbackAddress(workspace, value),
    sibling: (value: Parameters<FeedbackFacade['paths']['sibling']>[0]) => fileFeedbackSiblingAddress(workspace, value), resolve: (value: string, directory?: string) => resolveFileFeedbackAddress(workspace, value, directory), reference: currentReference};
  const conversationReader = {read: (address: string) => withDirectReader(prepared, direct => direct.reader.read(address))};
  const listDirectory: FeedbackFacade['listDirectory'] = async input => {
    if (!(input.recursive || input.pageAnchor || input.indexed)) return withDirectReader(prepared, direct => direct.listDirectory(input));
    const result = await listSubtree(input);
    const admit = input.admit;
    if ('error' in result || !admit) return result;
    return withDirectReader(prepared, async direct => {
      const items: CurrentRecordSummary[] = [];
      const answer = {...result, items};
      for (const summary of result.items) {
        if (!summary.fingerprint) {
          answer.coverage.complete = false;
          continue;
        }
        const observed = await direct.hydrate(summary.address, summary.fingerprint);
        if ('error' in observed) {
          answer.coverage.complete = false;
          continue;
        }
        absorb(answer, observed);
        const read = observed.items[0];
        if (read?.state !== 'valid' || read.record.metadata.schema !== summary.schema) {
          answer.coverage.complete = false;
          continue;
        }
        if (await admit(read.record)) items.push(summary);
      }
      return answer;
    });
  };
  const rawConversations = composeFeedbackConversations({reader: conversationReader, writer, bytes, references, placement, paths, queries, listDirectory});
  const conversationWrite = <A, O, R>(operation: (input: A, options?: O) => Promise<R>) => (input: A, options?: O) => {
    const snapshot = structuredClone(input); return currentFileWrite(() => operation(snapshot, options));
  };
  const conversations = {...rawConversations, create: conversationWrite(rawConversations.create), append: conversationWrite(rawConversations.append),
    submit: conversationWrite(rawConversations.submit), reply: conversationWrite(rawConversations.reply)};
  return {workspace, readingScope, conversations, service, creationWithAdmission, shareResponses, importing, decisions: decisionsWithAdmission(), decisionsWithAdmission, records: {read: queries.read, reviewMembers: queries.reviewMembers},
    discussionRoot: (address, admits) => withDirectReader(prepared, direct => discussionRoot(direct.reader, address, references, undefined, admits)),
    observeDiscussionAncestors: (input, options) => {
      const selection = structuredClone(input);
      return withDirectReader(prepared, direct => observeFileDiscussion(direct, selection, options));
    },
    createAnnotation: input => creation(value => value.createAnnotation(input)), createReply: input => creation(value => value.createReply(input)),
    importResource: input => {const snapshot = structuredClone(input); return resources(value => value.importResource(snapshot), true);},
    describeResource: address => resources(value => value.describeResource(address)),
    readResource: (address, options) => resources(value => value.readResource(address, options)),
    resources: address => resources(value => value.resources(address)),
    attachResource: (owner, resource) => resources(value => value.attachResource(owner, resource), true),
    detachResource: (owner, resource) => resources(value => value.detachResource(owner, resource), true),
    materials: (address, options) => withDirectReader(prepared, direct => direct.materials(address, options)),
    listDirectory,
    handoff(input, directory) {const address = resolveFileFeedbackAddress(workspace, input, directory); return {workspace: workspace.root, address, directory: fileFeedbackDirectory(workspace, address)};},
    paths,
  };
}
