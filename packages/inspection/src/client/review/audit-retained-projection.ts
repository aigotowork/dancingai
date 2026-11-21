import type { AuditEvidenceFinding, AuditEvidenceResult } from "../../audit/index.js";
import type { ReactProviderPortLease } from "../../runtime/react/index.js";
import type { AuditFinding } from "@dancingai/inspection-contracts/values";

interface AuditFindingIdentityPort {
  acquireProviderPorts(): Pick<ReactProviderPortLease, "association"> | undefined;
}

/**
 * @aiPurpose Project Audit Core facts once into the existing retained-source model.
 * @aiUsage Supply current identity association; locator hints alone never establish a component.
 */
export function mapAuditFindings(
  audit: AuditEvidenceResult,
  identity: AuditFindingIdentityPort,
  document: Document | undefined,
  observedAt: number,
): readonly Omit<AuditFinding, "runId" | "scope">[] {
  return audit.findings.map((finding) => ({
    id: finding.id,
    category: finding.category,
    ruleId: finding.id,
    severity: finding.severity,
    title: finding.message,
    description: finding.message,
    status: "open" as const,
    target: mapLocatorTarget(finding, document, identity),
    ...(finding.locator === undefined ? {} : { source: { selector: finding.locator } }),
    taxonomy: {
      domain: "general" as const,
      source: "audit" as const,
      category: finding.category,
      severity: finding.severity,
    },
    metadata: {
      ...(finding.help === undefined ? {} : { help: finding.help }),
      ...(finding.auditLocator === undefined ? {} : { locator: finding.auditLocator }),
      ...(finding.confidence === undefined ? {} : { confidence: finding.confidence }),
      measurements: finding.measurements.map((measurement) => ({ ...measurement })),
      limitations: [...finding.limitations],
    },
    observedAt,
  }));
}

function mapLocatorTarget(
  finding: AuditEvidenceFinding,
  document: Document | undefined,
  identity: AuditFindingIdentityPort,
): NonNullable<AuditFinding["target"]> {
  if (finding.auditLocator?.scope === "page") {
    return { type: "page", anchor: finding.auditLocator.anchor };
  }
  const selector = finding.locator;
  if (selector !== undefined) {
    try {
      const element = document?.querySelector(selector);
      if (element != null) {
        const resolved = identity
          .acquireProviderPorts()
          ?.association.resolveComponentFromElement(element);
        if (resolved?.status === "ok") return { type: "component", componentId: resolved.value.id };
      }
    } catch {
      // An invalid CSS selector or unavailable association leaves an evidence hint only.
    }
    return { type: "selector", selector };
  }
  return { type: "page", anchor: document?.URL?.slice(0, 512) || "document" };
}
