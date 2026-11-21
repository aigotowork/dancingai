/** @aiPurpose Present original Inspection reads with bounded summaries and host-selected task language. */
import {useInspectionText} from "../language.js";
import type { IssueTrace } from "@dancingai/inspection-contracts/protocol";
import { IssueReadingWorkspace } from "../reading.js";
import { formatTimestamp } from "../resource.js";

/**
 * @aiPurpose Render original retained Issue facts without live command callbacks.
 * @aiUsage Pass only a validated retained trace; current component identity must never be inferred.
 */
export function RetainedIssueDetail({
  trace,
  liveNavigation: _liveNavigation = true,
}: {
  readonly trace: IssueTrace;
  readonly liveNavigation?: boolean;
}) {
  const text = useInspectionText();
  const issue = trace.issue;
  const target =
    issue.component?.displayName ??
    (issue.target.type === "component" ? issue.target.componentId : issue.target.type === "region" ? text("Page region") : text("Page"));
  return (
    <div className="dai-standalone-feature-stack">
      {!issue.annotation?.content && <h3>{text("No annotation recorded")}</h3>}
      {issue.annotation?.content && <p className="dai-issue-body">{issue.annotation.content}</p>}
      <p>
        {text(issue.resolution.status)} · {text("Original revision")} {issue.revision} ·{" "}
        {formatTimestamp(issue.createdAt)}
      </p>
      <p>{text("Original target")}: {target} · {issue.scope.route || issue.scope.url || text("Page")} · {text("Read only")}</p>
      <details className="dai-standalone-disclosure">
        <summary>{text("Recorded identity")}</summary>
        <p>
          Issue <code>{issue.id}</code> · project <code>{issue.scope.projectId}</code> · recorded
          runtime <code>{issue.scope.sessionId}</code>
        </p>
        {issue.component?.source && (
          <p>
            Recorded source: {issue.component.source.file}:{issue.component.source.line}
          </p>
        )}
        {issue.resolution.status === "resolved" && issue.resolution.note && (
          <p>Resolution note: {issue.resolution.note}</p>
        )}
      </details>
      <IssueReadingWorkspace
        key={`${issue.scope.projectId}:${issue.scope.sessionId}:${issue.id}:${issue.revision}`}
        input={{
          source: "retained",
          issue,
          trace,
          context: { scope: null, params: null, resource: { status: "idle" } },
          screenshotLoaded: false,
        }}
      />
    </div>
  );
}
