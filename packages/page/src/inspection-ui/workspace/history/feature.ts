import {
  type GetPersistentIssueScopesParams,
  type GetPersistentIssuesParams,
  type GetPersistentIssueTraceParams,
  isGetPersistentIssuesParams,
  isGetPersistentIssueTraceParams,
} from "@dancingai/inspection-contracts/protocol";
import { applicationValidationError } from "../failure.js";
import {
  HISTORY_PAGE_LIMIT,
  HISTORY_PAGE_SIZE,
  type HistoryAdmission,
  type HistoryContext,
  type HistoryIssuesResult,
  type HistoryPageRequest,
  type HistoryScopesResult,
  type HistoryTraceResult,
  type IssueHistoryCommands,
  type IssueHistoryState,
} from "./contracts.js";
import { retainedIssues, retainedScopes } from "./projection.js";
import { requestRecovery } from "./request.js";
import { sameHistoryAdmission, sameRetainedScope } from "./scope.js";
import { createInitialIssueHistory } from "./state.js";

/** Shared traversal and request state; hosts provide admitted, validated read bindings. */
export function createIssueHistoryFeature<A extends HistoryAdmission>(
  context: HistoryContext<A>,
): IssueHistoryCommands {
  const read = context.getHistory;
  const update = (patch: Partial<IssueHistoryState<A>>) =>
    context.setHistory({ ...read(), ...patch });

  async function scopes(kind: "replace" | "append") {
    const previous = read().scopes;
    if (previous.resource.status === "loading") return;
    const cursor = kind === "append" ? nextPageCursor(previous) : undefined;
    if (kind === "append" && cursor === undefined) return;
    const params: GetPersistentIssueScopesParams = {
      limit: HISTORY_PAGE_SIZE,
      ...(cursor ? { cursor } : {}),
    };
    await requestRecovery<A, GetPersistentIssueScopesParams, HistoryScopesResult<A>>(context, {
      run: context.reads.scopes,
      params,
      read: (state) => state.scopes,
      valid: () => true,
      subjectCurrent: () => true,
      commit: (query) => {
        const result =
          query.resource.status === "ready" || query.resource.status === "empty"
            ? query.resource.data
            : null;
        const pages =
          result !== null && "scopes" in result
            ? appendPage(previous.pages, result, kind)
            : result === null
              ? previous.pages
              : [];
        update({ scopes: { ...query, kind, pages } });
      },
    });
  }

  async function issues(kind: "replace" | "append") {
    const history = read();
    const scope = history.selectedScope;
    if (scope === null || history.issues.resource.status === "loading") return;
    const cursor = kind === "append" ? nextPageCursor(history.issues) : undefined;
    if (kind === "append" && cursor === undefined) return;
    const params: GetPersistentIssuesParams = {
      selector: scope.selector,
      ...history.query,
      limit: HISTORY_PAGE_SIZE,
      ...(cursor ? { cursor } : {}),
    };
    await requestRecovery<A, GetPersistentIssuesParams, HistoryIssuesResult<A>>(context, {
      run: context.reads.issues,
      params,
      read: (state) => state.issues,
      valid: (value) =>
        !("retainedScope" in value) || sameRetainedScope(value.retainedScope, scope.scope),
      subjectCurrent: (state) => state.selectedScope === scope && state.query === history.query,
      commit: (query) => {
        const result =
          query.resource.status === "ready" || query.resource.status === "empty"
            ? query.resource.data
            : null;
        const pages =
          result !== null && "issues" in result
            ? appendPage(history.issues.pages, result, kind)
            : result === null
              ? history.issues.pages
              : [];
        update({ issues: { ...query, kind, pages } });
      },
    });
  }

  async function trace() {
    const history = read();
    const scope = history.selectedScope;
    if (
      scope === null ||
      history.selectedIssueId === null ||
      history.trace.resource.status === "loading"
    )
      return;
    const params: GetPersistentIssueTraceParams = {
      selector: scope.selector,
      issueId: history.selectedIssueId,
      limit: 100,
    };
    if (!isGetPersistentIssueTraceParams(params))
      throw applicationValidationError("Invalid retained Issue selection");
    await requestRecovery<A, GetPersistentIssueTraceParams, HistoryTraceResult<A>>(context, {
      run: context.reads.trace,
      params,
      read: (state) => state.trace,
      valid: (value) =>
        (!("retainedScope" in value) || sameRetainedScope(value.retainedScope, scope.scope)) &&
        (value.status !== "found" ||
          history.selectedIssueRevision === null ||
          value.trace.issue.revision === history.selectedIssueRevision),
      subjectCurrent: (state) =>
        state.selectedScope === scope && state.selectedIssueId === params.issueId,
      commit: (query) => update({ trace: query }),
    });
  }

  return {
    refreshRetainedScopes: () => scopes("replace"),
    loadMoreRetainedScopes: () => scopes("append"),
    async selectRetainedScope(selector) {
      context.assertActive();
      const history = read();
      if (
        selector !== null &&
        !sameHistoryAdmission(history.scopes.authorization, context.getAuthorization())
      )
        return;
      const scope =
        selector === null
          ? null
          : retainedScopes(history).find(
              (item) => item.selector.retainedSessionId === selector.retainedSessionId,
            );
      if (scope === undefined) {
        update({
          notice:
            "Retained scope is not in the loaded discovery window. Load more scopes or refresh, then choose a returned scope.",
        });
        return;
      }
      update({ ...createInitialIssueHistory<A>(), scopes: history.scopes, selectedScope: scope });
      if (scope !== null) await issues("replace");
    },
    async setRetainedIssueQuery(query) {
      const scope = read().selectedScope;
      if (scope === null) return;
      if (!isGetPersistentIssuesParams({ selector: scope.selector, ...query }))
        throw applicationValidationError("Invalid retained Issue query");
      update({ query: Object.freeze({ ...query }), issues: createInitialIssueHistory<A>().issues });
      await issues("replace");
    },
    refreshRetainedIssues: () => issues("replace"),
    loadMoreRetainedIssues: () => issues("append"),
    async selectRetainedIssue(issueId) {
      context.assertActive();
      update({
        selectedIssueId: issueId,
        selectedIssueRevision:
          retainedIssues(read()).find((item) => item.id === issueId)?.revision ?? null,
        trace: createInitialIssueHistory<A>().trace,
      });
      if (issueId !== null) await trace();
    },
    refreshRetainedIssueTrace: trace,
  };
}

function nextPageCursor<P, R, Page extends { nextCursor?: string }>(
  request: HistoryPageRequest<P, R, Page, HistoryAdmission>,
): string | undefined {
  return request.pages.length < HISTORY_PAGE_LIMIT ? request.pages.at(-1)?.nextCursor : undefined;
}

function appendPage<Page extends { nextCursor?: string }>(
  pages: readonly Readonly<Page>[],
  page: Readonly<Page>,
  kind: "replace" | "append",
): readonly Readonly<Page>[] {
  if (kind === "replace") return [page];
  if (
    page.nextCursor !== undefined &&
    pages.some((previous) => previous.nextCursor === page.nextCursor)
  ) {
    throw applicationValidationError(
      "Retained Issue cursor repeated; refresh to restart traversal",
    );
  }
  return [...pages, page];
}
