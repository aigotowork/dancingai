/** @aiPurpose Verify the original edge-resize hook's bounds, keyboard route and finite pointer ownership. */
// @vitest-environment jsdom
import {act, useRef} from "react";
import {createRoot} from "react-dom/client";
import {afterEach, beforeEach, expect, it, vi} from "vitest";
import {usePanelLayout} from "../src/v2/panel-layout.js";
import type {PagePreferences} from "../src/v2/preferences.js";

let root: ReturnType<typeof createRoot>, container: HTMLDivElement;
let top: HTMLButtonElement, bottom: HTMLButtonElement;
let bounds: DOMRect, patches: Partial<PagePreferences>[];
const originalHeight = window.innerHeight;
function Panel() {
	const shell = useRef<HTMLDivElement>(null);
	const layout = usePanelLayout(shell, document, patch => patches.push(patch));
	return <div ref={shell}>{(["top", "bottom"] as const).map(edge => <button key={edge} data-edge={edge}
		onPointerDown={event => layout.drag(event, edge)} onKeyDown={event => layout.key(event, edge)} />)}</div>;
}
beforeEach(async () => {
	Object.assign(globalThis, {IS_REACT_ACT_ENVIRONMENT: true});
	Object.defineProperty(window, "innerHeight", {configurable: true, value: 1000});
	patches = []; bounds = new DOMRect(0, 24, 420, 640);
	container = document.createElement("div"); document.body.append(container); root = createRoot(container);
	await act(async () => root.render(<Panel />));
	vi.spyOn(container.firstElementChild!, "getBoundingClientRect").mockImplementation(() => bounds);
	top = container.querySelector('[data-edge="top"]')!;
	bottom = container.querySelector('[data-edge="bottom"]')!;
	for (const button of [top, bottom]) {
		const captures = new Set<number>();
		Object.assign(button, {
			setPointerCapture: vi.fn((id: number) => {captures.add(id);}),
			hasPointerCapture: (id: number) => captures.has(id),
			releasePointerCapture: vi.fn((id: number) => {captures.delete(id);}),
		});
	}
});
afterEach(async () => {
	await act(async () => root.unmount()); container.remove(); vi.restoreAllMocks();
	Object.defineProperty(window, "innerHeight", {configurable: true, value: originalHeight});
});
async function key(button: HTMLButtonElement, key: string) {
	await act(async () => button.dispatchEvent(new KeyboardEvent("keydown", {key, bubbles: true})));
}
async function pointer(button: HTMLButtonElement, type: string, y: number, id = 1) {
	const event = new MouseEvent(type, {button: 0, clientY: y, bubbles: true});
	Object.defineProperty(event, "pointerId", {value: id});
	await act(async () => button.dispatchEvent(event));
}

it("keeps keyboard resize direction and minimum/viewport bounds for both edges", async () => {
	await key(bottom, "ArrowDown"); expect(patches.at(-1)).toEqual({height: 680});
	await key(bottom, "ArrowUp"); expect(patches.at(-1)).toEqual({height: 600});
	bounds = new DOMRect(0, 24, 420, 480);
	await key(bottom, "ArrowUp"); expect(patches.at(-1)).toEqual({height: 480});
	bounds = new DOMRect(0, 24, 420, 960);
	await key(bottom, "ArrowDown"); expect(patches.at(-1)).toEqual({height: 964});
	Object.defineProperty(window, "innerHeight", {configurable: true, value: 400});
	await key(bottom, "ArrowDown"); expect(patches.at(-1)).toEqual({height: 364});
	bounds = new DOMRect(0, 100, 420, 600);
	await key(top, "ArrowUp"); expect(patches.at(-1)).toEqual({height: 640});
	await key(top, "ArrowDown"); expect(patches.at(-1)).toEqual({height: 560});
});

it("clamps pointer resize and stops accepting movement on cancel, blur and unmount", async () => {
	await pointer(bottom, "pointerdown", 664);
	await pointer(bottom, "pointermove", 800, 2); expect(patches).toHaveLength(0);
	await pointer(bottom, "pointermove", 2000); expect(patches.at(-1)).toEqual({height: 964});
	await pointer(bottom, "pointermove", -100); expect(patches.at(-1)).toEqual({height: 480});
	await pointer(bottom, "pointercancel", -100);
	expect(bottom.releasePointerCapture).toHaveBeenCalledWith(1);
	const cancelled = patches.length;
	await pointer(bottom, "pointermove", 900); expect(patches).toHaveLength(cancelled);
	await pointer(top, "pointerdown", 24);
	await pointer(top, "pointermove", -2000); expect(patches.at(-1)).toEqual({height: 652});
	await act(async () => window.dispatchEvent(new Event("blur")));
	expect(top.releasePointerCapture).toHaveBeenCalledWith(1);
	const blurred = patches.length;
	await pointer(top, "pointermove", 100); expect(patches).toHaveLength(blurred);
	await pointer(bottom, "pointerdown", 664);
	await act(async () => root.render(null));
	expect(bottom.hasPointerCapture(1)).toBe(false);
	await pointer(bottom, "pointermove", 800); expect(patches).toHaveLength(blurred);
});
