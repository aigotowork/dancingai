import {
  type AnomalyEvidence,
  type AuditFinding,
  isGetAuditRunParams,
  type PromoteIssueParams,
} from "@dancingai/inspection-contracts/protocol";
import { Button, IconButton, Status } from "../../../presentation/foundation/index.js";
import { ArrowRight, FileSearch, RefreshCw, ScanSearch, Send } from "lucide-react";
import { type FormEvent, type ReactNode, useId, useState } from "react";
import type { AuditAccessStatus as ReviewAccessStatus } from "../../audits/access.js";
import type { AuditPromotionSelection as DevtoolsPromotionSelection } from "../../audits/model.js";
import type { DevtoolsResource } from "../../model.js";
import type { AuditView } from "./contracts.js";
import { FeatureSection, ResourceState } from "../resource.js";

export interface AuditPresentationCommands {
  refreshReviewReadiness(): void;
  loadAuditRun(runId: string): void;
  detectReviewAnomalies(): void;
  promoteFinding(selection: DevtoolsPromotionSelection): void;
}

interface ReviewInsightsProps {
  readonly commands: AuditPresentationCommands;
  readonly viewModel: AuditView;
  readonly onOpenIssue: (issueId: string) => void;
}

/**
 * @aiPurpose Present retained audit findings and component anomalies with explicit Issue promotion.
 * @aiUsage Compose in AuditWorkspace with admitted host projection and shared command ports.
 * @aiBehavior Own only audit input and explicit promotion classification; requests and results remain application-owned.
 */
export function AuditFindings({ commands, viewModel, onOpenIssue }: ReviewInsightsProps) {
  const { insights, insightAccess: access } = viewModel.review;
  const [runId, setRunId] = useState("");
  const [issueType, setIssueType] = useState<PromoteIssueParams["issueType"]>("manual_review");
  const [domain, setDomain] = useState<DevtoolsPromotionSelection["domain"]>("general");
  const auditInputId = useId();
  const validRunId = isGetAuditRunParams({ runId: runId.trim() });
  const audit = resolved(insights.audit.resource);
  const anomalies = resolved(insights.anomalies.resource);
  const promotion = resolved(insights.promotion.resource);
  const auditFindings = audit !== null && "findings" in audit ? audit.findings : [];
  const anomalyFindings = anomalies !== null && "anomalies" in anomalies ? anomalies.anomalies : [];
  const promoting = insights.promotion.resource.status === "loading";
  const sourceRejected =
    promotion !== null &&
    (promotion.status === "not-found" ||
      (promotion.status === "unavailable" &&
        (promotion.reason === "stale-generation" || promotion.reason === "session-unavailable")));
  const canPromote = access.promotion === "ready" && !promoting;
  function canPromoteAudit(finding: AuditFinding): boolean {
    return (
      canPromote &&
      access.audit === "ready" &&
      audit !== null &&
      "run" in audit &&
      audit.run.status === "completed" &&
      (finding.status === "open" || finding.status === "unreviewed") &&
      !(
        sourceRejected &&
        insights.promotion.params?.origin === "audit" &&
        insights.promotion.params.findingId === finding.id
      )
    );
  }
  const completedIssue = promotion !== null && "issue" in promotion ? promotion.issue.id : null;
  const submitAudit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (validRunId && access.audit === "ready") commands.loadAuditRun(runId.trim());
  };
  const promote = (origin: DevtoolsPromotionSelection["origin"], findingId: string) => {
    commands.promoteFinding({ origin, findingId, issueType, domain });
  };

  return (
    <div className="dai-standalone-review-insights">
      {
        <>
          <div className="dai-standalone-feature-toolbar">
            <h3>Audit lookup and diagnostics</h3>
            <IconButton
              icon={RefreshCw}
              label="Refresh review readiness"
              onClick={commands.refreshReviewReadiness}
              disabled={
                viewModel.connection.status !== "connected" || viewModel.selectedSession === null
              }
            />
          </div>
          <dl
            aria-label="Review capability availability"
            className="dai-standalone-review-availability"
          >
            <Availability label="Audit" status={access.audit} />
            <Availability label="Anomalies" status={access.anomalies} />
            <Availability label="Finding promotion" status={access.promotion} />
          </dl>
        </>
      }
      {
        <>
          <FeatureSection title="Retained audit run">
            <details>
              <summary>Advanced: Open run by ID</summary>
              <form className="dai-standalone-review-query" onSubmit={submitAudit}>
                <label className="dai-standalone-field" htmlFor={auditInputId}>
                  <span>Run ID</span>
                  <input
                    id={auditInputId}
                    value={runId}
                    onChange={(event) => setRunId(event.currentTarget.value)}
                    aria-invalid={runId.length > 0 && !validRunId}
                    maxLength={256}
                  />
                </label>
                <Button
                  type="submit"
                  disabled={
                    !validRunId ||
                    access.audit !== "ready" ||
                    insights.audit.resource.status === "loading"
                  }
                >
                  <FileSearch aria-hidden="true" data-icon="inline-start" /> Load run
                </Button>
              </form>
            </details>
            <QueryState access={access.audit} resource={insights.audit.resource} label="Audit run">
              {audit !== null && "run" in audit && (
                <div data-review-outcome={audit.status}>
                  <p>
                    <code>{audit.run.id}</code> · {audit.run.status} · {audit.findings.length} of{" "}
                    {audit.run.findingCount} findings
                  </p>
                  <Limitations items={audit.limitations} />
                </div>
              )}
            </QueryState>
          </FeatureSection>
          <FeatureSection title="Component anomalies">
            <div className="dai-standalone-feature-toolbar">
              <span>{viewModel.selectedComponent?.displayName ?? "No component selected"}</span>
              <Button
                onClick={commands.detectReviewAnomalies}
                disabled={
                  access.anomalies !== "ready" ||
                  viewModel.selectedComponentId === null ||
                  insights.anomalies.resource.status === "loading"
                }
              >
                <ScanSearch aria-hidden="true" data-icon="inline-start" /> Check component
              </Button>
            </div>
            <QueryState
              access={access.anomalies}
              resource={insights.anomalies.resource}
              label="Anomalies"
            >
              {anomalies !== null && "anomalies" in anomalies && (
                <Limitations items={anomalies.limitations} />
              )}
            </QueryState>
          </FeatureSection>
          {(auditFindings.length > 0 || anomalyFindings.length > 0) && (
            <FeatureSection title="Findings">
              <fieldset className="dai-standalone-promotion-options" disabled={promoting}>
                <legend>Issue classification</legend>
                <label className="dai-standalone-field">
                  <span>Issue type</span>
                  <select
                    value={issueType}
                    onChange={(event) =>
                      setIssueType(event.currentTarget.value as PromoteIssueParams["issueType"])
                    }
                  >
                    <option value="manual_review">Manual review</option>
                    <option value="visual_anomaly">Visual anomaly</option>
                    <option value="state_anomaly">State anomaly</option>
                  </select>
                </label>
                <label className="dai-standalone-field">
                  <span>Domain for unclassified findings</span>
                  <select
                    value={domain}
                    onChange={(event) =>
                      setDomain(event.currentTarget.value as DevtoolsPromotionSelection["domain"])
                    }
                  >
                    {DOMAINS.map((value) => (
                      <option key={value} value={value}>
                        {value}
                      </option>
                    ))}
                  </select>
                </label>
              </fieldset>
              <ul className="dai-standalone-review-findings">
                {auditFindings.map((finding) => (
                  <AuditFindingRow
                    key={`audit:${finding.id}`}
                    finding={finding}
                    canPromote={canPromoteAudit(finding)}
                    onOpenIssue={onOpenIssue}
                    onPromote={() => promote("audit", finding.id)}
                  />
                ))}
                {anomalyFindings.map((finding) => (
                  <AnomalyRow
                    key={`anomaly:${finding.id}`}
                    finding={finding}
                    canPromote={canPromote && access.anomalies === "ready"}
                    onPromote={() => promote("visual-anomaly", finding.id)}
                  />
                ))}
              </ul>
            </FeatureSection>
          )}
          {insights.promotion.params !== null && (
            <FeatureSection title="Promotion">
              <QueryState
                access={access.promotion}
                resource={insights.promotion.resource}
                label="Promotion"
              >
                {completedIssue !== null && (
                  <Button onClick={() => onOpenIssue(completedIssue)}>
                    <ArrowRight aria-hidden="true" data-icon="inline-start" /> Open Issue{" "}
                    {completedIssue}
                  </Button>
                )}
              </QueryState>
            </FeatureSection>
          )}
        </>
      }
    </div>
  );
}

const DOMAINS = [
  "general",
  "visual",
  "layout",
  "interaction",
  "content",
  "logic",
  "accessibility",
  "performance",
  "reliability",
  "discoverability",
] as const;

function Availability({
  label,
  status,
}: {
  readonly label: string;
  readonly status: ReviewAccessStatus;
}) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        {status === "ready"
          ? "Callable"
          : status === "pending"
            ? "Pending"
            : status === "disconnected"
              ? "Disconnected"
              : "Unavailable"}
      </dd>
    </div>
  );
}

function QueryState<R extends { status: string }>({
  access,
  resource,
  label,
  children,
}: {
  readonly access: ReviewAccessStatus;
  readonly resource: DevtoolsResource<R>;
  readonly label: string;
  readonly children?: ReactNode;
}) {
  if (resource.status === "error")
    return <ResourceState status="error" message={`${label}: ${resource.failure.message}`} />;
  if (resource.status === "loading")
    return <ResourceState status="loading" message={`Loading ${label.toLowerCase()}`} />;
  if (resource.status !== "ready" && resource.status !== "empty") {
    const status = access === "ready" ? "idle" : access;
    return (
      <ResourceState
        status={status}
        message={
          access === "ready" ? `${label} not requested` : `${label} ${access.replaceAll("-", " ")}`
        }
      />
    );
  }
  const result = resource.data;
  const reason = "reason" in result ? String(result.reason) : "";
  const message = "message" in result ? String(result.message) : "";
  return (
    <div data-review-result={result.status}>
      <Status
        tone={
          result.status === "unavailable" || result.status === "not-found" ? "warning" : "neutral"
        }
      >
        {label}: {result.status}
      </Status>
      {access !== "ready" && <p>Handler unavailable; retained result</p>}
      {reason && (
        <p>
          {reason}
          {message ? `: ${message}` : ""}
        </p>
      )}
      {children}
    </div>
  );
}

function AuditFindingRow({
  finding,
  canPromote,
  onPromote,
  onOpenIssue,
}: {
  readonly finding: AuditFinding;
  readonly canPromote: boolean;
  readonly onPromote: () => void;
  readonly onOpenIssue: (id: string) => void;
}) {
  const linkedIssue = finding.promotedIssueId;
  return (
    <li data-review-finding={finding.id}>
      <div>
        <strong>{finding.title}</strong>
        <p>{finding.description}</p>
        <small>
          {finding.severity} · {finding.status} · {finding.taxonomy?.domain ?? "unclassified"}
        </small>
        {!canPromote && linkedIssue === undefined && (
          <p>
            Promotion unavailable for this source or connection. Review the returned outcome; reload
            the run to revalidate retained findings.
          </p>
        )}
      </div>
      {linkedIssue === undefined ? (
        <PromoteButton disabled={!canPromote} onClick={onPromote} />
      ) : (
        <Button onClick={() => onOpenIssue(linkedIssue)}>
          <ArrowRight aria-hidden="true" data-icon="inline-start" /> Open Issue
        </Button>
      )}
    </li>
  );
}

function AnomalyRow({
  finding,
  canPromote,
  onPromote,
}: {
  readonly finding: AnomalyEvidence;
  readonly canPromote: boolean;
  readonly onPromote: () => void;
}) {
  return (
    <li data-review-finding={finding.id}>
      <div>
        <strong>{finding.type}</strong>
        <p>{finding.message}</p>
        <small>
          {finding.severity} · {finding.confidence} confidence
        </small>
        <dl>
          {finding.measurements.map((item, index) => (
            <div key={`${item.name}:${index}`}>
              <dt>{item.name}</dt>
              <dd>
                {item.value} {item.unit ?? ""}
              </dd>
            </div>
          ))}
        </dl>
        <Limitations items={finding.limitations} />
      </div>
      <PromoteButton disabled={!canPromote} onClick={onPromote} />
    </li>
  );
}

function PromoteButton({
  disabled,
  onClick,
}: {
  readonly disabled: boolean;
  readonly onClick: () => void;
}) {
  return (
    <Button disabled={disabled} onClick={onClick}>
      <Send aria-hidden="true" data-icon="inline-start" /> Promote to Issue
    </Button>
  );
}

function Limitations({ items }: { readonly items: readonly string[] }) {
  if (items.length === 0) return null;
  return (
    <ul aria-label="Limitations">
      {items.map((item, index) => (
        <li key={`${index}:${item}`}>{item}</li>
      ))}
    </ul>
  );
}

function resolved<T>(resource: DevtoolsResource<T>): T | null {
  return resource.status === "ready" || resource.status === "empty" ? resource.data : null;
}
