/** @aiPurpose Check that missing observations never become automatic verification. */
import { expect, it } from "vitest";
import type { AuditRunListResult } from "@dancingai/inspection-contracts/protocol";
import { comparePageAudits } from "../../../src/inspection-ui/workspace/audits/compare-page-audits.js";
function run(id: string, rules: string[], patch = {}): AuditRunListResult {
	const scope = { projectId: "p", sessionId: "s" };
	return {
		...scope,
		status: "found",
		limit: 100,
		truncated: false,
		limitations: [],
		run: {
			id,
			scope,
			status: "completed",
			startedAt: 1,
			finishedAt: 2,
			findingCount: rules.length,
			truncated: false,
			limitations: [],
			page: {
				rulesetId: "rules:1",
				documentId: "doc",
				url: "https://example.org",
				registryGeneration: 1,
				definitionGeneration: 1,
				viewportWidth: 900,
				viewportHeight: 700,
				maxFindings: 50,
				...patch,
			},
		},
		findings: rules.map((rule) => ({
			id: rule,
			runId: id,
			scope,
			category: "seo",
			ruleId: rule,
			severity: "serious",
			title: rule,
			description: rule,
			status: "open",
			target: { type: "page", anchor: "page" },
			observedAt: 1,
		})),
	};
}
it("reports still failing, new and no longer observed across distinct original run identities", () => {
	const before = run("before", ["title", "description"]),
		after = run("after", ["title", "lang"]);
	after.sessionId = "reconnected";
	after.run.scope.sessionId = "reconnected";
	const result = comparePageAudits(before, after);
	expect(result.status).toBe("compared");
	if (result.status === "compared")
		expect(result.findings.map((item) => item.status)).toEqual([
			"still-failing",
			"no-longer-observed",
			"new",
		]);
	expect(before.findings[1]?.status).toBe("open");
});
it.each([
	{ rulesetId: "rules:2" },
	{ documentId: "other" },
	{ definitionGeneration: 2 },
	{ viewportWidth: 800 },
	{ url: "https://elsewhere.org" },
])("refuses changed comparison basis %o", (patch) => {
	expect(
		comparePageAudits(run("a", ["title"]), run("b", [], patch)).status,
	).toBe("incomparable");
});
it("keeps missing/expired and truncated/partial evidence distinct from disappearance", () => {
	const before = run("a", ["title"]),
		after = run("b", []);
	expect(comparePageAudits(before, undefined).status).toBe("unavailable");
	after.truncated = true;
	after.limitations = ["finding-limit"];
	expect(comparePageAudits(before, after)).toMatchObject({
		status: "incomparable",
		reason: "incomplete-observation",
	});
});

it("allows a new registry observation while retaining the same definition generation", () => {
  expect(comparePageAudits(run("a", ["title"]), run("b", [], { registryGeneration: 9 })).status).toBe("compared");
});
