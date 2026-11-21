/** @aiPurpose Persist presentation choices and bounded scratch text without restoring live object authority. */
import type { IssueSeverity } from "@dancingai/inspection-contracts/protocol";

export type PageMode = "lightweight" | "standard";
export interface PagePreferences {
	mode: PageMode;
	side: "left" | "right";
	density: "simple" | "detailed";
	shortcuts: boolean;
	selectionDestination: "feedback" | "details";
	x?: number | undefined;
	y?: number | undefined;
	height?: number | undefined;
}
export interface SavedDraft {
	annotation: string;
	severity: IssueSeverity;
	includeScreenshot: boolean;
	savedAt: number;
	targetLabel?: string | undefined;
	sessionId?: string | undefined;
	uncertain?: boolean | undefined;
	referenceCount?: number | undefined;
}
const defaults: PagePreferences = {
	mode: "lightweight",
	side: "right",
	density: "simple",
	shortcuts: true,
	selectionDestination: "feedback",
};
const preferenceKey = "dancingai.page-tools.v2.preferences";
function read(storage: Storage | undefined, key: string): unknown {
	try {
		return JSON.parse(storage?.getItem(key) ?? "null");
	} catch {
		return null;
	}
}
function record(value: unknown): value is Record<string, unknown> {
	return !!value && typeof value === "object" && !Array.isArray(value);
}
/** @aiPurpose Read validated display preferences. @aiUsage Missing/blocked storage uses defaults and never prevents feedback. */
export function readPreferences(document: Document, persistent = true): PagePreferences {
	if (!persistent) return { ...defaults };
	let value: unknown;
	try {
		value = read(document.defaultView?.localStorage, preferenceKey);
	} catch {
		return { ...defaults };
	}
	if (!record(value)) return { ...defaults };
	const result = { ...defaults };
	if (value.mode === "lightweight" || value.mode === "standard") result.mode = value.mode;
	if (value.side === "left" || value.side === "right") result.side = value.side;
	if (value.density === "simple" || value.density === "detailed")
		result.density = value.density;
	if (typeof value.shortcuts === "boolean") result.shortcuts = value.shortcuts;
	if (
		value.selectionDestination === "feedback" ||
		value.selectionDestination === "details"
	)
		result.selectionDestination = value.selectionDestination;
	for (const key of ["x", "y", "height"] as const)
		if (typeof value[key] === "number" && Number.isFinite(value[key]))
			result[key] = Math.max(0, Math.min(10000, value[key]));
	return result;
}
/** @aiPurpose Save only visual preferences. @aiUsage A storage failure leaves the current surface usable. */
export function savePreferences(
	document: Document,
	value: PagePreferences,
): void {
	try {
		document.defaultView?.localStorage.setItem(
			preferenceKey,
			JSON.stringify(value),
		);
	} catch {
		/* Session display remains usable. */
	}
}
function draftKey(document: Document) {
	return `dancingai.page-tools.v2.draft:${document.location.pathname}`;
}
/** @aiPurpose Recover bounded scratch text as historical user input. @aiUsage Never adopt saved session/target as current authority. */
export function readDraft(document: Document): SavedDraft | null {
	let value: unknown;
	try {
		value = read(document.defaultView?.sessionStorage, draftKey(document));
	} catch {
		return null;
	}
	if (
		!record(value) ||
		typeof value.annotation !== "string" ||
		value.annotation.length > 4096 ||
		!["bug", "suggestion", "question"].includes(String(value.severity)) ||
		typeof value.includeScreenshot !== "boolean" ||
		typeof value.savedAt !== "number"
	)
		return null;
	return {
		annotation: value.annotation,
		severity: value.severity as IssueSeverity,
		includeScreenshot: value.includeScreenshot,
		savedAt: value.savedAt,
		...(typeof value.targetLabel === "string"
			? { targetLabel: value.targetLabel.slice(0, 256) }
			: {}),
		...(typeof value.sessionId === "string"
			? { sessionId: value.sessionId.slice(0, 256) }
			: {}),
		...(value.uncertain === true ? { uncertain: true } : {}),
		...(typeof value.referenceCount === "number"
			? { referenceCount: value.referenceCount }
			: {}),
	};
}
/** @aiPurpose Retain text without credentials or image bytes. @aiUsage Return false when tab storage cannot provide reload recovery. */
export function saveDraft(
	document: Document,
	value: SavedDraft | null,
): boolean {
	try {
		const storage = document.defaultView?.sessionStorage;
		if (!storage) return false;
		if (value) storage.setItem(draftKey(document), JSON.stringify(value));
		else storage.removeItem(draftKey(document));
		return true;
	} catch {
		return false;
	}
}
