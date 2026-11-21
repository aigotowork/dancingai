/** @aiPurpose Define bounded, exact historical reading independently of legacy write services. */
import type {Annotation, AnnotationResolutionRecord, ByteManifest, Evidence, EvidenceContent, EvidenceRef, FrozenAnnotation, JsonValue, PacketBundle, Project, Resource, Resolution, Review, Revision, SourceConnection, Thread} from '../model/index.js';

/** @aiPurpose Preserve canonical historical values. @aiUsage Versions are provider record versions, including 1 for immutable records; never infer the newest version. */
export type HistoryValues = {sourceConnection: SourceConnection; resource: Resource; revision: Revision; evidence: Evidence; annotation: Annotation; thread: Thread; review: Review; packetBundle: PacketBundle; resolutionRecord: AnnotationResolutionRecord; resolution: Resolution};
export type HistoryKind = keyof HistoryValues;
export type HistoryAddress = {kind: HistoryKind; id: string; version: number};
export type HistoryRecord<K extends HistoryKind = HistoryKind> = {address: HistoryAddress & {kind: K}; value: HistoryValues[K]};
export type HistoryFailure = {status: 'unavailable'; reason: 'missing' | 'integrity' | 'unsupported' | 'limit' | 'closed' | 'invalid' | 'io'; description: string};
export type HistoryResult<T> = {status: 'available'; value: T} | HistoryFailure;
export type HistoryPage = {records: readonly HistoryRecord[]; nextOffset: number | null; total: number};
export type HistorySelection = {sourceId: string; backend: 'filesystem' | 'sqlite'; snapshotId: string; project: Project};
export type HistoryReviewSlot = {basis: FrozenAnnotation; result: HistoryResult<Annotation>};
export type HistoryEvidence = {ref: EvidenceRef; evidence: Evidence; representation: {kind: 'content'; content: EvidenceContent} | {kind: 'bytes'; bytes: Uint8Array; manifest: ByteManifest}};
/** @aiPurpose Read one explicitly supplied provider snapshot; absent receipts never prove non-execution. @aiUsage Host authority selects the local source and project. Metadata is pinned on open; close revokes future reads and drains accepted byte reads. No method writes, collects, repairs, replays, or joins current files. */
export interface FeedbackHistoryReader {
  readonly selection: HistorySelection;
  list(input: {kind?: HistoryKind; id?: string; annotationId?: string; resourceId?: string; workflow?: string; versions?: 'all' | 'heads'; offset?: number; limit?: number}): HistoryResult<HistoryPage>;
  /** Reads the provider's original head in this pinned copy, never current live state. */
  head<K extends HistoryKind>(address: {kind: K; id: string}): HistoryResult<HistoryRecord<K>>;
  read<K extends HistoryKind>(address: HistoryAddress & {kind: K}): HistoryResult<HistoryRecord<K>>;
  review(address: HistoryAddress & {kind: 'review'}): HistoryResult<{review: Review; slots: readonly HistoryReviewSlot[]}>;
  evidence(input: {owner: HistoryAddress & {kind: 'annotation' | 'packetBundle' | 'resolutionRecord'}; ref: EvidenceRef}): Promise<HistoryResult<HistoryEvidence>>;
  receipt(key: {actorId: string; operation: string; clientMutationId: string}): HistoryResult<{observation: 'recorded'; retained: JsonValue} | {observation: 'unknown'}>;
  close(): Promise<void>;
}
/** @aiPurpose Limit opening and every byte read. @aiUsage SQLite input must be a closed, checkpointed copy; nonempty WAL is refused, never silently skipped. Source IDs are host-owned stable labels, not path discovery. */
export type OpenFeedbackHistory = {sourceId: string; backend: 'filesystem' | 'sqlite'; dataDirectory: string; projectId: string; limits?: {metadataBytes?: number; records?: number; commits?: number; evidenceBytes?: number}};
