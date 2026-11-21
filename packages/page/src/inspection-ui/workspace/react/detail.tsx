/** @aiPurpose Present original Inspection reads with bounded summaries and host-selected task language. */
import {useInspectionText, issueExcerpt} from "./language.js";
import type { IssueRecord, IssueSummary } from "@dancingai/inspection-contracts/protocol";
import { Button, IconButton, Status } from "../../presentation/foundation/index.js";
import { ArrowLeft, RefreshCw } from "lucide-react";
import type { ReactNode } from "react";
import type { IssueWorkspaceView as DevtoolsViewModel } from "../model.js";
import { ScreenshotArtifact } from "./evidence.js";
import { IssueReadingWorkspace } from "./reading.js";
import {
  CapabilityState,
  capability,
  FeatureSection,
  formatTimestamp,
  ResourceState,
} from "./resource.js";

export interface StandaloneIssuesCommands {
  refreshIssues(): void;
  selectIssue(issueId: string | null): void;
  refreshIssueTrace(): void;
  refreshIssueScreenshot(referenceId: string): void;
}

/**
 * @aiPurpose Present the selected canonical Issue, evidence and lifecycle outcomes.
 * @aiUsage Compose with the existing view model and commands; pass saved-context read controls as children.
 * @aiBehavior Screenshot loading, trace refresh and resolution remain explicit delegated commands.
 */
export function StandaloneIssues({
  commands,
  narrow,
  onBackToList,
  viewModel,
  children,
  detailActions,
  recordUrl,
}: {
  readonly commands: StandaloneIssuesCommands;
  readonly narrow: boolean;
  readonly onBackToList: () => void;
  readonly viewModel: DevtoolsViewModel;
  readonly children?: ReactNode;
  readonly detailActions?: ReactNode;
  readonly recordUrl?: string;
}) {
  const text = useInspectionText();
  const summary = viewModel.issues.selectedIssue;
  const support = capability(viewModel, "review-issues");
  const detail = canonicalIssue(viewModel);
  const issue = detail ?? summary;
  return (
    <div className="dai-standalone-workbench__content dai-standalone-issues">
      <header className="dai-standalone-target">
        <div>
          <h2 tabIndex={-1} data-issue-heading>
            {issueExcerpt(issue?.annotation?.content ?? issue?.component?.displayName ?? text("No Issue selected"))}
          </h2>
          <span>
            {issue === null
              ? "Choose an Issue from the navigator."
              : `${issue.component?.displayName ?? (issue.target.type === "region" ? "Page region" : "Page")} · ${formatTimestamp(issue.createdAt)}`}
          </span>
        </div>
        {issue !== null && (
          <Status tone={issueStatus(issue) === "resolved" ? "positive" : "warning"}>
            {text(issueStatus(issue))}
          </Status>
        )}
      </header>
      <section aria-label={text("Issue workbench")} className="dai-standalone-detail">
        {support.status !== "available" ? (
          <CapabilityState capability={support} label={text("Review and Issues")} />
        ) : (
          <div className="dai-standalone-feature-stack">
            {narrow && viewModel.issues.selectedIssueId !== null && (
              <Button className="dai-standalone-back" onClick={onBackToList}>
                <ArrowLeft aria-hidden="true" size={16} /> {text("Back to Issues")}
              </Button>
            )}
            {issue?.annotation?.content && <section aria-label={text("Issue body")}><h3>{text("Issue body")}</h3><p className="dai-issue-body">{issue.annotation.content}</p></section>}
            <IssueContent
              commands={commands}
              viewModel={viewModel}
              {...(recordUrl ? { recordUrl } : {})}
            >
              {children}
            </IssueContent>
            {detail && detailActions}
            {detail && (
              <details className="dai-standalone-disclosure">
                <summary>{text("Technical details")}</summary>
                <p>
                  <code>{detail.id}</code> · revision {detail.revision}
                </p>
                <IssueScope issue={detail} />
              </details>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

function IssueContent({
  commands,
  viewModel,
  children,
  recordUrl,
}: {
  readonly commands: StandaloneIssuesCommands;
  readonly viewModel: DevtoolsViewModel;
  readonly children?: ReactNode;
  readonly recordUrl?: string;
}) {
  const text = useInspectionText();
  if (viewModel.issues.selectedIssueId === null) {
    const list = viewModel.issues.list;
    if (list.status === "idle") {
      return (
        <ResourceState
          action={commands.refreshIssues}
          actionLabel={text("Load Issues")}
          message={text("Issues are loaded only when requested.")}
          status="idle"
        />
      );
    }
    if (list.status === "loading")
      return <ResourceState message={text("Loading Issues.")} status="loading" />;
    if (list.status === "error")
      return (
        <ResourceState
          action={commands.refreshIssues}
          actionLabel={text("Retry")}
          message={list.failure.message}
          status="error"
        />
      );
    if (list.status === "disconnected")
      return <ResourceState message={text("Issue list is disconnected.")} status="disconnected" />;
    if (list.data.status === "unavailable")
      return (
        <ResourceState
          action={commands.refreshIssues}
          actionLabel={text("Retry")}
          message={`Issue service unavailable: ${list.data.code}: ${list.data.message}`}
          status="unavailable"
        />
      );
    return (
      <ResourceState
        message={
          list.data.issues.length === 0
            ? "No Issues in this session."
            : "Choose an Issue from the navigator."
        }
        status={list.data.issues.length === 0 ? "empty" : "idle"}
      />
    );
  }

  const trace = viewModel.issues.trace;
  if (trace.status === "idle" || trace.status === "loading") {
    return <ResourceState message={text("Loading Issue evidence and trace.")} status="loading" />;
  }
  if (trace.status === "error") {
    return (
      <ResourceState
        action={commands.refreshIssueTrace}
        actionLabel={text("Retry trace")}
        message={trace.failure.message}
        status="error"
      />
    );
  }
  if (trace.status === "disconnected") {
    return <ResourceState message={text("Issue trace is disconnected.")} status="disconnected" />;
  }
  if (trace.data.status === "unavailable") {
    return (
      <ResourceState
        action={commands.refreshIssueTrace}
        actionLabel={text("Retry")}
        message={`Issue service unavailable: ${trace.data.code}: ${trace.data.message}`}
        status="unavailable"
      />
    );
  }
  if (trace.data.status === "not-found") {
    return (
      <ResourceState
        action={commands.refreshIssues}
        actionLabel={text("Refresh Issues")}
        message={text("Issue is no longer available in this session.")}
        status="unavailable"
      />
    );
  }

  const canonical = viewModel.issues.record;
  if (!canonical)
    return <ResourceState message={text("Issue scope is no longer current.")} status="unavailable" />;

  return (
    <>
      <IssueReadingWorkspace
        readControl={
          <>
            {children}
            <IconButton
              icon={RefreshCw}
              label={text("Refresh Issue trace")}
              onClick={commands.refreshIssueTrace}
            />
          </>
        }
        screenshot={
          <ScreenshotArtifact commands={commands} issue={canonical} viewModel={viewModel} />
        }
        key={canonical.id}
        input={{
          issue: canonical,
          ...(recordUrl ? { recordUrl } : {}),
          trace: trace.data.trace,
          context: viewModel.review.insights.context,
          screenshotLoaded:
            viewModel.issues.screenshot.status === "ready" &&
            viewModel.issues.screenshot.data.status === "found" &&
            viewModel.issues.screenshot.data.issueId === canonical.id &&
            viewModel.issues.screenshot.data.projectId === canonical.scope.projectId &&
            viewModel.issues.screenshot.data.sessionId === canonical.scope.sessionId,
        }}
      />
    </>
  );
}

function IssueScope({ issue }: { readonly issue: IssueRecord }) {
  const text = useInspectionText();
  const target =
    issue.target.type === "component"
      ? (issue.component?.displayName ?? issue.target.componentId)
      : issue.target.type === "region" ? `Region ${issue.target.rect.width} x ${issue.target.rect.height}` : text("Page");
  return (
    <FeatureSection title={text("Scope")}>
      <dl className="dai-standalone-facts">
        <div>
          <dt>{text("Session")}</dt>
          <dd>
            <code>{issue.scope.sessionId}</code>
          </dd>
        </div>
        <div>
          <dt>{text("Project")}</dt>
          <dd>
            <code>{issue.scope.projectId}</code>
          </dd>
        </div>
        <div>
          <dt>{text("Target")}</dt>
          <dd>{target}</dd>
        </div>
        <div>
          <dt>{text("Component use-site")}</dt>
          <dd>
            {issue.component?.source
              ? `${issue.component.source.file}:${issue.component.source.line}`
              : "unavailable"}
          </dd>
        </div>
        <div>
          <dt>{text("Created")}</dt>
          <dd>{formatTimestamp(issue.createdAt)}</dd>
        </div>
      </dl>
    </FeatureSection>
  );
}

function canonicalIssue(viewModel: DevtoolsViewModel): IssueRecord | null {
  return viewModel.issues.record;
}
function issueStatus(issue: IssueRecord | Readonly<IssueSummary>): "open" | "resolved" {
  return "resolution" in issue ? issue.resolution.status : issue.status;
}
