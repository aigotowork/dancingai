import type { IssueRecord, IssueSummary } from "@dancingai/inspection-contracts/protocol";
import { getReviewScope, sameReviewScope } from "./access.js";
import { ISSUE_PAGE_LIMIT, type IssueQueueView } from "./contracts.js";
import type { IssueWorkspaceState as DevtoolsState } from "./model.js";

/** Project bounded canonical pages without manufacturing an aggregate wire response. */
export function projectIssueQueue(state: DevtoolsState, loadedSearch = ""): IssueQueueView {
  const { queue, list, selectedIssueId } = state.issues;
  const scope = getReviewScope(state);
  const pages =
    queue.pages.length > 0
      ? queue.pages
      : (list.status === "ready" || list.status === "empty") && list.data.status !== "unavailable"
        ? [list.data]
        : [];
  const currentPages = pages.filter((page) => sameReviewScope(page, scope));
  const summaries = new Map<string, Readonly<IssueSummary>>();
  for (const page of currentPages) {
    for (const issue of page.issues) {
      if (!sameReviewScope(issue.scope, scope)) continue;
      const previous = summaries.get(issue.id);
      if (!previous || issue.revision > previous.revision) summaries.set(issue.id, issue);
    }
  }
  const loaded = [...summaries.values()];
  const search = loadedSearch.trim().toLocaleLowerCase();
  const items = search
    ? loaded.filter((issue) =>
        [issue.id, issue.annotation?.content, issue.component?.displayName].some((value) =>
          value?.toLocaleLowerCase().includes(search),
        ),
      )
    : loaded;
  const last = currentPages.at(-1);
  const capped = currentPages.length >= ISSUE_PAGE_LIMIT && last?.nextCursor !== undefined;
  let message: string | null = null;
  if (state.connection.status !== "connected") message = "Connect to load current Issues.";
  else if (scope === null) message = "Choose a current connection to load Issues.";
  else if (list.status === "idle") message = "No Issues requested.";
  else if (list.status === "loading")
    message = queue.requestKind === "append" ? "Loading more Issues…" : "Refreshing Issues…";
  else if (list.status === "error")
    message = `${queue.requestKind === "append" ? "Load more" : "Refresh"} failed${loaded.length ? "; showing previous results" : ""}: ${list.failure.message}`;
  else if (
    (list.status === "ready" || list.status === "empty") &&
    list.data.status === "unavailable"
  )
    message = `Issue service unavailable${loaded.length ? "; showing previous results" : ""}: ${list.data.message}`;
  else if (!items.length)
    message = search
      ? `No matches among ${loaded.length} loaded Issues.`
      : "No matches for these filters.";
  const canAppend =
    scope !== null &&
    list.status !== "loading" &&
    !(list.status === "error" && queue.requestKind === "replace") &&
    !((list.status === "ready" || list.status === "empty") && list.data.status === "unavailable");
  return {
    query: queue.query,
    items,
    loadedCount: loaded.length,
    hasMore: canAppend && last?.nextCursor !== undefined && !capped,
    capped,
    loading: list.status === "loading" ? queue.requestKind : null,
    failure: list.status === "error" ? list.failure : null,
    message,
    outsideResults:
      selectedIssueId !== null &&
      selectedCanonicalIssue(state) !== null &&
      !items.some((item) => item.id === selectedIssueId),
  };
}

/** A selected record must match trusted scope independently of queue membership. */
export function selectedCanonicalIssue(state: DevtoolsState): Readonly<IssueRecord> | null {
  const { trace, selectedIssueId } = state.issues;
  const issue =
    trace.status === "ready" && trace.data.status === "found"
      ? trace.data.trace.issue
      : state.issues.record;
  if (!issue) return null;
  return issue.id === selectedIssueId && sameReviewScope(issue.scope, getReviewScope(state))
    ? issue
    : null;
}
