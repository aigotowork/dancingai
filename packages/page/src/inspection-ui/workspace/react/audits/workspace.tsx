import { Button, Status } from "../../../presentation/foundation/index.js";
import type { ComponentAuditCommands } from "../../audits/contracts.js";
import type { AuditView } from "./contracts.js";
import { formatTimestamp, ResourceState } from "../resource.js";
import type { AuditPresentationCommands } from "./findings.js";
import { AuditFindings } from "./findings.js";

export interface AuditWorkspaceProps {
  readonly viewModel: AuditView;
  readonly commands: AuditPresentationCommands & {
    [K in keyof ComponentAuditCommands]: () => void;
  };
  readonly onChooseComponent: () => void;
  readonly onOpenIssue: (issueId: string) => void;
}

/**
 * @aiPurpose Compose explicit component audit execution and canonical run lookup/findings.
 * @aiUsage Supply the existing application projection and commands; navigation never starts a run.
 */
export function AuditWorkspace({
  viewModel,
  commands,
  onChooseComponent,
  onOpenIssue,
}: AuditWorkspaceProps) {
  const execution = viewModel.review.insights.execution;
  const access = viewModel.review.insightAccess.execution;
  const resource = execution.resource;
  const result = resource.status === "ready" || resource.status === "empty" ? resource.data : null;
  const ready = access === "ready" && viewModel.selectedComponent !== null;
  const loading = resource.status === "loading";
  const projectionUnavailable =
    result?.status === "unavailable" && result.reason === "projection-unavailable";
  const providerUnavailable =
    result?.status === "unavailable" && result.reason === "provider-unavailable";
  const hasSavedRun = result !== null && "run" in result;
  const canRetry =
    ready &&
    !loading &&
    execution.params?.componentId === viewModel.selectedComponentId &&
    (resource.status === "error" || (result?.status === "unavailable" && !projectionUnavailable));
  return (
    <section aria-label="Audits" className="dai-standalone-feature-stack">
      <h2>Audits</h2>
      <h3>
        Component audit · {viewModel.selectedComponent?.displayName ?? "Choose a current component"}
      </h3>
      <div className="dai-standalone-feature-toolbar">
        <Button onClick={onChooseComponent}>Choose current component</Button>
        <Button disabled={!ready || loading} onClick={commands.runComponentAudit}>
          {loading ? "Running component audit…" : "Run component audit"}
        </Button>
        {canRetry && (
          <Button onClick={commands.retryComponentAudit}>Retry same audit request</Button>
        )}
      </div>
      <p>
        Audit execution: {access === "ready" ? "Ready to request" : access}. The runtime checks the
        page and retains findings only when it can associate them with the selected component.
      </p>
      {resource.status === "idle" ? (
        <p>No audit requested.</p>
      ) : result === null ? (
        <ResourceState
          status={resource.status}
          message={
            resource.status === "error"
              ? resource.failure.message
              : resource.status === "loading"
                ? "Running component audit…"
                : "Connect to run a component audit."
          }
        />
      ) : (
        <div data-audit-outcome={result.status}>
          <Status
            tone={
              result.status === "completed" || result.status === "existing" ? "positive" : "warning"
            }
          >
            Audit: {projectionUnavailable ? "No component result" : result.status}
          </Status>
          <p>
            Request <code>{result.requestId}</code> · component <code>{result.componentId}</code> ·
            project <code>{result.projectId}</code> · runtime <code>{result.sessionId}</code>
          </p>
          {projectionUnavailable ? (
            <p>
              The page audit ran, but none of its findings could be associated with this component.
              No component audit run was saved; this does not mean the component passed. Use Page
              Audit in the extension panel for page-level results, or choose a component that owns a
              reported element and run again.
            </p>
          ) : providerUnavailable ? (
            <>
              <p>
                The runtime audit provider is unavailable. Refresh availability after enabling or
                reconnecting it.
              </p>
              <Button onClick={commands.refreshReviewReadiness}>Refresh audit availability</Button>
            </>
          ) : "reason" in result ? (
            <p>{result.reason}</p>
          ) : null}
          {"run" in result && (
            <>
              <p>
                Returned run <code>{result.run.id}</code> · {formatTimestamp(result.run.startedAt)}{" "}
                · {result.run.findingCount} findings recorded
                {result.truncated ? " (truncated)" : ""}
              </p>
              <ul className="dai-standalone-limitations">
                {result.limitations.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
              <Button
                disabled={
                  viewModel.review.insightAccess.audit !== "ready" ||
                  viewModel.review.insights.audit.resource.status === "loading"
                }
                onClick={() => commands.loadAuditRun(result.run.id)}
              >
                Reload returned run findings
              </Button>
            </>
          )}
        </div>
      )}
      <details open={hasSavedRun}>
        <summary>Saved audit results and other checks</summary>
        <AuditFindings commands={commands} onOpenIssue={onOpenIssue} viewModel={viewModel} />
      </details>
    </section>
  );
}
