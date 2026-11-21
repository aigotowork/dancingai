import { isPageAuditBasis } from "@dancingai/inspection-contracts/values";
import {
  type AnomalyEvidence,
  type AuditFinding,
  type AuditRun,
  type IssuePromotionRequest,
  isAnomalyEvidence,
  isAuditFinding,
  isAuditRun,
  isIssuePromotionRequest,
  isReviewScope,
  MAX_AUDIT_FINDINGS,
  type ReviewScope,
} from "@dancingai/inspection-contracts/values";
import { isMountedComponentId } from "../../component/mounted-component-id.js";
import { assertPlainIssueRecord, readIssueId } from "../issue-clone.js";
import type { IssueCreateRequest } from "../issue-contracts.js";
import type {
  IssuePromotionCapture,
  RetainAuditRunRequest,
  RetainVisualAnomaliesRequest,
  SourceCaptureStamp,
} from "./retained-source-contracts.js";

export function cloneSourceScope(scope: ReviewScope): ReviewScope {
  if (!isReviewScope(scope)) throw new TypeError("Invalid retained source scope");
  return {
    projectId: readIssueId(scope.projectId, "projectId"),
    sessionId: readIssueId(scope.sessionId, "sessionId"),
  };
}

export function cloneSourceCapture(capture: SourceCaptureStamp): SourceCaptureStamp {
  assertPlainIssueRecord(
    capture,
    ["scope", "sessionEpoch", "registryGeneration"],
    "Source capture",
  );
  if (
    !Number.isSafeInteger(capture.sessionEpoch) ||
    capture.sessionEpoch < 0 ||
    !Number.isSafeInteger(capture.registryGeneration) ||
    capture.registryGeneration < 0
  ) {
    throw new TypeError("Invalid source capture generation");
  }
  return { ...capture, scope: cloneSourceScope(capture.scope) };
}

export function bindAuditSource(
  request: RetainAuditRunRequest,
  runId: string,
): {
  readonly run: AuditRun;
  readonly findings: readonly AuditFinding[];
} {
  assertPlainIssueRecord(request, ["capture", "run", "findings"], "Audit retention request");
  const capture = cloneSourceCapture(request.capture);
  assertPlainIssueRecord(
    request.run,
    ["status", "startedAt", "finishedAt", "truncated", "limitations", "page"],
    "Audit run draft",
  );
  assertSourceArray(request.findings, MAX_AUDIT_FINDINGS);
  const run = {
    ...request.run,
    id: runId,
    scope: capture.scope,
    findingCount: request.findings.length,
  };
  if (!isAuditRun(run)) throw new TypeError("Invalid audit run");
  const ids = new Set<string>();
  const findings = request.findings.map((draft) => {
    assertPlainIssueRecord(
      draft,
      [
        "id",
        "category",
        "ruleId",
        "severity",
        "title",
        "description",
        "status",
        "target",
        "source",
        "taxonomy",
        "metadata",
        "observedAt",
      ],
      "Audit finding draft",
    );
    const finding = { ...draft, runId, scope: capture.scope };
    if (!isAuditFinding(finding) || !["open", "unreviewed"].includes(finding.status)) {
      throw new TypeError("Invalid audit finding");
    }
    const id = readIssueId(finding.id, "findingId");
    if (ids.has(id)) throw new TypeError("Duplicate audit finding ID");
    ids.add(id);
    return finding;
  });
  return structuredClone({ run, findings });
}

export function bindAnomalySources(
  request: RetainVisualAnomaliesRequest,
  allocateId: () => string,
): readonly AnomalyEvidence[] {
  assertPlainIssueRecord(
    request,
    ["capture", "anomalies", "truncated", "limitations"],
    "Anomaly retention request",
  );
  const capture = cloneSourceCapture(request.capture);
  assertSourceArray(request.anomalies, MAX_AUDIT_FINDINGS);
  assertSourceArray(request.limitations, 32);
  if (
    typeof request.truncated !== "boolean" ||
    (request.truncated && request.limitations.length === 0) ||
    request.limitations.some(
      (item) => typeof item !== "string" || item.length === 0 || item.length > 256,
    )
  ) {
    throw new TypeError("Invalid anomaly limitations");
  }
  return request.anomalies.map((draft) => {
    assertPlainIssueRecord(
      draft,
      [
        "type",
        "severity",
        "confidence",
        "message",
        "target",
        "measurements",
        "limitations",
        "observedAt",
      ],
      "Anomaly draft",
    );
    const anomaly = { ...draft, id: allocateId(), scope: capture.scope };
    if (!isAnomalyEvidence(anomaly)) throw new TypeError("Invalid anomaly evidence");
    return structuredClone(anomaly);
  });
}

export function normalizeSourcePromotion(request: IssuePromotionRequest): IssuePromotionRequest {
  if (!isIssuePromotionRequest(request)) throw new TypeError("Invalid explicit promotion");
  readIssueId(request.requestId, "requestId");
  readIssueId(request.findingId, "findingId");
  cloneSourceScope(request.scope);
  if (request.origin === "audit") readIssueId(request.runId, "runId");
  else if (request.runId !== undefined) throw new TypeError("Only audit promotion accepts runId");
  return structuredClone(request);
}

export function fingerprintSourcePromotion(request: IssuePromotionRequest): string {
  const taxonomy = request.taxonomy;
  return JSON.stringify({
    promotion: true,
    origin: request.origin,
    findingId: request.findingId,
    runId: request.runId ?? null,
    type: request.issueType,
    taxonomy: {
      domain: taxonomy.domain,
      source: taxonomy.source,
      category: taxonomy.category ?? null,
      severity: taxonomy.severity ?? null,
      tags: taxonomy.tags ?? [],
    },
  });
}

export function sourceIssueRequest(capture: IssuePromotionCapture): IssueCreateRequest | undefined {
  const source = capture.origin === "audit" ? capture.finding : capture.anomaly;
  const target = source.target;
  if (!target || (target.type === "component" && !isMountedComponentId(target.componentId))) return undefined;
  const page = capture.origin === "audit" ? capture.finding.metadata?.page : undefined;
  if (target.type !== "component" && !isPageAuditBasis(page)) return undefined;
  const content =
    capture.origin === "audit" ? capture.finding.description : capture.anomaly.message;
  if (content.trim().length === 0) return undefined;
  return {
    clientMutationId: capture.request.requestId,
    ...capture.request.scope,
    ...(target.type === "component" ? { componentId: target.componentId } :
      { target: { type: "page" as const, anchor: target.type === "page" ? target.anchor : target.selector.slice(0, 512) } }),
    ...(isPageAuditBasis(page) ? { url: page.url } : {}),
    type: capture.request.issueType,
    annotation: {
      content,
      severity:
        source.severity === "minor" || source.severity === "suggestion" ? "suggestion" : "bug",
    },
    evidence: { state: false, visual: false, operations: false, timeline: false, browser: false },
  };
}

function assertSourceArray(value: readonly unknown[], limit: number): void {
  if (!Array.isArray(value) || value.length > limit || Object.keys(value).length !== value.length) {
    throw new TypeError("Invalid bounded source array");
  }
  for (let index = 0; index < value.length; index += 1) {
    const property = Object.getOwnPropertyDescriptor(value, index);
    if (property === undefined || !("value" in property))
      throw new TypeError("Invalid source array entry");
  }
}
