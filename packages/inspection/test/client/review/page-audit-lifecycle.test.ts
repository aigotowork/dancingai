/** @aiPurpose Verify DOM page sources, canonical promotion, original-request retention and conservative comparisons. */
// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import { ComponentDebugBus } from "@dancingai/inspection/core";
import { runAudit } from "@dancingai/inspection/audit";
import { isRunPageAuditResult } from "@dancingai/inspection-contracts/protocol";
import { createClientPageAuditLifecycle } from "../../../src/client/review/page-audit-lifecycle.js";
import { createClientRuntimeReviewSessionLifecycle } from "../../../src/client/review/runtime-review-session-lifecycle.js";

const scope = {
	projectId: "page-audit-project",
	sessionId: "page-audit-session",
};
function fixture() {
	let time = 1;
	const document = new DOMParser().parseFromString(
		'<!doctype html><html lang="en"><head></head><body><main><h1>Audit page</h1></main></body></html>',
		"text/html",
	);
	const bus = new ComponentDebugBus({
		appName: "page-audit",
		...scope,
		issues: { clock: () => time, sources: { ttlMs: 10 } },
	});
	bus.replaceComponentIndex({ generation: 1, capturedAt: 1, records: [] });
	const sessions = createClientRuntimeReviewSessionLifecycle();
	sessions.replace(scope.sessionId);
	const runner = vi.fn(runAudit);
	const lifecycle = createClientPageAuditLifecycle({
		bus,
		sessions,
		document,
		auditRunner: runner,
		identity: {
			identityStatus: {
				status: "ready",
				definitionGeneration: 1,
				indexGeneration: 1,
			},
			acquireProviderPorts: () => undefined,
			isProviderContextCurrent: () => true,
		},
	});
	return {
		bus,
		runner,
		lifecycle,
		sessions,
		expire: () => {
			time = 100;
		},
		close() {
			lifecycle.dispose();
			sessions.dispose();
			bus.dispose();
		},
	};
}
it("retains real global metadata without inventing a component; promotion preserves original finding", async () => {
	const f = fixture();
	try {
		const params = {
			requestId: "original",
			explicit: true as const,
			maxFindings: 50,
		};
		const result = await f.lifecycle.runPageAudit(
			params,
			scope,
			new AbortController().signal,
		);
		expect(isRunPageAuditResult(result, params, scope)).toBe(true);
		if (!("run" in result)) throw new Error(JSON.stringify(result));
		const retained = f.bus.getAuditRun({
			scope,
			runId: result.run.id,
			limit: 100,
		});
		if (!("findings" in retained)) throw new Error("missing findings");
		const finding = retained.findings.find(
			(item) => item.id === "seo-title-exists",
		);
		expect(finding?.target?.type).toBe("page");
		if (!finding) throw new Error(JSON.stringify(retained.findings));
		const promoted = await f.bus.promoteIssue({
			scope,
			requestId: "promote",
			origin: "audit",
			runId: result.run.id,
			findingId: finding.id,
			taxonomy: { domain: "discoverability", source: "audit" },
			issueType: "manual_review",
			explicit: true,
			requestedAt: 1,
		});
		expect(promoted.status).toBe("created");
		if (!("issue" in promoted)) throw new Error("no Issue");
		expect(promoted.issue.target?.type).toBe("page");
		expect(promoted.issue.component).toBeUndefined();
		expect(promoted.issue.promotion).toMatchObject({
			finding: {
				id: finding.id,
				runId: result.run.id,
				metadata: { page: result.run.page },
			},
		});
		expect(promoted.issue.resolution.status).toBe("open");
		expect(
			(
				await f.lifecycle.runPageAudit(
					params,
					scope,
					new AbortController().signal,
				)
			).status,
		).toBe("existing");
		expect(f.runner).toHaveBeenCalledTimes(1);
		f.expire();
		expect(
			(
				await f.lifecycle.runPageAudit(
					params,
					scope,
					new AbortController().signal,
				)
			).status,
		).toBe("expired");
		expect(f.runner).toHaveBeenCalledTimes(1);
	} finally {
		f.close();
	}
});
it("never recollects a failed request and keeps session replacement separate from a new explicit check", async () => {
	const f = fixture();
	try {
		f.runner.mockImplementation(() => {
			throw new Error("collector unavailable");
		});
		const params = { requestId: "failed", explicit: true as const };
		await f.lifecycle.runPageAudit(params, scope, new AbortController().signal);
		await f.lifecycle.runPageAudit(params, scope, new AbortController().signal);
		expect(f.runner).toHaveBeenCalledTimes(1);
		expect(
			(
				await f.lifecycle.runPageAudit(
					{ ...params, maxFindings: 1 },
					scope,
					new AbortController().signal,
				)
			).status,
		).toBe("conflict");
		expect(
			await f.lifecycle.runPageAudit(
				params,
				{ ...scope, sessionId: "new" },
				new AbortController().signal,
			),
		).toMatchObject({ status: "expired", reason: "session-replaced" });
	} finally {
		f.close();
	}
});

it("keeps page identity stable per installation without secure-context randomUUID", async () => {
	vi.stubGlobal("crypto", {});
	let first: ReturnType<typeof fixture> | undefined;
	let second: ReturnType<typeof fixture> | undefined;
	try {
		first = fixture(); second = fixture();
		const params = { requestId: "http-lan", explicit: true as const };
		const read = (f: ReturnType<typeof fixture>, requestId: string) => f.lifecycle.runPageAudit(
			{ ...params, requestId }, scope, new AbortController().signal,
		);
		const a = await read(first, "first"), again = await read(first, "second"), b = await read(second, "first");
		expect(isRunPageAuditResult(a, { ...params, requestId: "first" }, scope)).toBe(true);
		expect(isRunPageAuditResult(again, { ...params, requestId: "second" }, scope)).toBe(true);
		expect(isRunPageAuditResult(b, { ...params, requestId: "first" }, scope)).toBe(true);
		if (!("run" in a) || !("run" in again) || !("run" in b)) throw new Error("Missing original audit basis");
		expect(a.run.page.documentId).toBe(again.run.page.documentId);
		expect(a.run.page.documentId).not.toBe(b.run.page.documentId);
	} finally {
		first?.close(); second?.close(); vi.unstubAllGlobals();
	}
});
