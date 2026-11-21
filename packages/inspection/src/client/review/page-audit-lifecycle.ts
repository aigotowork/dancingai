/** @aiPurpose Collect whole-page findings once per explicit request and retain canonical sources for triage. */
import {
	normalizeAuditResult,
	PAGE_AUDIT_RULESET_ID,
	runAudit,
	type AuditRunner,
} from "../../audit/index.js";
import type {
	EvidenceScope,
	RunPageAuditParams,
	RunPageAuditResult,
} from "@dancingai/inspection-contracts/protocol";
import type { ComponentDebugBus } from "../../runtime/core/index.js";
import { createId } from "@dancingai/inspection-contracts/values";
import { mapAuditFindings } from "./audit-retained-projection.js";
import type { RetainedSourceIdentityPort } from "./retained-source-lifecycle.js";
import type { ComponentIdentityStatus } from "../identity/identity-lifecycle.js";
import type { ClientRuntimeReviewSessionLifecycle } from "./runtime-review-session-lifecycle.js";

interface Options {
	bus: Pick<
		ComponentDebugBus,
		"beginSourceCapture" | "retainAuditRun" | "getAuditRun"
	>;
	identity: RetainedSourceIdentityPort & {
		readonly identityStatus: ComponentIdentityStatus;
	};
	sessions: ClientRuntimeReviewSessionLifecycle;
	document?: Document;
	now?: () => number;
	auditRunner?: AuditRunner;
}
type Entry = {
	fingerprint: string;
	scope: EvidenceScope;
	runId?: string;
	terminal?: RunPageAuditResult;
};

/** @aiPurpose Own a bounded installation ledger without replay after expiry or unknown collection. @aiUsage Dispose with Client; reconnect retains original source identities, never readmits old IDs. */
export function createClientPageAuditLifecycle(options: Options) {
	const ledger = new Map<string, Entry>();
	// Installation-local comparison identity, not an authentication token or UUID contract.
	const documentId = createId("page-document");
	const now = options.now ?? Date.now;
	let disposed = false;

	return {
		dispose() {
			disposed = true;
			ledger.clear();
		},
		async runPageAudit(
			params: RunPageAuditParams,
			scope: EvidenceScope,
			signal: AbortSignal,
		): Promise<RunPageAuditResult> {
			const maxFindings = params.maxFindings ?? 50;
			const identity = { ...scope, requestId: params.requestId, maxFindings };
			const unavailable = (
				reason:
					| "disposed"
					| "collection-failed"
					| "stale-generation"
					| "capacity"
					| "session-unavailable"
					| "provider-unavailable",
			): RunPageAuditResult => ({ ...identity, status: "unavailable", reason });
			if (disposed || signal.aborted) return unavailable("disposed");
			const fingerprint = JSON.stringify({
				maxFindings,
				projectId: scope.projectId,
			});
			const previous = ledger.get(params.requestId);
			if (previous) {
				if (previous.fingerprint !== fingerprint)
					return { ...identity, status: "conflict" };
				if (previous.scope.sessionId !== scope.sessionId)
					return { ...identity, status: "expired", reason: "session-replaced" };
				if (previous.runId) {
					const retained = options.bus.getAuditRun({
						scope,
						runId: previous.runId,
						limit: maxFindings,
					});
					if (retained.status === "expired" || retained.status === "not-found")
						return { ...identity, ...retained };
					if (retained.status === "unavailable")
						return unavailable("provider-unavailable");
					return {
						...identity,
						status: "existing",
						run: retained.run,
						truncated: retained.truncated,
						limitations: [...retained.limitations],
					};
				}
				return previous.terminal ?? unavailable("collection-failed");
			}
			if (ledger.size >= 256) return unavailable("capacity");
			const entry: Entry = { fingerprint, scope: { ...scope } };
			// Reserve before invoking any producer. Failed/unknown collection never authorizes replay.
			ledger.set(params.requestId, entry);
			let result: RunPageAuditResult;
			try {
				const capture = options.bus.beginSourceCapture(scope);
				const doc = options.document;
				const definitions = options.identity.identityStatus;
				if (
					capture.status !== "ready" ||
					!doc ||
					definitions.status !== "ready"
				)
					result = unavailable("provider-unavailable");
				else {
					const startedAt = now();
					const page = {
						rulesetId: PAGE_AUDIT_RULESET_ID,
						documentId,
						url: doc.URL,
						registryGeneration: capture.capture.registryGeneration,
						definitionGeneration: definitions.definitionGeneration,
						viewportWidth: doc.defaultView?.innerWidth ?? 0,
						viewportHeight: doc.defaultView?.innerHeight ?? 0,
						maxFindings,
					};
					const audit = normalizeAuditResult(
						(options.auditRunner ?? runAudit)(doc, { maxFindings }),
						maxFindings,
					);
					if (audit.status === "unavailable")
						result = unavailable("collection-failed");
					else if (
						disposed ||
						signal.aborted ||
						options.sessions.getSnapshot().sessionId !== scope.sessionId ||
						!options.identity.isProviderContextCurrent(
							capture.capture.registryGeneration,
						) ||
						doc.URL !== page.url ||
						(doc.defaultView?.innerWidth ?? 0) !== page.viewportWidth ||
						(doc.defaultView?.innerHeight ?? 0) !== page.viewportHeight
					)
						result = unavailable("stale-generation");
					else {
						const retained = options.bus.retainAuditRun({
							capture: capture.capture,
							run: {
								status: "completed",
								startedAt,
								finishedAt: now(),
								truncated: audit.truncated,
								limitations: [...audit.limitations],
								page,
							},
							findings: mapAuditFindings(
								audit,
								options.identity,
								doc,
								startedAt,
							).map((finding) => ({
								...finding,
								metadata: { ...finding.metadata, page },
							})),
						});
						if (
							retained.status === "expired" ||
							retained.status === "not-found"
						)
							result = { ...identity, ...retained };
						else if (retained.status === "unavailable")
							result = unavailable(
								retained.reason === "capacity"
									? "capacity"
									: "provider-unavailable",
							);
						else {
							entry.runId = retained.run.id;
							return {
								...identity,
								status: "completed",
								run: retained.run,
								truncated: retained.truncated,
								limitations: [...retained.limitations],
							};
						}
					}
				}
			} catch {
				result = unavailable("collection-failed");
			}
			entry.terminal = result;
			return result;
		},
	};
}
