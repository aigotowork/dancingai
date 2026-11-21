import {RunPageAuditParamsSchema} from "../schema/review-issue.js";
/** @aiPurpose Define explicit whole-page collection over canonical retained Audit sources. */
import type { EvidenceScope } from "../evidence.js";
import {
	hasOnlyKeys,
	hasOptionalLimit,
	isCanonicalBoundedString,
	MAX_IDENTIFIER_LENGTH,
} from "../internal/validation.js";
import { isAuditRun, type RunComponentAuditResult } from "./audit.js";
import {
	isAbsentReviewResult,
	isReviewRecord,
	isReviewResultLimitations,
	isReviewResultScope,
	matchesReviewScope,
} from "./validation.js";

/** @aiPurpose Carry one finite explicit page audit intent. @aiUsage Reuse the same requestId only for original-result recovery. */
export type RunPageAuditParams = import("zod").infer<typeof import("../schema/review-issue.js").RunPageAuditParamsSchema>;
type WithoutComponent<T> = T extends unknown ? Omit<T, "componentId"> : never;
export type RunPageAuditResult = import("zod").infer<typeof import("../schema/review-issue.js").RunPageAuditResultSchema>;

/** @aiPurpose Admit a bounded page request without a synthetic component. @aiUsage Validate before dispatch. */
export function checkRunPageAuditParamsConstraints(
	value: unknown,
): value is RunPageAuditParams {
	return (
		isReviewRecord(value) &&
		hasOnlyKeys(value, ["requestId", "explicit", "maxFindings"]) &&
		isCanonicalBoundedString(value.requestId, MAX_IDENTIFIER_LENGTH) &&
		value.explicit === true &&
		hasOptionalLimit(value, "maxFindings", 100)
	);
}

/** @aiPurpose Correlate page result identity and canonical retained basis. @aiUsage Supply the original request and admitted session. */
export function isRunPageAuditResult(
	value: unknown,
	params: RunPageAuditParams,
	scope: EvidenceScope,
): value is RunPageAuditResult {
	try {
		if (
			!checkRunPageAuditParamsConstraints(params) ||
			!isReviewResultScope(scope) ||
			!isReviewRecord(value) ||
			value.requestId !== params.requestId ||
			value.maxFindings !== (params.maxFindings ?? 50) ||
			!matchesReviewScope(value, scope)
		)
			return false;
		const keys = [
			"status",
			"projectId",
			"sessionId",
			"requestId",
			"maxFindings",
		];
		if (value.status === "conflict" || value.status === "not-found")
			return hasOnlyKeys(value, keys);
		if (value.status === "expired")
			return (
				hasOnlyKeys(value, [...keys, "reason"]) &&
				["ttl", "evicted", "session-replaced"].includes(String(value.reason))
			);
		if (value.status === "unavailable")
			return value.reason === "capacity"
				? hasOnlyKeys(value, [...keys, "reason"])
				: isAbsentReviewResult(
						value,
						scope,
						["requestId", "maxFindings"],
						false,
					);
		const limitations = value.limitations;
		return (
			(value.status === "completed" || value.status === "existing") &&
			hasOnlyKeys(value, [...keys, "run", "truncated", "limitations"]) &&
			isAuditRun(value.run) &&
			value.run.status === "completed" &&
			matchesReviewScope(value.run.scope, scope) &&
			value.run.page !== undefined &&
			value.run.page.maxFindings === value.maxFindings &&
			value.run.findingCount <= value.maxFindings &&
			value.truncated === value.run.truncated &&
			isReviewResultLimitations(limitations, 16) &&
			value.run.limitations.every((item) => limitations.includes(item))
		);
	} catch {
		return false;
	}
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isRunPageAuditParams(value: unknown): value is RunPageAuditParams {
  try {return checkRunPageAuditParamsConstraints(value) && RunPageAuditParamsSchema.safeParse(value).success;} catch {return false;}
}
