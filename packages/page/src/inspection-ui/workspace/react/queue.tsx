/** @aiPurpose Present original Inspection reads with bounded summaries and host-selected task language. */
import {useInspectionText, issueExcerpt} from "./language.js";
import { Button } from "../../presentation/foundation/index.js";
import { type FormEvent, type RefObject, useId, useState } from "react";
import type { IssueQuery, IssueQueueView } from "../index.js";

export interface IssueQueueCommands {
  setIssueQuery(query: IssueQuery): void;
  refreshIssues(): void;
  loadMoreIssues(): void;
  selectIssue(issueId: string | null): void;
}

/**
 * @aiPurpose Present bounded server filters and loaded-only search with an accessible Issue list.
 * @aiUsage Supply a pure queue projection, current component choices and shell-owned search/selection callbacks.
 * @aiBehavior Filter submission restarts the server query; typing search changes only visible loaded rows.
 */
export function StandaloneIssueQueue({
  view,
  commands,
  search,
  onSearch,
  selectedId,
  components,
  headingRef,
}: {
  readonly view: IssueQueueView;
  readonly commands: IssueQueueCommands;
  readonly search: string;
  readonly onSearch: (value: string) => void;
  readonly selectedId: string | null;
  readonly components: readonly { readonly id: string; readonly displayName: string }[];
  readonly headingRef: RefObject<HTMLHeadingElement | null>;
}) {
  const text = useInspectionText();
  const id = useId();
  const [query, setQuery] = useState<IssueQuery>(view.query);
  const options = [...new Map(components.map((item) => [item.id, item])).values()];
  const hasChosen = options.some((item) => item.id === query.componentId);
  function apply(event: FormEvent) {
    event.preventDefault();
    commands.setIssueQuery(query);
  }
  function change(field: "status" | "severity" | "componentId", value: string) {
    const next = { ...query };
    delete next[field];
    setQuery(value ? { ...next, [field]: value } : next);
  }
  const count = search.trim()
    ? `${text("matches")} ${view.items.length} / ${text("loaded")} ${view.loadedCount}`
    : `${text("loaded")} ${view.loadedCount}`;
  return (
    <section aria-label={text("Issue queue")} className="dai-issue-queue">
      <header>
        <h2 tabIndex={-1} ref={headingRef}>
          {text("Issues")}
        </h2>
        <Button disabled={view.loading !== null} onClick={commands.refreshIssues}>
          {text("Refresh Issues")}
        </Button>
      </header>
      <form onSubmit={apply} className="dai-issue-filters">
        <label htmlFor={`${id}-status`}>
          {text("Status")}
          <select
            id={`${id}-status`}
            value={query.status ?? ""}
            onChange={(event) => change("status", event.currentTarget.value)}
          >
            <option value="">{text("All statuses")}</option>
            <option value="open">{text("Open")}</option>
            <option value="resolved">{text("Resolved")}</option>
          </select>
        </label>
        <label htmlFor={`${id}-type`}>
          {text("Feedback type")}
          <select
            id={`${id}-type`}
            value={query.severity ?? ""}
            onChange={(event) => change("severity", event.currentTarget.value)}
          >
            <option value="">{text("All types")}</option>
            <option value="bug">{text("Bug")}</option>
            <option value="suggestion">{text("Suggestion")}</option>
            <option value="question">{text("Question")}</option>
          </select>
        </label>
        <label htmlFor={`${id}-component`}>
          {text("Component")}
          <select
            id={`${id}-component`}
            value={query.componentId ?? ""}
            onChange={(event) => change("componentId", event.currentTarget.value)}
          >
            <option value="">{text("All components")}</option>
            {query.componentId && !hasChosen && (
              <option value={query.componentId}>{query.componentId}</option>
            )}
            {options.map((item) => (
              <option key={item.id} value={item.id}>
                {item.displayName}
              </option>
            ))}
          </select>
        </label>
        <Button type="submit">{text("Apply filters")}</Button>
      </form>
      <label htmlFor={`${id}-search`}>
        {text("Search loaded Issues")}
        <input
          id={`${id}-search`}
          type="search"
          value={search}
          onChange={(event) => onSearch(event.currentTarget.value)}
        />
      </label>
      <p aria-live="polite">
        {count}
        {view.hasMore ? ` · ${text("more available")}` : ""}
      </p>
      {view.message && <p role={view.failure ? "alert" : "status"}>{view.message}</p>}
      <ol className="dai-issue-rows">
        {view.items.map((issue) => (
          <li key={issue.id}>
            <button
              type="button"
              data-issue-id={issue.id}
              aria-current={issue.id === selectedId ? "true" : undefined}
              onClick={() => commands.selectIssue(issue.id)}
            >
              <strong>
                {issueExcerpt(issue.annotation?.content ?? issue.component?.displayName ?? issue.type)}
              </strong>
              <span>
                {text(issue.status)} · {text(issue.annotation?.severity ?? issue.type)} ·{" "}
                {issue.component?.displayName ?? text(issue.target.type === "region" ? "Page region" : "Page")}
              </span>
              <small>
                {text("revision")} {issue.revision}
              </small>
            </button>
          </li>
        ))}
      </ol>
      {view.capped && <p>{text("Loaded page limit reached. Narrow filters or refresh to restart.")}</p>}
      <Button disabled={!view.hasMore} onClick={commands.loadMoreIssues}>
        {view.loading === "append" ? "Loading more…" : "Load more"}
      </Button>
      <p className="dai-standalone-muted">
        {text("Search covers loaded rows. Refresh restarts traversal; results can change while paging.")}
      </p>
    </section>
  );
}
