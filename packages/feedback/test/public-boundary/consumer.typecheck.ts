/** @aiPurpose Check current public declarations with strict library checking and no retired writer dependencies. */
import type {StorageOptions, LocalMetadataOptions} from '@dancingai/feedback/storage/options';
import type {StorageOptions as RootStorageOptions} from '@dancingai/feedback/storage';
import type {ProjectScope} from '@dancingai/feedback/scope';
import {composeFeedbackRecords, type ProjectStoreTarget} from '@dancingai/feedback';
import type {BridgePeer, BridgeLimits, BridgeScope} from '@dancingai/feedback/clients/bridge';
import type {BridgePeer as DirectPeer} from '@dancingai/feedback/clients/bridge/contracts';
import {readPacketPages} from '@dancingai/feedback/clients';
import type {CurrentSummarySelection} from '@dancingai/feedback/service';
import {openFeedbackHistory} from '@dancingai/feedback/history-reading/node';
import {openProductIntentHistory} from '@dancingai/feedback/intent-history/node';
import {createFeedback, createFileImportPlacement, type FeedbackInput, type FileFeedbackInput, type FileFeedbackOwner, type SqliteFeedbackInput, type FeedbackOwner} from '@dancingai/feedback/node';
import type {FileFeedbackWorkspace} from '@dancingai/feedback/storage/files';
import {composeCurrentImporting, type ImportPlacement, type CurrentImportPorts} from '@dancingai/feedback/importing';
import type {CreationAdmission, FeedbackCreation, FeedbackFacade, FeedbackService, FeedbackQueries, FeedbackQueryOptions, FeedbackQueryResponse, FeedbackRead} from '@dancingai/feedback/service';

export function borrowed(scope: ProjectScope, options: StorageOptions, peer: DirectPeer, limits: BridgeLimits) {
  const original: RootStorageOptions = options;
  const metadata: LocalMetadataOptions = original;
  const target: ProjectStoreTarget = {...scope, backend: options.backend, dataDir: options.dataDir};
  const channel: BridgePeer = peer;
  const bridgeScope: BridgeScope = scope;
  return {metadata, target, channel, bridgeScope, limits};
}

export const directorySelections: CurrentSummarySelection[] = [
  {kind: 'annotations', match: 'directory', directory: '.'},
  {kind: 'annotations', match: 'subtree', directory: 'apps/agents'},
  // @ts-expect-error Ownership queries require a directory, not the file-context field.
  {kind: 'annotations', match: 'directory', file: 'apps/agents'},
];

export const fileInput: FileFeedbackInput = {cwd: '/workspace', storage: {kind: 'files'}, configFile: false,
  placement: {directory: '.feedback', format: 'yaml'}, scan: {include: ['.'], exclude: []}, query: {index: 'memory'}};
export const sqliteInput: SqliteFeedbackInput = {cwd: '/workspace', storage: {kind: 'sqlite', database: '/data/feedback.sqlite', busyTimeoutMs: 1000}, configFile: false, maxRecords: 500};
export const selectedInputs: FeedbackInput[] = [fileInput, sqliteInput];

export function publicFactoryInputs() {
  const files: Promise<FileFeedbackOwner> = createFeedback(fileInput);
  const sqlite: Promise<FeedbackOwner> = createFeedback(sqliteInput);
  // @ts-expect-error Construction requires explicit storage selection.
  createFeedback({cwd: '/workspace'});
  // @ts-expect-error A SQLite authority requires its actual database location.
  createFeedback({cwd: '/workspace', storage: {kind: 'sqlite'}});
  // @ts-expect-error SQLite does not consume a file configuration path.
  createFeedback({cwd: '/workspace', storage: {kind: 'sqlite', database: '/data/f.db'}, configFile: 'feedback.yaml'});
  // @ts-expect-error SQLite has no file placement rule.
  createFeedback({cwd: '/workspace', storage: {kind: 'sqlite', database: '/data/f.db'}, placement: {directory: '.feedback'}});
  // @ts-expect-error SQLite has no file discovery scan.
  createFeedback({cwd: '/workspace', storage: {kind: 'sqlite', database: '/data/f.db'}, scan: {include: ['.']}});
  // @ts-expect-error SQLite has no file index refresh policy.
  createFeedback({cwd: '/workspace', storage: {kind: 'sqlite', database: '/data/f.db'}, query: {index: 'memory'}});
  // @ts-expect-error File selection cannot carry database options.
  createFeedback({cwd: '/workspace', storage: {kind: 'files', database: '/data/f.db'}});
  return {files, sqlite};
}

export function fileImportPorts(workspace: FileFeedbackWorkspace, ports: Omit<CurrentImportPorts, 'placement'>) {
  const placement: ImportPlacement = createFileImportPlacement(workspace);
  const importing = composeCurrentImporting({...ports, placement});
  // @ts-expect-error The common composition requires an explicit placement port.
  composeCurrentImporting({...ports, workspace});
  return importing;
}

export function commonTypes(service: FeedbackService, options: FeedbackQueryOptions): Promise<FeedbackQueryResponse<FeedbackRead>> {
  const queries: FeedbackQueries = service.queries;
  return queries.read('record', options);
}

/** Original signatures and write results are identical for the finite admitted creation surface. */
export function admittedCreation(feedback: FeedbackFacade, admit: CreationAdmission): FeedbackCreation {
  const creation = feedback.creationWithAdmission(admit);
  const create: FeedbackService['create'] = creation.create;
  const createAnnotation: FeedbackFacade['createAnnotation'] = creation.createAnnotation;
  // @ts-expect-error This finite surface does not grant edits or another write policy.
  creation.setStatus;
  return {create, createAnnotation};
}

export const selected = {composeFeedbackRecords, createFeedback, openFeedbackHistory, openProductIntentHistory, readPacketPages};
