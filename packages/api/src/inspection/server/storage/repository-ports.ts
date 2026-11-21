import type {RetainedAnnotation} from './annotation.js';
import type {
  GetIssueTraceParams,
  GetIssueTraceResult,
  IssueRecord,
  TimelineEvent,
} from "@dancingai/inspection-contracts/protocol";
import type { FoundationLimits, RecordKind, ServiceRecordMap } from "../domain/service-model.js";
import type { IssueStore, StorageScope, StoredResolutionMutation, TimelineStore } from "./types.js";

/**
 * @aiPurpose Bound one durable Review history query independently of transport and cursor encoding.
 * @aiUsage Use ascending time, UTF-8 runtime ID and UTF-8 record ID; limit includes any lookahead row.
 */
export interface EvidenceHistoryQuery {
  projectId: string;
  reviewSessionId: string;
  cutoff: number;
  after?: [number, string, string];
  limit: number;
}

/**
 * @aiPurpose Preserve the selected canonical evidence type through repository queries.
 * @aiUsage Select issues or timeline within the callback-scoped history capability.
 */
export interface EvidenceHistoryRecords {
  issues: IssueRecord;
  timeline: TimelineEvent;
}

/**
 * @aiPurpose Provide scoped repository capabilities with adapter-owned atomic commits.
 * @aiUsage Use only within the callback; read capabilities cannot mutate and all capabilities expire on return.
 */
export interface ServiceTransaction {
  /** Optional optimization; callers without this capability retain snapshot query semantics. */
  queryHistory?<K extends keyof EvidenceHistoryRecords>(
    kind: K,
    query: EvidenceHistoryQuery,
  ): Promise<EvidenceHistoryRecords[K][]>;
  /** Optional scoped trace read; absence uses the canonical evidence engine. */
  traceIssue?(scope: StorageScope, params: GetIssueTraceParams): Promise<GetIssueTraceResult>;
  /** Administrative traversal; only an unscoped repository callback may use it. */
  projectIds(): Promise<string[]>;
  get<K extends RecordKind>(
    kind: K,
    projectId: string,
    id: string,
  ): Promise<ServiceRecordMap[K] | undefined>;
  list<K extends RecordKind>(kind: K, projectId: string): Promise<ServiceRecordMap[K][]>;
  put<K extends RecordKind>(kind: K, record: ServiceRecordMap[K]): Promise<void>;
  remove(kind: RecordKind, projectId: string, id: string): Promise<void>;
  /** Requires a committed Review purge journal; preserves replay tombstones and other scopes. */
  purgeReviewEvidence(projectId: string, reviewSessionId: string, limit: number): Promise<number>;
  evidence(projectId: string): Promise<{
    issues: IssueStore;
    timeline: TimelineStore;
    records(): { issues: IssueRecord[]; timeline: TimelineEvent[] };
  }>;
  importState(state: RepositoryState): Promise<void>;
  getImportIdentity(): Promise<{ digest: string; mappingDigest: string } | undefined>;
  isEmpty(): Promise<boolean>;
}
export type ServiceRecords = { [K in RecordKind]: ServiceRecordMap[K][] };
export interface EvidenceState {
  issues: RetainedAnnotation[];
  timeline: TimelineEvent[];
  resolutionMutations: StoredResolutionMutation[];
}
export interface RepositoryState {
  records: ServiceRecords;
  evidence: EvidenceState;
  importDigest?: string;
  importMappingDigest?: string;
}
export interface ServerRepositories {
  readonly kind: "volatile" | "file" | "sqlite";
  readonly limits: FoundationLimits;
  open(): Promise<void>;
  dispose(): Promise<void>;
  read<T>(projectId: string | undefined, work: (tx: ServiceTransaction) => Promise<T>): Promise<T>;
  transaction<T>(
    projectId: string | undefined,
    work: (tx: ServiceTransaction) => Promise<T>,
  ): Promise<T>;
}
