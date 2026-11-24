/** @aiPurpose Save one page draft through canonical preview and file APIs, preserving unknown outcomes without replay. */
import {createBrowserId} from '@dancingai/ui/dom';
import {formatPromptConversation, validatePromptContent, type PromptContent, type CompositionSubmitResult} from "../feedback-ui/context-composer/index.js";
import {isCaptureReviewPreviewResult, type ReferenceImageDraft} from "@dancingai/inspection-contracts/protocol";
import type {PageInspectionController, PageInspectionSnapshot} from "../inspection-ui/control/index.js";
import {localFeedbackConversationIntent, localFeedbackSaveIntent} from "@dancingai/api/local-feedback";
import type {LocalFeedbackMaterialInput, LocalFeedbackObservation, LocalFeedbackSaveResult, LocalFeedbackConversationIntent, LocalFeedbackConversationResult} from "@dancingai/api/local-feedback";
import type {PageV2Scope} from "../v2/contracts.js";
import type {PageFileFeedbackOptions, PagePreparedSubmission} from "./contracts.js";
import {downloadRecoveryFile} from "../feedback-ui/recovery-download.js";
import {createFileAttemptJournal} from "./attempt.js";
import {LocalFileConversationAdapter} from "./conversations.js";

/** @aiPurpose Admit explicit user content only after the public controller confirms a current prepared review. */
export function canSubmitPageFileFeedback(snapshot: PageInspectionSnapshot, referenceCount: number): boolean {
	return snapshot.task === "review-draft" && snapshot.selection != null && !snapshot.busy &&
		(snapshot.canSubmit || (snapshot.canStartReview && referenceCount > 0));
}

export type PageFileFeedbackState = {
	phase: "idle" | "preparing" | "saving" | "saved" | "partial" | "unknown" | "refused";
	message: string;
  originalContent?: string;
  originalRequestId?: string;
  originalOnly?: boolean;
  hasOriginalFile?: boolean;
  canLookupOriginal?: boolean;
	address?: string;
	result?: LocalFeedbackSaveResult;
  submission?: CompositionSubmitResult;
  conversationReceipt?: LocalFeedbackConversationResult;
  conversationIds?: string[];
	storageAvailable: boolean;
	current: boolean;
};

/** @aiPurpose Own one file submission and its cancellation boundary. @aiUsage The page owns/disposes this controller; host options and Runtime scope remain borrowed. */
export function createPageFileFeedbackController(options: PageFileFeedbackOptions, document: Document, draft: PageInspectionController) {
	if ("context" in options || "prepareContext" in options) throw new TypeError("File feedback context/prepareContext were removed; prepareSubmission only supplies materials");
	const journal = createFileAttemptJournal(document, options.root.workspace, options.client.binding);
  const adapter = new LocalFileConversationAdapter(options);
  function retainedState(): PageFileFeedbackState {
    const original = journal.read(), current = options.isCurrent();
    if (original.kind === 'empty') return {phase: 'idle', message: '', current, storageAvailable: true};
    if (original.kind === 'unavailable') return {phase: 'unknown', message: '本标签页的原请求记录暂不可读，已停止提交。', current, storageAvailable: false, originalOnly: true, hasOriginalFile: !!journal.readFile()};
    const {attempt} = original;
    const base = {current, storageAvailable: true, hasOriginalFile: true, originalRequestId: attempt.requestId, address: attempt.address, originalContent: attempt.originalContent};
    if (attempt.kind === 'original') return {...base, phase: 'unknown', originalOnly: true, message: attempt.reason === 'scope'
      ? '原请求不属于当前目录或页面。可下载此标签页的原记录。'
      : '无法验证原请求。可下载此标签页的只读原记录。'};
    if (attempt.kind === 'single') return {...base, phase: attempt.state === 'saved' ? 'saved' : 'unknown',
      originalContent: attempt.originalContent ?? attempt.intent.content, message: '可在原目录查看文件；不会重复发送。'};
    const projected = attempt.receipt && adapter.project(attempt.receipt, attempt.intent);
    const saved = attempt.state === 'saved' && projected?.state === 'saved' && 'conversationIds' in projected;
    const phase = saved ? 'saved' : attempt.state === 'partial' ? 'partial' : 'unknown';
    return {...base, address: undefined, phase, canLookupOriginal: !saved, conversationReceipt: attempt.receipt,
      ...(saved ? {conversationIds: projected.conversationIds} : {}),
      message: saved ? '原反馈会话已保存。' : '可核对原请求；不会重复发送。'};
  }
  let state = retainedState();
	let disposed = false, generation = 0;
	let preparation: AbortController | undefined;
	const listeners = new Set<() => void>();
	const valid = () => !disposed && options.isCurrent();
	function publish(next: PageFileFeedbackState) {state = {...next, storageAvailable: journal.available(), current: valid()}; listeners.forEach(listener => listener());}
	function cancel() {
		generation++;
		preparation?.abort();
		if (state.phase === "saving") {journal.unknown(); const retained = retainedState(); publish({...state, ...retained, phase: "unknown", message: "已停止等待，保存结果未知。请到原目录核对，不会重新提交。"});}
		else if (state.phase === "preparing") publish({...state, phase: "idle", message: "已取消采集，正文保留，尚未提交。"});
	}
	const unsubscribe = options.subscribe?.(() => {if (!options.isCurrent()) {cancel(); publish({...state, current: false});}});
  async function dispatch(input: Parameters<typeof options.client.save>[0] | Parameters<typeof options.client.submitFeedback>[0], current: () => boolean, ticket: number) {
    const intent = await localFeedbackSaveIntent(input);
    if (!current()) return;
		if (!journal.begin(intent)) {reportBlockedDispatch(); return;}
		publish({...state, phase: "saving", originalContent: input.content, originalRequestId: intent.requestId, hasOriginalFile: true, message: "正在保存文件意见…"});
		let result: LocalFeedbackSaveResult;
		try {result = await ('observation' in input ? options.client.save(input) : options.client.submitFeedback(input));}
		catch {result = {state: "unknown", originalRequest: intent, materials: [], gaps: ["保存响应不可用"]};}
		if (!current()) {if (ticket === generation) {journal.unknown(); publish({...state, phase: "unknown", message: "原页面或目录已失效，请核对原目录。"});} return;}
		if (result.state === "saved") {
			if (!journal.saved(result.address)) {
				publish({...state, phase: "unknown", message: "原请求记录未能更新；请核对原目录。"});
				return;
			}
			if ("observation" in input) {draft.updateAnnotation(""); draft.setReferenceImages([]);}
			publish({...state, phase: "saved", result, address: result.address, message: "反馈已保存"});
		} else if (result.state === "refused") {
			journal.clearRefused();
			publish({...state, phase: "refused", hasOriginalFile: false, result, message: result.message});
		} else {journal.unknown(undefined, result.address); publish({...state, phase: "unknown", result, ...(result.address ? {address: result.address} : {}), message: "保存结果未知。请核对原目录，不会重新发送。"});}
  }

  function admitNewAttempt() {
    const retained = retainedState();
    if (retained.phase === 'idle') return true;
    publish(retained);
    return false;
  }
  function reportBlockedDispatch() {
    const retained = retainedState();
    publish(retained.phase === 'idle'
      ? {...retained, phase: 'refused', message: '无法在本标签页保留原请求，尚未发送；请先复制或导出原稿。'}
      : retained);
  }
  function adoptConversation(result: CompositionSubmitResult, receipt: LocalFeedbackConversationResult, expected?: string): boolean {
    if (result.state === 'saved' && 'conversationIds' in result) {
      if (!journal.saved(result.conversationIds[0]!, receipt, expected)) return false;
      publish({...state, phase: 'saved', canLookupOriginal: false, submission: result, conversationReceipt: receipt, conversationIds: result.conversationIds, message: '反馈会话已保存'});
    } else if (result.state === 'partial') {
      if (!journal.partial(receipt, expected)) return false;
      publish({...state, phase: 'partial', canLookupOriginal: true, submission: result, conversationReceipt: receipt, message: result.message});
    } else if (result.state === 'failed') {
      journal.clearRefused();
      publish({...state, phase: 'refused', hasOriginalFile: false, canLookupOriginal: false, submission: result, conversationReceipt: receipt, message: result.message});
    } else {
      // A foreign or invalid response is evidence of uncertainty, not part of the original journal.
      journal.unknown('receipt' in result && result.receipt ? receipt : undefined);
      publish({...state, phase: 'unknown', canLookupOriginal: true, submission: result,
        ...('receipt' in result && result.receipt ? {conversationReceipt: receipt} : {}), message: '原提交结果尚未确认，不会重新发送。'});
    }
    return true;
  }
  async function submitCompositions(contents: readonly PromptContent[], attachments: readonly ReferenceImageDraft[] = draft.getReferenceImageDrafts()): Promise<CompositionSubmitResult> {
    if (!valid() || !options.root.writable || !options.client.binding.writable || !['idle', 'refused'].includes(state.phase)) return state.submission ?? {state: state.phase === 'partial' || state.phase === 'unknown' ? 'unknown' : 'failed', message: state.message || '当前目录不可提交。'};
    if (!admitNewAttempt()) return {state: 'unknown', message: state.message};
    const frozen = structuredClone(contents), images = structuredClone(attachments);
    const ticket = ++generation;
    preparation = new AbortController();
    const signal = preparation.signal, current = () => valid() && ticket === generation;
    publish({...state, phase: 'preparing', message: '正在准备反馈材料…'});
    let intent: LocalFeedbackConversationIntent | undefined;
    try {
      frozen.forEach(validatePromptContent);
      const prepared = options.prepareSubmission ? structuredClone(await options.prepareSubmission({signal})) : {};
      if (!current()) return {state: 'failed', message: '已取消材料准备，尚未发送。'};
      const original = adapter.prepare(createBrowserId(), frozen, images, prepared);
      intent = await localFeedbackConversationIntent(original);
      if (!current()) return {state: 'failed', message: '原目录已失效，尚未发送。'};
      const originalContent = frozen.map(content => formatPromptConversation(content)).join('\n\n');
      if (!journal.begin(intent, originalContent, frozen)) {
        reportBlockedDispatch();
        return {state: state.phase === 'unknown' || state.phase === 'partial' ? 'unknown' : 'failed', message: state.message};
      }
      publish({...state, phase: 'saving', originalContent, originalRequestId: original.requestId, hasOriginalFile: true, message: '正在保存反馈会话…'});
      let receipt: LocalFeedbackConversationResult;
      try {receipt = await options.client.submitConversations(original);}
      catch {receipt = {state: 'unknown', scope: structuredClone(options.client.binding), originalRequest: intent};}
      const result = adapter.project(receipt, intent);
      if (!current()) return {state: 'unknown', message: '已停止等待，请核对原目录。', receipt};
      if (!adoptConversation(result, receipt)) {
        publish({...state, phase: 'unknown', canLookupOriginal: true, message: '原请求记录未能更新；请核对原目录。'});
        return {state: 'unknown', message: state.message};
      }
      return result;
    } catch (error) {
      const message = error instanceof Error ? error.message : '材料准备失败，尚未发送。';
      if (current() && state.phase === 'preparing') publish({...state, phase: 'refused', message});
      return {state: 'failed', message};
    }
  }

	return {
		options,
		getSnapshot: () => state,
		subscribe(listener: () => void) {listeners.add(listener); return () => {listeners.delete(listener);};},
		cancel,
		async submit(scope: PageV2Scope) {
			if (!valid() || !options.root.writable || !options.client.binding.writable || !scope.isCurrent() || !["idle", "refused"].includes(state.phase)) return;
			if (!admitNewAttempt()) return;
			const snapshot = draft.getSnapshot();
			if (!snapshot.selection || !canSubmitPageFileFeedback(snapshot, draft.getReferenceImageDrafts().length)) return;
			const params = structuredClone({selection: snapshot.selection, includeScreenshot: snapshot.includeScreenshot === true});
			const content = snapshot.annotation;
			const references = structuredClone(draft.getReferenceImageDrafts());
			const ticket = ++generation;
			preparation = new AbortController();
			const signal = preparation.signal;
			const current = () => valid() && scope.isCurrent() && ticket === generation;
			const cancelledBeforeSave = () => {
				if (current()) return false;
				if (!disposed && ticket === generation) publish({...state, phase: "idle", message: "原页面已变化，采集结果已丢弃；正文保留，尚未提交。"});
				return true;
			};
			publish({phase: "preparing", message: "正在采集当前对象的现场…", storageAvailable: journal.available(), current: true});
			const materials: LocalFeedbackMaterialInput[] = references.map(image => ({name: image.name, purpose: "content", state: "available", mediaType: image.mediaType, base64: image.base64}));
			let observation: LocalFeedbackObservation = {capturedAt: new Date().toISOString(), selection: json(params.selection), runtime: {sessionId: scope.session.id}, facts: {severity: snapshot.severity, referenceImages: json(references.map(({base64: _bytes, ...metadata}) => metadata))}};
			try {
				const value = await scope.transport.request({method: "capture_review_preview", sessionId: scope.session.id, params});
				if (cancelledBeforeSave()) return;
				if (!isCaptureReviewPreviewResult(value, params, {projectId: scope.session.projectId, sessionId: scope.session.id})) throw new Error("现场响应与当前对象不匹配");
				if (value.status === "captured") {
					const preview = value.preview;
					observation = {...observation, capturedAt: new Date(preview.capturedAt).toISOString(), facts: {...observation.facts, ...json(preview.facts), screenshots: json(preview.screenshots.map(image => image.status === "captured" ? {...image, base64: undefined} : image))}, runtime: {...json(preview.scope), previewId: preview.id}};
					for (const image of preview.screenshots) materials.push(image.status === "captured" ? {name: `screenshot-${image.role}`, state: "available", mediaType: image.mimeType, base64: image.base64} : {name: `screenshot-${image.role}`, state: "unavailable", reason: image.reason});
					for (const [name, fact] of Object.entries(preview.facts)) if (fact.status === "unavailable" && fact.reason !== "not-requested") materials.push({name: `fact-${name}`, state: "unavailable", reason: fact.reason});
				} else materials.push({name: "runtime-preview", state: "unavailable", reason: value.reason});
			} catch (error) {
				if (cancelledBeforeSave()) return;
				materials.push({name: "runtime-preview", state: "unavailable", reason: error instanceof Error ? error.message : "现场采集不可用"});
			}
			if (cancelledBeforeSave()) return;
			const requestId = createBrowserId();
			let prepared: PagePreparedSubmission = {};
			try {
				if (options.prepareSubmission) prepared = structuredClone(await options.prepareSubmission({signal}));
				if ("context" in prepared) throw new TypeError("prepareSubmission.context was removed; supply materials only.");
				// Keep the existing API's twelve-material admission limit across all suppliers.
				if (materials.length + (prepared.materials?.length ?? 0) > 12) throw new Error("现场、引用图片与准备材料合计不能超过 12 项。");
			} catch (error) {
				if (cancelledBeforeSave()) return;
				publish({...state, phase: "refused", message: `准备材料尚未确认，意见尚未发送。${error instanceof Error ? error.message : "请核对原材料准备结果。"}`});
				return;
			}
			if (cancelledBeforeSave()) return;
			materials.push(...prepared.materials ?? []);
      await dispatch({requestId, content, observation, materials, ...(options.author ? {author: options.author} : {})}, current, ticket);
		},
    submitComposition(content: PromptContent, attachments: readonly ReferenceImageDraft[] = draft.getReferenceImageDrafts()) {
      return submitCompositions([content], attachments);
    },
    submitCompositions,
    readOriginal() {
      const original = journal.read();
      if (original.kind !== 'retained' || original.attempt.kind !== 'conversation' || !original.attempt.contents?.length) return undefined;
      const {contents, receipt, intent} = original.attempt;
      const result = receipt ? adapter.project(receipt, intent) : {state: 'unknown' as const, message: state.message};
      return structuredClone({content: contents[0]!, contents, result: result.state === 'failed' ? {state: 'unknown' as const, message: state.message} : result});
    },
    exportOriginal() {
      const file = journal.readFile();
      if (!file) return false;
      try {downloadRecoveryFile(document, file); return true;} catch {return false;}
    },
    async recoverComposition(): Promise<CompositionSubmitResult> {
      const retained = journal.read();
      if (!valid() || !['unknown', 'partial'].includes(state.phase) || retained.kind !== 'retained' || retained.attempt.kind !== 'conversation') return {state: 'unknown', message: state.message || '请在原目录核对旧请求，不会重新发送。'};
      const original = retained.attempt.intent;
      try {
        const receipt = await options.client.lookupSubmission({requestId: original.requestId});
        if (!valid() || !receipt) return {state: 'unknown', message: '尚未找到原请求，继续保留原结果；不会重新发送。'};
        const result = adapter.project(receipt, original);
        // A read cannot clear uncertainty. Confirm the exact stored original is still present before recording a receipt.
        if ((result.state === 'saved' || result.state === 'partial') && !adoptConversation(result, receipt, retained.file.raw)) return {state: 'unknown', message: '原请求记录已改变或不可读，请保留原件。'};
        return result.state === 'failed' ? {state: 'unknown', message: '原请求仍待核对。'} : result;
      } catch {return {state: 'unknown', message: '原请求暂不可读，继续保留原结果；不会重新发送。'};}
    },
		newDraft() {
      if (["preparing", "saving", "partial", "unknown"].includes(state.phase) || !journal.clearSaved()) return;
      generation++; publish({phase: "idle", message: "", current: valid(), storageAvailable: journal.available()});
    },
		dispose() {cancel(); disposed = true; unsubscribe?.(); listeners.clear();},
	};
}
export type PageFileFeedbackController = ReturnType<typeof createPageFileFeedbackController>;
function json(value: unknown): LocalFeedbackObservation["selection"] {return JSON.parse(JSON.stringify(value));}

