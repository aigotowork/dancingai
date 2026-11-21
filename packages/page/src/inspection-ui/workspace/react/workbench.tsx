/** @aiPurpose Present original Inspection reads with bounded summaries and host-selected task language. */
import {useInspectionText} from "./language.js";
import { Button } from "../../presentation/foundation/index.js";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { ISSUE_PAGE_SIZE, projectIssueQueue } from "../index.js";
import type {
  IssueWorkspaceState as DevtoolsState,
  IssueWorkspaceView as DevtoolsViewModel,
} from "../model.js";
import { StandaloneIssues, type StandaloneIssuesCommands } from "./detail.js";
import { type IssueQueueCommands, StandaloneIssueQueue } from "./queue.js";

/**
 * @aiPurpose Compose the continuous Issue queue, selected detail and existing diagnostic access.
 * @aiUsage Mount once per trusted connection; keep mounted while other workspaces are hidden to preserve search and focus.
 * @aiLayout Wide shows queue and detail; narrow drills into detail and returns focus to the originating row or results heading.
 */
export function IssueWorkbench({
  state,
  viewModel,
  commands,
  narrow,
  onNewReview,
  active,
  components,
  detailActions,
  recordUrl,
}: {
  readonly state: DevtoolsState;
  readonly viewModel: DevtoolsViewModel;
  readonly commands: IssueQueueCommands &
    StandaloneIssuesCommands & { refreshReviewContext(): void };
  readonly narrow: boolean;
  readonly onNewReview?: () => void;
  readonly components: readonly { readonly id: string; readonly displayName: string }[];
  readonly detailActions?: ReactNode;
  readonly recordUrl?: string;
  readonly active: boolean;
}) {
  const text = useInspectionText();
  const [search, setSearch] = useState("");
  const [detailOpen, setDetailOpen] = useState(state.issues.selectedIssueId !== null);
  const [returnMessage, setReturnMessage] = useState("");
  const root = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const origin = useRef<string | null>(null);
  const previousSelection = useRef(state.issues.selectedIssueId);
  const focusTarget = useRef<"detail" | "queue" | null>(null);
  const autoContext = useRef<DevtoolsState["reviewInsights"]["context"] | null>(null);
  const contextQuery = state.reviewInsights.context;
  const record = viewModel.issues.record;
  const contextAccess = viewModel.review.insightAccess.context;
  const queue = projectIssueQueue(state, search);
  function selectIssue(id: string | null) {
    origin.current = id;
    focusTarget.current = "detail";
    setDetailOpen(id !== null);
    if (id !== state.issues.selectedIssueId) commands.selectIssue(id);
  }
  function back() {
    focusTarget.current = "queue";
    setDetailOpen(false);
  }
  function clearFilters() {
    setSearch("");
    commands.setIssueQuery({ limit: ISSUE_PAGE_SIZE });
  }
  useEffect(() => {
    if (state.issues.selectedIssueId === previousSelection.current) return;
    previousSelection.current = state.issues.selectedIssueId;
    setDetailOpen(state.issues.selectedIssueId !== null);
    focusTarget.current = "detail";
  }, [state.issues.selectedIssueId]);
  useEffect(() => {
    if (!active || !detailOpen || !record || contextAccess !== "ready") return;
    if (contextQuery.resource.status !== "idle" || autoContext.current === contextQuery) return;
    autoContext.current = contextQuery;
    commands.refreshReviewContext();
  }, [active, detailOpen, record, contextAccess, contextQuery, commands.refreshReviewContext]);
  useEffect(() => {
    if (!active || !focusTarget.current) return;
    const target = focusTarget.current;
    focusTarget.current = null;
    if (target === "detail" && detailOpen && narrow)
      root.current?.querySelector<HTMLElement>("[data-issue-heading]")?.focus();
    if (target === "queue" && !detailOpen) {
      const row = [...(root.current?.querySelectorAll<HTMLElement>("[data-issue-id]") ?? [])].find(
        (element) => element.dataset.issueId === origin.current,
      );
      (row ?? heading.current)?.focus();
      setReturnMessage(
        row ? "" : "The selected Issue is outside these results. Focus returned to Issues.",
      );
    }
  });
  const hideQueue = narrow && detailOpen;
  const hideDetail = narrow && !detailOpen;
  return (
    <div className="dai-issue-workbench" ref={root}>
      <div className="dai-issue-workbench__queue" hidden={hideQueue}>
        {onNewReview && <Button onClick={onNewReview}>{text("New Review")}</Button>}
        {returnMessage && <p aria-live="polite">{returnMessage}</p>}
        <StandaloneIssueQueue
          key={JSON.stringify(queue.query)}
          view={queue}
          commands={{ ...commands, selectIssue }}
          components={components}
          selectedId={state.issues.selectedIssueId}
          search={search}
          onSearch={setSearch}
          headingRef={heading}
        />
      </div>
      <div className="dai-issue-workbench__detail" hidden={hideDetail}>
        {queue.outsideResults && (
          <div className="dai-issue-outside" aria-live="polite">
            <p>{text("This Issue is outside the current results.")}</p>
            <Button onClick={back}>{text("Return to results")}</Button>
            <Button onClick={clearFilters}>{text("Clear filters")}</Button>
          </div>
        )}
        <StandaloneIssues
          key={`${state.selectedSessionId ?? "none"}:${record?.scope.projectId ?? "none"}:${state.issues.selectedIssueId ?? "none"}`}
          commands={commands}
          detailActions={detailActions}
          {...(recordUrl ? { recordUrl } : {})}
          narrow={narrow}
          onBackToList={back}
          viewModel={viewModel}
        >
          {record && (
            <Button
              onClick={commands.refreshReviewContext}
              disabled={contextAccess !== "ready" || contextQuery.resource.status === "loading"}
            >
              {text("Read saved context")}
            </Button>
          )}
        </StandaloneIssues>
      </div>
    </div>
  );
}
