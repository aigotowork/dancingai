/** @aiPurpose Save original scratch synchronously before host disposal and expose storage failures honestly. */
import type { PageInspectionController } from "../inspection-ui/control/index.js";
import type { PageControlSnapshotAdapter } from "../inspection-ui/presentation/index.js";
import { saveDraft, type SavedDraft } from "./preferences.js";
export function createDraftStorage(
	document: Document,
	controller: PageInspectionController,
	adapter: PageControlSnapshotAdapter,
	saved: SavedDraft | null,
	persistent = true,
) {
	let restored = saved,
		available = true;
	const listeners = new Set<() => void>();
	function write(value: SavedDraft | null) {
		if (!persistent) return;
		const next = saveDraft(document, value);
		if (next !== available) {
			available = next;
			listeners.forEach((listener) => listener());
		}
	}
	function persist() {
		if (!persistent) return;
		const snapshot = adapter.getSnapshot();
		if (snapshot.phase === "disposed") return;
		if (snapshot.receipt) {
			write(null);
			return;
		}
		const frozen = snapshot.frozenInput,
			annotation = frozen?.annotation ?? snapshot.annotation;
		const references = controller.getReferenceImageDrafts().length;
		if (!annotation && !restored && !references) {
			write(null);
			return;
		}
		write({
			annotation,
			severity: frozen?.severity ?? snapshot.severity,
			includeScreenshot:
				frozen?.includeScreenshot ?? snapshot.includeScreenshot === true,
			savedAt: Date.now(),
			targetLabel: snapshot.targetLabel ?? restored?.targetLabel,
			sessionId:
				frozen?.sessionId ?? snapshot.sessionLabel ?? restored?.sessionId,
			uncertain:
				["submitting", "outcome-unknown", "unbound-unknown"].includes(
					snapshot.task,
				) || restored?.uncertain,
			referenceCount: references || restored?.referenceCount,
		});
	}
	const release = adapter.subscribe(persist);
	document.defaultView?.addEventListener("pagehide", persist);
	return {
		getSnapshot: () => available,
		subscribe(listener: () => void) {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		},
		restored() {
			restored = null;
		},
		discard() {
			restored = null;
			write(null);
		},
		dispose() {
			persist();
			release();
			document.defaultView?.removeEventListener("pagehide", persist);
			listeners.clear();
		},
	};
}
export type DraftStorage = ReturnType<typeof createDraftStorage>;
