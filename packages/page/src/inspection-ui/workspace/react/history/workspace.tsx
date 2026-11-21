/** @aiPurpose Present original Inspection reads with bounded summaries and host-selected task language. */
import {useInspectionText, issueExcerpt} from "../language.js";
import { Button } from "../../../presentation/foundation/index.js";
import { type FormEvent, useEffect, useRef, useState } from "react";
import {
  HISTORY_PAGE_LIMIT,
  type RetainedIssueQuery,
  retainedIssues,
  retainedScopes,
  retainedTrace,
} from "../../history/index.js";
import { formatTimestamp } from "../resource.js";
import type { IssueHistoryWorkspaceProps } from "./contracts.js";
import { RetainedIssueDetail } from "./detail.js";
import { HistoryResource } from "./resource.js";

/**
 * @aiPurpose Compose retained scope, queue and read-only detail without live Issue authority.
 * @aiUsage Mount in the existing shell with its store slice and history-only command port.
 * @aiLayout Wide scope/list/detail regions collapse into narrow sequential drill-in.
 */
export function IssueHistoryWorkspace({
  presentation = "default",
  authorization,
  originalRuntimeConnected,
  continuation,
  history,
  commands,
  narrow,
  active,
}: IssueHistoryWorkspaceProps) {
  const text = useInspectionText();
  const [level, setLevel] = useState<"scopes" | "issues" | "detail">("scopes");
  const [query, setQuery] = useState<RetainedIssueQuery>(history.query);
  const scopeRows = retainedScopes(history);
  const issueRows = retainedIssues(history);
  const trace = retainedTrace(history, authorization);
  const scope = history.selectedScope;
  const root = useRef<HTMLElement>(null);
  const focusNext = useRef<string | null>(null);
  const previous = useRef({
    scope: scope?.selector.retainedSessionId,
    issue: history.selectedIssueId,
  });
  useEffect(() => {
    setQuery(history.query);
  }, [history.query]);
  useEffect(() => {
    const changedScope = previous.current.scope !== scope?.selector.retainedSessionId;
    const changedIssue = previous.current.issue !== history.selectedIssueId;
    if (scope === null) setLevel("scopes");
    else if (changedIssue && history.selectedIssueId !== null) setLevel("detail");
    else if (changedScope) setLevel(history.selectedIssueId ? "detail" : "issues");
    previous.current = { scope: scope?.selector.retainedSessionId, issue: history.selectedIssueId };
  }, [scope, history.selectedIssueId]);
  useEffect(() => {
    if (!active || focusNext.current === null) return;
    const key = focusNext.current;
    focusNext.current = null;
    const target = [
      ...(root.current?.querySelectorAll<HTMLElement>("[data-history-focus]") ?? []),
    ].find((element) => element.dataset.historyFocus === key && !element.closest("[hidden]"));
    const fallbackKey = key.startsWith("scope:")
      ? "scopes-heading"
      : key.startsWith("issue:")
        ? "issues-heading"
        : key;
    const fallback = [
      ...(root.current?.querySelectorAll<HTMLElement>("[data-history-focus]") ?? []),
    ].find((element) => element.dataset.historyFocus === fallbackKey);
    (target ?? fallback)?.focus();
  });
  function selectScope(retainedSessionId: string) {
    setLevel("issues");
    focusNext.current = "issues-heading";
    commands.selectRetainedScope({ retainedSessionId });
  }
  function selectIssue(issueId: string) {
    setLevel("detail");
    focusNext.current = "detail-heading";
    commands.selectRetainedIssue(issueId);
  }
  function back(destination: "scopes" | "issues") {
    setLevel(destination);
    focusNext.current =
      destination === "scopes"
        ? `scope:${scope?.selector.retainedSessionId}`
        : `issue:${history.selectedIssueId}`;
  }
  function changeFilter(key: "status" | "severity", value: string) {
    const next = { ...query };
    delete next[key];
    if (value) Object.assign(next, { [key]: value });
    setQuery(next);
  }
  function applyQuery(event: FormEvent) {
    event.preventDefault();
    commands.setRetainedIssueQuery(query);
  }
  const scopeMore =
    history.scopes.pages.length < HISTORY_PAGE_LIMIT &&
    history.scopes.pages.at(-1)?.nextCursor !== undefined;
  const issueMore =
    history.issues.pages.length < HISTORY_PAGE_LIMIT &&
    history.issues.pages.at(-1)?.nextCursor !== undefined;
  const recordTools = <>
                        <details className="dai-standalone-disclosure"><summary>{text("Selected Issue")}</summary><code>{history.selectedIssueId}</code></details>
                        <Button
                          disabled={history.trace.resource.status === "loading"}
                          onClick={commands.refreshRetainedIssueTrace}
                        >
                          {text("Retry / refresh retained detail")}
                        </Button>
                        <HistoryResource label="retained trace" resource={history.trace.resource} />
  </>;
  return (
    <section aria-label={text("History")} className="dai-history" data-presentation={presentation} ref={root}>
      {presentation === "default" && <h2>{text("History")}</h2>}
      {history.notice && <output aria-live="polite">{history.notice}</output>}
      {authorization === null ? (
        <output aria-live="polite">
          Connect and choose a current runtime to access retained Issues in this configuration.
        </output>
      ) : (
        <>
          <details className="dai-standalone-disclosure"><summary>{text("Current authorization")}</summary><p>
            Current authorization: project <code>{authorization.projectId}</code> ·{" "}
            {"kind" in authorization ? (
              <>
                local instance <code>{authorization.instanceId}</code> · authority{" "}
                <code>{authorization.authorityId}</code>
              </>
            ) : (
              <>
                runtime <code>{authorization.sessionId}</code>
              </>
            )}
          </p></details>
          <div className="dai-history-columns">
            <section className="dai-history-scopes" hidden={narrow && level !== "scopes"}>
              <h3 data-history-focus="scopes-heading" tabIndex={-1}>
                {text("Retained scopes")}
              </h3>
              <Button
                disabled={history.scopes.resource.status === "loading"}
                onClick={commands.refreshRetainedScopes}
              >
                {text("Refresh scopes")}
              </Button>
              <HistoryResource label="retained scopes" resource={history.scopes.resource} />
              {history.scopes.resource.status === "error" && scopeRows.length > 0 && (
                <p>Previously loaded scopes; refresh failed.</p>
              )}
              <ul className="dai-history-rows">
                {scopeRows.map((item) => (
                  <li key={item.selector.retainedSessionId}>
                    <button
                      type="button"
                      data-history-focus={`scope:${item.selector.retainedSessionId}`}
                      aria-pressed={
                        scope?.selector.retainedSessionId === item.selector.retainedSessionId
                      }
                      onClick={() => selectScope(item.selector.retainedSessionId)}
                    >
                      <strong>{presentation === "workbench" ? formatTimestamp(item.newestIssueAt) : item.scope.sessionId}</strong>
                      <span>{presentation === "workbench" ? `${item.issueCount} 条页面记录` : `${item.issueCount} retained Issues in this scope`}</span>
                      <small>{presentation === "workbench" ? `原会话 · ${item.scope.sessionId.slice(-8)}` : `${formatTimestamp(item.oldestIssueAt)} – ${formatTimestamp(item.newestIssueAt)}`}</small>
                    </button>
                  </li>
                ))}
              </ul>
              {scopeMore && (
                <Button
                  disabled={history.scopes.resource.status === "loading"}
                  onClick={commands.loadMoreRetainedScopes}
                >
                  {history.scopes.resource.status === "error" && history.scopes.kind === "append"
                    ? "Retry load more scopes"
                    : "Load more scopes"}
                </Button>
              )}
              {history.scopes.pages.length >= HISTORY_PAGE_LIMIT && (
                <p>{text("Loaded scope window limit reached. Refresh to restart.")}</p>
              )}
            </section>
            {scope !== null && (
              <section className="dai-history-records" hidden={narrow && level === "scopes"}>
                {presentation === 'default' && <p>{text(originalRuntimeConnected === undefined ? "Original runtime connection not observed" : originalRuntimeConnected ? "Original runtime connected" : "Original runtime disconnected")} · {text("Read only")}</p>}
                {presentation === 'default' && <details className="dai-standalone-disclosure"><summary>{text("Recorded scope")}</summary><p>{text("Project")} <code>{scope.scope.projectId}</code></p><p>{text("Recorded in runtime")} <code>{scope.scope.sessionId}</code></p></details>}
                <div className="dai-history-queue-detail">
                  <section hidden={narrow && level === "detail"}>
                    {narrow && <Button onClick={() => back("scopes")}>{text("\u2190 Retained scopes")}</Button>}
                    <h3 data-history-focus="issues-heading" tabIndex={-1}>
                      {text("Retained Issues")}
                    </h3>
                    <form onSubmit={applyQuery}>
                      <fieldset>
                        <legend>{text("Filters")}</legend>
                        <label>
                          {text("Status")}
                          <select
                            value={query.status ?? ""}
                            onChange={(event) => changeFilter("status", event.currentTarget.value)}
                          >
                            <option value="">{text("Any")}</option>
                            <option value="open">{text("Open")}</option>
                            <option value="resolved">{text("Resolved")}</option>
                          </select>
                        </label>
                        <label>
                          {text("Feedback type")}
                          <select
                            value={query.severity ?? ""}
                            onChange={(event) =>
                              changeFilter("severity", event.currentTarget.value)
                            }
                          >
                            <option value="">{text("Any")}</option>
                            <option value="bug">{text("Bug")}</option>
                            <option value="suggestion">{text("Suggestion")}</option>
                            <option value="question">{text("Question")}</option>
                          </select>
                        </label>
                        <Button
                          type="submit"
                          disabled={history.issues.resource.status === "loading"}
                        >
                          {text("Apply filters")}
                        </Button>
                      </fieldset>
                    </form>
                    <Button
                      disabled={history.issues.resource.status === "loading"}
                      onClick={commands.refreshRetainedIssues}
                    >
                      {text("Refresh retained Issues")}
                    </Button>
                    <HistoryResource label="retained Issues" resource={history.issues.resource} />
                    {history.issues.resource.status === "error" && issueRows.length > 0 && (
                      <p>{text("Previously loaded results; refresh failed.")}</p>
                    )}
                    <p>{text("loaded")} {issueRows.length}</p>
                    <ul className="dai-history-rows">
                      {issueRows.map((issue) => (
                        <li key={issue.id}>
                          <button
                            type="button"
                            data-history-focus={`issue:${issue.id}`}
                            aria-pressed={history.selectedIssueId === issue.id}
                            onClick={() => selectIssue(issue.id)}
                          >
                            <strong>{issueExcerpt(issue.annotation?.content ?? issue.id)}</strong>
                            <span>{presentation === "workbench" && `${issue.scope.route || issue.component?.displayName || "页面"} · `}
                              {text(issue.status)} · {text("revision")} {issue.revision}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                    {issueMore && (
                      <Button
                        disabled={history.issues.resource.status === "loading"}
                        onClick={commands.loadMoreRetainedIssues}
                      >
                        {history.issues.resource.status === "error" &&
                        history.issues.kind === "append"
                          ? "Retry load more retained Issues"
                          : "Load more retained Issues"}
                      </Button>
                    )}
                    {history.issues.pages.length >= HISTORY_PAGE_LIMIT && (
                      <p>{text("Loaded Issue window limit reached. Narrow filters or refresh.")}</p>
                    )}
                  </section>
                  <section className="dai-history-detail" hidden={narrow && level !== "detail"}>
                    {narrow && <Button onClick={() => back("issues")}>{text("\u2190 Retained Issues")}</Button>}
                    <h3 data-history-focus="detail-heading" tabIndex={-1}>
                      {text("Read-only Issue detail")}
                    </h3>
                    {history.selectedIssueId === null ? (
                      <p>{text("Select a retained Issue.")}</p>
                    ) : (
                      <>
                        {presentation === 'default' && <>{recordTools}</>}
                        {presentation === 'workbench' && history.trace.resource.status !== 'ready' && <HistoryResource label="retained trace" resource={history.trace.resource} />}
                        {trace !== null && (
                          <>
                            <RetainedIssueDetail trace={trace} />
                            {presentation === 'workbench' && <details className="dai-standalone-disclosure"><summary>原记录范围与重新读取</summary><p>原项目 {scope.scope.projectId} · 会话 {scope.scope.sessionId}。当前连接未证明原页面身份。</p>{recordTools}</details>}
                            {continuation?.(trace)}
                          </>
                        )}
                      </>
                    )}
                  </section>
                </div>
              </section>
            )}
          </div>
        </>
      )}
    </section>
  );
}
