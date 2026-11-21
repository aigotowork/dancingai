/** @aiPurpose Keep panel move and edge resize gestures bounded to the current viewport and owned pointer lifetime. */
import {useEffect, useRef, type KeyboardEvent, type PointerEvent, type RefObject} from "react";
import type {PagePreferences} from "./preferences.js";

export const minimumPanelHeight = 480;
type Edge = "top" | "bottom";
const gutter = 12;
const clamp = (value: number, max: number) => Math.max(0, Math.min(Math.max(0, max), value));

/** @aiPurpose Bind one panel gesture without altering its content state. @aiUsage The shell CSS height must include all toolbar/workspace children; top resize is for bottom docking. */
export function usePanelLayout(shell: RefObject<HTMLDivElement | null>, document: Document, save: (patch: Partial<PagePreferences>) => void) {
	const release = useRef<(() => void) | undefined>(undefined);
	useEffect(() => () => release.current?.(), []);
	const win = document.defaultView!;
	function resize(rect: DOMRect, delta: number, edge: Edge) {
		const maximum = Math.max(0, edge === "top" ? rect.bottom - gutter : win.innerHeight - rect.top - gutter);
		const height = Math.max(Math.min(minimumPanelHeight, maximum), Math.min(maximum, rect.height + (edge === "top" ? -delta : delta)));
		save({height});
	}
	function move(rect: DOMRect, dx: number, dy: number) {
		save({x: clamp(rect.left + dx, win.innerWidth - rect.width), y: clamp(rect.top + dy, win.innerHeight - rect.height - gutter)});
	}
	function drag(event: PointerEvent<HTMLButtonElement>, edge?: Edge) {
		if (event.button !== 0 || !shell.current) return;
		release.current?.();
		event.preventDefault();
		const element = event.currentTarget, pointerId = event.pointerId;
		const rect = shell.current.getBoundingClientRect(), x = event.clientX, y = event.clientY;
		element.focus({preventScroll: true});
		element.setPointerCapture(pointerId);
		function update(next: globalThis.PointerEvent) {
			if (next.pointerId !== pointerId) return;
			if (edge) resize(rect, next.clientY - y, edge);
			else move(rect, next.clientX - x, next.clientY - y);
		}
		function end(next?: globalThis.PointerEvent) {
			if (next && next.pointerId !== pointerId) return;
			element.removeEventListener("pointermove", update);
			element.removeEventListener("pointerup", end);
			element.removeEventListener("pointercancel", end);
			element.removeEventListener("lostpointercapture", end);
			win.removeEventListener("blur", cancel);
			win.removeEventListener("resize", cancel);
			if (element.hasPointerCapture(pointerId)) element.releasePointerCapture(pointerId);
			release.current = undefined;
		}
		const cancel = () => end();
		release.current = cancel;
		element.addEventListener("pointermove", update);
		element.addEventListener("pointerup", end);
		element.addEventListener("pointercancel", end);
		element.addEventListener("lostpointercapture", end);
		win.addEventListener("blur", cancel);
		win.addEventListener("resize", cancel);
	}
	function key(event: KeyboardEvent<HTMLButtonElement>, edge?: Edge) {
		if (!shell.current || !["ArrowUp", "ArrowDown", ...(edge ? [] : ["ArrowLeft", "ArrowRight"])].includes(event.key)) return;
		event.preventDefault();
		event.stopPropagation();
		const rect = shell.current.getBoundingClientRect(), dy = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
		if (edge) resize(rect, dy * 40, edge);
		else move(rect, event.key === "ArrowRight" ? 20 : event.key === "ArrowLeft" ? -20 : 0, dy * 20);
	}
	return {drag, key};
}
