import type {
  EvidenceScope,
  GetIssuesParams,
  IssueListResult,
  IssueRecord,
  IssueSummary,
  IssueTrace,
} from "@dancingai/inspection-contracts/protocol";
import type { DevtoolsFailure, IssueContextQuery } from "./model.js";

/** Local query intent; pagination is exclusively application-owned. */
export type IssueQuery = Readonly<Omit<GetIssuesParams, "cursor">>;
export const ISSUE_PAGE_SIZE = 50;
export const ISSUE_PAGE_LIMIT = 10;

export interface IssueQueueState {
  readonly query: IssueQuery;
  readonly scope: Readonly<EvidenceScope> | null;
  readonly pages: readonly Readonly<IssueListResult>[];
  readonly requestKind: "replace" | "append";
}

export interface IssueQueueView {
  readonly query: IssueQuery;
  readonly items: readonly Readonly<IssueSummary>[];
  readonly loadedCount: number;
  readonly hasMore: boolean;
  readonly capped: boolean;
  readonly loading: "replace" | "append" | null;
  readonly failure: DevtoolsFailure | null;
  readonly message: string | null;
  readonly outsideResults: boolean;
}

/** Already-loaded facts only; no transport or collection callback can enter this formatter. */
export interface LoadedIssueHandoff {
  readonly source?: "live" | "retained";
  readonly issue: Readonly<IssueRecord>;
  readonly trace: Readonly<IssueTrace>;
  readonly context: IssueContextQuery;
  readonly screenshotLoaded: boolean;
  readonly recordUrl?: string;
}
