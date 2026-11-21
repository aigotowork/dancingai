/** @aiPurpose Check the no-replay and scope-withdrawal boundaries around a page file submission. */
// @vitest-environment jsdom
import {beforeEach, expect, it, vi} from "vitest";
import type {PageInspectionController} from "@dancingai/inspection-page/inspection-ui/control";
import type {PageV2Scope} from "../src/v2/contracts.js";
import {createPageFileFeedbackController, canSubmitPageFileFeedback} from "../src/file-feedback/controller.js";
import type {PageFileFeedbackOptions, PagePreparedSubmission} from "../src/file-feedback/contracts.js";
import {localFeedbackConversationIntent} from "@dancingai/api/local-feedback";
import type {LocalFeedbackConversationInput} from "@dancingai/api/local-feedback";
import type {LocalFeedbackMaterialInput, LocalFeedbackSaveInput} from "@dancingai/api/local-feedback";

beforeEach(() => sessionStorage.clear());
function setup(save = vi.fn(async () => ({state: "unknown", materials: [], gaps: []}))) {
	let admitted = true;
	let listener: (() => void) | undefined;
	const selection = {selectionId: "selection", selectedAt: 100, target: {type: "page", anchor: "Page"}};
	const draft = {getSnapshot: () => ({task: "review-draft", canSubmit: true, canStartReview: true, busy: false, selection, annotation: "对齐不一致", severity: "bug", includeScreenshot: false}), getReferenceImageDrafts: () => [], discardTask: vi.fn(), updateAnnotation: vi.fn(), setReferenceImages: vi.fn()} as unknown as PageInspectionController;
	const request = vi.fn(async () => ({status: "unavailable", reason: "capture-failed", projectId: "runtime", sessionId: "session"}));
	const scope = {session: {projectId: "runtime", id: "session"}, isCurrent: () => admitted, transport: {request}} as unknown as PageV2Scope;
	const binding = {directory: ".", writable: true, rootId: 'root', instanceId: 'instance', bindingId: 'binding'};
  const native = vi.fn(async (input: LocalFeedbackConversationInput) => ({state: 'unknown', scope: binding, originalRequest: await localFeedbackConversationIntent(input)}));
  const options = {client: {binding, save, submitFeedback: save, submitConversations: native}, root: {workspace: "/tmp/page-native", label: "测试", writable: true}, isCurrent: () => admitted, subscribe: (next: () => void) => {listener = next; return () => {listener = undefined;};}} as unknown as PageFileFeedbackOptions;
	const model = createPageFileFeedbackController(options, document, draft);
	return {model, scope, save, native, request, draft, options, withdraw() {admitted = false; listener?.();}};
}
it("uses preview without creating an Issue and never automatically replays unknown after reload", async () => {
	const f = setup();
	await f.model.submit(f.scope);
	expect(f.request).toHaveBeenCalledWith(expect.objectContaining({method: "capture_review_preview"}));
	expect(f.save).toHaveBeenCalledTimes(1);
	expect(f.save.mock.calls[0]?.[0]).toMatchObject({content: "对齐不一致", materials: [{name: "runtime-preview", state: "unavailable"}]});
	expect(f.model.getSnapshot().phase).toBe("unknown");
	await f.model.submit(f.scope);
	f.model.dispose();
	const reopened = createPageFileFeedbackController(f.options, document, f.draft);
	expect(reopened.getSnapshot().phase).toBe("unknown");
	await reopened.submit(f.scope);
	expect(f.save).toHaveBeenCalledTimes(1);
	reopened.dispose();
});
it("does not treat cancellation as write failure or adopt a late saved result", async () => {
	let answer: (value: unknown) => void = () => {};
	const save = vi.fn(() => new Promise(resolve => {answer = resolve;}));
	const f = setup(save as never);
	const work = f.model.submit(f.scope);
	await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(1));
	f.model.cancel();
	answer({state: "saved", address: ".icomments.yaml#comments/c100", materials: [], gaps: []});
	await work;
	expect(f.model.getSnapshot().phase).toBe("unknown");
	expect(f.draft.discardTask).not.toHaveBeenCalled();
	f.model.dispose();
});
it("stops before file dispatch when the original host withdraws during preview", async () => {
	const f = setup();
	let preview: (value: unknown) => void = () => {};
	f.request.mockImplementation(() => new Promise(resolve => {preview = resolve;}) as never);
	const work = f.model.submit(f.scope);
	f.withdraw();
	preview({});
	await work;
	expect(f.save).not.toHaveBeenCalled();
	expect(f.model.getSnapshot()).toMatchObject({phase: "idle", current: false});
	f.model.dispose();
});
it("preserves scratch on known refusal and clears it only after a saved result", async () => {
	const save = vi.fn().mockResolvedValueOnce({state: "refused", effect: "none", message: "只读", materials: [], gaps: []}).mockResolvedValueOnce({state: "saved", address: "a#comments/c100", materials: [], gaps: []});
	const f = setup(save);
	await f.model.submit(f.scope);
	expect(f.model.getSnapshot().phase).toBe("refused");
	expect(f.draft.discardTask).not.toHaveBeenCalled();
	await f.model.submit(f.scope);
	expect(f.model.getSnapshot().phase).toBe("saved");
	expect(f.draft.updateAnnotation).toHaveBeenCalledWith("");
	expect(f.draft.discardTask).not.toHaveBeenCalled();
	f.model.dispose();
});
it("waits for required host materials and blocks the Annotation while preparation is unresolved", async () => {
  const f = setup(vi.fn().mockResolvedValue({state:"saved",address:"a#comments/c100",materials:[],gaps:[]}));
  f.model.dispose();
  const prepareSubmission = vi.fn().mockRejectedValueOnce(new Error("必需材料尚未确认，请查原回执")).mockResolvedValueOnce({materials:[{name:"report.txt",state:"available",mediaType:"text/plain",base64:"aA=="}]});
  const model = createPageFileFeedbackController({...f.options,prepareSubmission},document,f.draft);
  await model.submit(f.scope);
  expect(model.getSnapshot()).toMatchObject({phase:"refused"});
  expect(f.save).not.toHaveBeenCalled();
  expect(f.draft.updateAnnotation).not.toHaveBeenCalled();
  expect(f.draft.setReferenceImages).not.toHaveBeenCalled();
  await model.submit(f.scope); // Host adapter is responsible for checking its original receipt.
  expect(f.save).toHaveBeenCalledWith(expect.objectContaining({materials:expect.arrayContaining([{name:"report.txt",state:"available",mediaType:"text/plain",base64:"aA=="}])}));
  model.dispose();
});

it("admits explicit image-only content with its original name, but not a blank auto-capture draft", async () => {
  const f = setup();
  const original = f.draft.getSnapshot();
  f.draft.getSnapshot = () => ({...original, canSubmit: false, annotation: "", includeScreenshot: true});
  await f.model.submit(f.scope);
  expect(f.request).not.toHaveBeenCalled(); expect(f.save).not.toHaveBeenCalled();
  f.draft.getReferenceImageDrafts = () => [{id: "ref", role: "user-reference", name: "user-reference.png", mediaType: "image/png", base64: "aGVsbG8=", width: 1, height: 1, byteLength: 5}];
  expect(canSubmitPageFileFeedback({...f.draft.getSnapshot(), canStartReview: false}, 1)).toBe(false);
  await f.model.submit(f.scope);
  expect(f.save).toHaveBeenCalledWith(expect.objectContaining({content: "", materials: expect.arrayContaining([{name: "user-reference.png", purpose: "content", state: "available", mediaType: "image/png", base64: "aGVsbG8="}])}));
  f.model.dispose();
});
it("preserves the image draft when the provider refuses all user content despite automatic evidence", async () => {
  const f = setup(vi.fn().mockResolvedValue({state: "refused", effect: "none", message: "用户附件未保存", materials: [{name: "observation", state: "saved"}], gaps: ["reference unavailable"]}));
  const original = f.draft.getSnapshot();
  f.draft.getSnapshot = () => ({...original, annotation: "", canSubmit: false});
  f.draft.getReferenceImageDrafts = () => [{id: "ref", role: "user-reference", name: "x.png", mediaType: "image/png", base64: "aA==", width: 1, height: 1, byteLength: 1}];
  await f.model.submit(f.scope);
  expect(f.model.getSnapshot().phase).toBe("refused"); expect(f.draft.setReferenceImages).not.toHaveBeenCalled();
  f.model.dispose();
});

it("fixes prepared materials once and never prepares or sends again after unknown, including remount", async () => {
  const prepared = {materials: [{name: "marker.png", purpose: "evidence", state: "available", mediaType: "image/png", base64: "aA=="}] satisfies LocalFeedbackMaterialInput[]};
  const save = vi.fn(async (_input: LocalFeedbackSaveInput) => {
    prepared.materials[0]!.base64 = "bGF0ZXI=";
    return {state: "unknown", materials: [], gaps: []};
  });
  const f = setup(save as never); f.model.dispose();
  const prepareSubmission = vi.fn(async () => prepared);
  const options = {...f.options, prepareSubmission};
  const model = createPageFileFeedbackController(options, document, f.draft);
  await model.submit(f.scope);
  expect(save.mock.calls[0]?.[0]).toMatchObject({materials: expect.arrayContaining([{name: "marker.png", purpose: "evidence", state: "available", mediaType: "image/png", base64: "aA=="}])});
  await model.submit(f.scope); model.dispose();
  const remount = createPageFileFeedbackController(options, document, f.draft);
  await remount.submit(f.scope);
  expect(prepareSubmission).toHaveBeenCalledTimes(1); expect(save).toHaveBeenCalledTimes(1);
  expect(f.draft.updateAnnotation).not.toHaveBeenCalled(); expect(f.draft.setReferenceImages).not.toHaveBeenCalled();
  remount.dispose();
});

it("aborts waiting for preparation and discards its late materials before save", async () => {
  const f = setup(); f.model.dispose();
  let resolve!: (value: PagePreparedSubmission) => void, signal!: AbortSignal;
  const prepareSubmission = vi.fn((input: {signal: AbortSignal}) => {signal = input.signal; return new Promise<PagePreparedSubmission>(done => {resolve = done;});});
  const model = createPageFileFeedbackController({...f.options, prepareSubmission}, document, f.draft);
  const work = model.submit(f.scope);
  await vi.waitFor(() => expect(prepareSubmission).toHaveBeenCalledTimes(1));
  model.cancel(); expect(signal.aborted).toBe(true);
  resolve({materials: [{name: "late", state: "unavailable", reason: "late preparation"}]}); await work;
  expect(f.save).not.toHaveBeenCalled(); expect(f.draft.setReferenceImages).not.toHaveBeenCalled();
  model.dispose();
});

it("refuses combined materials above the original API limit without trimming or dispatch", async () => {
  const f = setup(); f.model.dispose();
  const materials = Array.from({length: 12}, (_, i): LocalFeedbackMaterialInput => ({name: `material-${i}`, state: "unavailable", reason: "original gap"}));
  const model = createPageFileFeedbackController({...f.options, prepareSubmission: async () => ({materials})}, document, f.draft);
  await model.submit(f.scope); // The Runtime preview adds one original material.
  expect(model.getSnapshot()).toMatchObject({phase: "refused", message: expect.stringContaining("12")});
  expect(f.save).not.toHaveBeenCalled(); expect(f.draft.updateAnnotation).not.toHaveBeenCalled();
  model.dispose();
});

it("rejects obsolete file context options instead of silently dropping the fixed basis", () => {
  const f = setup(); f.model.dispose();
  for (const key of ["context", "prepareContext"]) {
    expect(() => createPageFileFeedbackController({...f.options, [key]: () => undefined}, document, f.draft)).toThrow("prepareSubmission");
  }
});

it("refuses a retired prepared context before dispatch without discarding the draft", async () => {
  const f = setup(); f.model.dispose();
  const prepareSubmission = async () => ({materials: [], context: {path: "retired.json"}});
  const model = createPageFileFeedbackController({...f.options, prepareSubmission}, document, f.draft);
  await model.submit(f.scope);
  expect(model.getSnapshot()).toMatchObject({phase: "refused", message: expect.stringContaining("prepareSubmission.context was removed")});
  expect(f.save).not.toHaveBeenCalled(); expect(f.draft.updateAnnotation).not.toHaveBeenCalled();
  model.dispose();
});

it('submits frozen composition without target or Runtime and keeps original refs material', async () => {
  const f = setup();
  vi.spyOn(f.draft, 'getSnapshot').mockReturnValue({task: 'idle', selection: null} as never);
  const content = {body: 'Independent prose', nextId: 2, references: [{id: 1, context: {kind: 'component' as const, basis: 'runtime' as const, capturedAt: new Date().toISOString(), page: {url: 'https://example.test/old', title: 'Old'}, component: {id: 'a', displayName: 'A'}, scope: {sessionId: 'old'}, gaps: []}}]};
  await f.model.submitComposition(content);
  expect(f.request).not.toHaveBeenCalled();
  expect(f.native).toHaveBeenCalledTimes(1);
  const input = f.native.mock.calls[0]![0].conversations[0]!.annotations[0]!;
  expect(input.draft.content).toContain('Independent prose');
  expect(input.draft.content).toContain('[#1]'); expect(input.attachments).toEqual(expect.arrayContaining([expect.objectContaining({name: 'context-1.json'})]));
  expect(JSON.parse(atob(input.attachments!.find(item => item.name === 'context-1.json')!.base64))).toMatchObject({markerId: 1, snapshot: {scope: {sessionId: 'old'}}});
  expect(JSON.parse(atob(input.attachments!.find(item => item.name === 'context-references.json')!.base64))).toMatchObject({body: 'Independent prose', references: [{context: {scope: {sessionId: 'old'}}}]});
  expect(f.model.getSnapshot().phase).toBe('unknown'); f.model.dispose();
});
it('keeps composition unknown across remount without replay or current selection', async () => {
  const f = setup(); const content = {body: 'No target', references: [], nextId: 1};
  await f.model.submitComposition(content); expect(f.model.getSnapshot().phase).toBe('unknown');
  f.model.dispose(); const remount = createPageFileFeedbackController(f.options, document, f.draft);
  expect(remount.getSnapshot().originalContent).toBe('No target');
  await remount.submitComposition(content); expect(f.native).toHaveBeenCalledTimes(1); expect(f.save).not.toHaveBeenCalled(); remount.dispose();
});
