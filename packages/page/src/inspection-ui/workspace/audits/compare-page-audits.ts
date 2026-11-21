/** @aiPurpose Compare two explicitly selected page runs while preserving original finding identity and evidence limits. */
import type { AuditFinding, GetAuditRunResult } from "@dancingai/inspection-contracts/protocol";

export interface PageAuditDifference {
	status: "still-failing" | "new" | "no-longer-observed";
	baseline?: AuditFinding;
	current?: AuditFinding;
}
export type PageAuditComparison =
	| { status: "unavailable" | "incomparable"; reason: string }
	| {
			status: "compared";
			baselineRunId: string;
			currentRunId: string;
			findings: readonly PageAuditDifference[];
	  };

/** @aiPurpose Explain changed observations without resolving an Issue or accepting Feedback. @aiUsage Supply complete canonical original and newly collected results; absent evidence stays unavailable. */
export function comparePageAudits(
	baseline: GetAuditRunResult | undefined,
	current: GetAuditRunResult | undefined,
): PageAuditComparison {
	if (!baseline || !current || !("run" in baseline) || !("run" in current))
		return {
			status: "unavailable",
			reason: "original-or-current-run-unavailable",
		};
	const a = baseline.run.page,
		b = current.run.page;
	if (!a || !b) return { status: "incomparable", reason: "page-basis-missing" };
	if (baseline.run.id === current.run.id)
		return { status: "incomparable", reason: "new-run-required" };
	if (
		baseline.truncated ||
		current.truncated ||
		baseline.limitations.length ||
		current.limitations.length ||
		baseline.findings.length !== baseline.run.findingCount ||
		current.findings.length !== current.run.findingCount
	)
		return { status: "incomparable", reason: "incomplete-observation" };
	if (baseline.projectId !== current.projectId || a.url !== b.url)
		return { status: "incomparable", reason: "page-scope-changed" };
	if (a.rulesetId !== b.rulesetId || a.maxFindings !== b.maxFindings)
		return { status: "incomparable", reason: "criteria-changed" };
	// Session is provenance, not comparison identity. Reconnects on the same installation may compare;
	// replacement Documents have no trusted build continuity contract in this bounded first slice.
	if (
		a.documentId !== b.documentId ||
		a.definitionGeneration !== b.definitionGeneration
	)
		return { status: "incomparable", reason: "document-or-build-changed" };
	if (
		a.viewportWidth !== b.viewportWidth ||
		a.viewportHeight !== b.viewportHeight
	)
		return { status: "incomparable", reason: "viewport-changed" };
	const key = (finding: AuditFinding) => {
		const locator = finding.metadata?.locator as
			| { scope?: string; anchor?: string; primarySelector?: string }
			| undefined;
		const target =
			locator?.scope === "page"
				? ["page", locator.anchor]
				: locator?.scope === "element"
					? ["selector", locator.primarySelector]
					: finding.target;
		return JSON.stringify([finding.ruleId, finding.category, target ?? null]);
	};
	const old = new Map(
		baseline.findings.map((finding) => [key(finding), finding]),
	);
	const next = new Map(
		current.findings.map((finding) => [key(finding), finding]),
	);
	if (
		old.size !== baseline.findings.length ||
		next.size !== current.findings.length
	)
		return { status: "incomparable", reason: "ambiguous-finding-identity" };
	const findings: PageAuditDifference[] = [];
	for (const [id, finding] of old)
		findings.push(
			next.has(id)
				? { status: "still-failing", baseline: finding, current: next.get(id)! }
				: { status: "no-longer-observed", baseline: finding },
		);
	for (const [id, finding] of next)
		if (!old.has(id)) findings.push({ status: "new", current: finding });
	return {
		status: "compared",
		baselineRunId: baseline.run.id,
		currentRunId: current.run.id,
		findings,
	};
}
