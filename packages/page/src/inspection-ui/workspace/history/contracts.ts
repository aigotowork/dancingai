import type {
  EvidenceScope,
  GetPersistentIssueScopesParams,
  GetPersistentIssueScopesResult,
  GetPersistentIssuesParams,
  GetPersistentIssuesResult,
  GetPersistentIssueTraceParams,
  GetPersistentIssueTraceResult,
  PersistentIssueListResult,
  PersistentIssueScopeDescriptor,
  PersistentIssueScopeListResult,
  PersistentIssueScopeSelector,
} from "@dancingai/inspection-contracts/protocol";
import type { DevtoolsResource } from "../model.js";

/** Current access and original retained scope are independent identities. */
export type LocalHistoryAdmission = {
  readonly kind: "local-project";
  readonly projectId: string;
  readonly instanceId: string;
  readonly authorityId: string;
};
export type HistoryAdmission = EvidenceScope | LocalHistoryAdmission;
export type HistoryResult<R, A extends HistoryAdmission = EvidenceScope> = R extends unknown
  ? Omit<R, "authorization"> & { readonly authorization: A }
  : never;
export type HistoryScopesResult<A extends HistoryAdmission = EvidenceScope> = HistoryResult<
  GetPersistentIssueScopesResult,
  A
>;
export type HistoryIssuesResult<A extends HistoryAdmission = EvidenceScope> = HistoryResult<
  GetPersistentIssuesResult,
  A
>;
export type HistoryTraceResult<A extends HistoryAdmission = EvidenceScope> = HistoryResult<
  GetPersistentIssueTraceResult,
  A
>;
export interface HistoryReadPort<A extends HistoryAdmission> {
  scopes(params: GetPersistentIssueScopesParams, authorization: A): Promise<HistoryScopesResult<A>>;
  issues(params: GetPersistentIssuesParams, authorization: A): Promise<HistoryIssuesResult<A>>;
  trace(params: GetPersistentIssueTraceParams, authorization: A): Promise<HistoryTraceResult<A>>;
}
/** Adapters validate canonical wire data before returning. The host revokes admission on authority loss. */
export interface HistoryContext<A extends HistoryAdmission = EvidenceScope> {
  readonly reads: HistoryReadPort<A>;
  getHistory(): IssueHistoryState<A>;
  setHistory(history: IssueHistoryState<A>): void;
  getAuthorization(): A | null;
  assertActive(): void;
  isDisposed(): boolean;
}

export const HISTORY_PAGE_SIZE = 50;
export const HISTORY_PAGE_LIMIT = 10;
export type RetainedIssueQuery = Pick<
  GetPersistentIssuesParams,
  "status" | "severity" | "componentId"
>;

/** Captures current authorization independently of the retained selector in params. */
export interface HistoryRequest<P, R, A extends HistoryAdmission = EvidenceScope> {
  readonly authorization: A | null;
  readonly params: Readonly<P> | null;
  readonly resource: DevtoolsResource<Readonly<R>>;
}

export interface HistoryPageRequest<P, R, Page, A extends HistoryAdmission = EvidenceScope>
  extends HistoryRequest<P, R, A> {
  readonly pages: readonly Readonly<Page>[];
  readonly kind: "replace" | "append";
}

export interface IssueHistoryState<A extends HistoryAdmission = EvidenceScope> {
  readonly notice: string | null;
  readonly scopes: HistoryPageRequest<
    GetPersistentIssueScopesParams,
    HistoryScopesResult<A>,
    HistoryResult<PersistentIssueScopeListResult, A>,
    A
  >;
  readonly selectedScope: Readonly<PersistentIssueScopeDescriptor> | null;
  readonly query: RetainedIssueQuery;
  readonly issues: HistoryPageRequest<
    GetPersistentIssuesParams,
    HistoryIssuesResult<A>,
    HistoryResult<PersistentIssueListResult, A>,
    A
  >;
  readonly selectedIssueId: string | null;
  readonly selectedIssueRevision: number | null;
  readonly trace: HistoryRequest<GetPersistentIssueTraceParams, HistoryTraceResult<A>, A>;
}

export interface IssueHistoryCommands {
  refreshRetainedScopes(): Promise<void>;
  loadMoreRetainedScopes(): Promise<void>;
  selectRetainedScope(selector: PersistentIssueScopeSelector | null): Promise<void>;
  setRetainedIssueQuery(query: RetainedIssueQuery): Promise<void>;
  refreshRetainedIssues(): Promise<void>;
  loadMoreRetainedIssues(): Promise<void>;
  selectRetainedIssue(issueId: string | null): Promise<void>;
  refreshRetainedIssueTrace(): Promise<void>;
}

export type IssueHistoryAction = {
  readonly type: "history.changed";
  readonly history: IssueHistoryState;
};
