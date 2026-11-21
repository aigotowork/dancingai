/** @aiPurpose Check delayed attachment reads and actual object URL cleanup across authority and mount boundaries. */
// @vitest-environment jsdom
import {act} from "react";
import {createRoot} from "react-dom/client";
import {afterEach, beforeEach, expect, it, vi} from "vitest";
import {ResourceBytes} from "../src/file-feedback/resource-bytes.js";

let element: HTMLDivElement, root: ReturnType<typeof createRoot>;
beforeEach(() => {
	Object.assign(globalThis, {IS_REACT_ACT_ENVIRONMENT: true});
	element = document.createElement("div"); root = createRoot(element);
	URL.createObjectURL = vi.fn(() => "blob:attachment"); URL.revokeObjectURL = vi.fn();
});
afterEach(async () => {await act(async () => root.unmount()); vi.restoreAllMocks();});
function fixture() {
	let current = true; const listeners = new Set<() => void>();
	return {isCurrent: () => current, subscribe(listener: () => void) {listeners.add(listener); return () => {listeners.delete(listener);};}, withdraw() {current = false; listeners.forEach(listener => listener());}};
}
it("does not fetch on mount; offers unsupported bytes for download and releases them on withdrawal", async () => {
	const f = fixture(), read = vi.fn(async () => ({mediaType: "application/pdf", base64: "aGVsbG8="}));
	await act(async () => root.render(<ResourceBytes name="report.pdf" read={read} {...f}/>));
	expect(read).not.toHaveBeenCalled();
	await act(async () => element.querySelector("button")!.click());
	expect(element.querySelector("img")).toBeNull(); expect(element.querySelector("a")?.download).toBe("report.pdf");
	await act(async () => f.withdraw());
	expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:attachment"); expect(element.querySelector("a")).toBeNull();
});
it("ignores an in-flight image reply after authority withdrawal", async () => {
	const f = fixture(); let answer: (value: {mediaType: string; base64: string}) => void = () => {};
	const read = () => new Promise<{mediaType: string; base64: string}>(resolve => {answer = resolve;});
	await act(async () => root.render(<ResourceBytes name="photo.png" read={read} {...f}/>));
	await act(async () => element.querySelector("button")!.click());
	await act(async () => {f.withdraw(); answer({mediaType: "image/png", base64: "aA=="});});
	expect(URL.createObjectURL).not.toHaveBeenCalled(); expect(element.querySelector("img")).toBeNull();
});
it("keeps HTML inert and releases loaded bytes on unmount", async () => {
	const f = fixture(), read = async () => ({mediaType: "text/html", base64: btoa("<b>untrusted</b>")});
	await act(async () => root.render(<ResourceBytes name="note.html" read={read} {...f}/>));
	await act(async () => element.querySelector("button")!.click());
	expect(element.querySelector("pre")?.textContent).toBe("<b>untrusted</b>"); expect(element.querySelector("b")).toBeNull();
	await act(async () => root.render(null)); expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:attachment");
});
it("drops displayed bytes when a replacement directory is selected", async () => {
	const first = fixture(), second = fixture(), read = async () => ({mediaType: "image/png", base64: "aA=="});
	await act(async () => root.render(<ResourceBytes name="old.png" read={read} {...first}/>));
	await act(async () => element.querySelector("button")!.click());
	expect(element.querySelector("img")).not.toBeNull();
	await act(async () => root.render(<ResourceBytes name="new.png" read={read} {...second}/>));
	expect(element.querySelector("img")).toBeNull(); expect(element.querySelector("a")).toBeNull();
	expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:attachment");
});
it("removes the old download when an explicit reread discovers missing bytes", async () => {
	const f = fixture(), read = vi.fn().mockResolvedValueOnce({mediaType: "image/png", base64: "aA=="}).mockRejectedValueOnce(new Error("原文件不存在"));
	await act(async () => root.render(<ResourceBytes name="gone.png" read={read} {...f}/>));
	await act(async () => element.querySelector("button")!.click());
	await act(async () => element.querySelector("button")!.click());
	expect(element.textContent).toContain("原文件不存在"); expect(element.querySelector("img")).toBeNull(); expect(element.querySelector("a")).toBeNull();
	expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:attachment");
});
