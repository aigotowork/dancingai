/** @aiPurpose Composes native selection controls, frozen evidence and an explicitly unsaved review buffer. */
import { createBrowserSource, createBrowserHistory, type BrowserAssociation, type BrowserHistory, type BrowserSelection, type ScreenshotHost, type ScreenshotFacts, type ViewportRect } from '@icomment/sources/browser';
import { selectViewportRegion } from '@icomment/sources/browser';
import type { CaptureFacts, SourceResolution } from '@icomment/sources';
import { canonicalJson, type JsonValue, type Target, type Revision } from '@dancingai/feedback/history-model';

/** @aiPurpose Accepts already-authorized historical target and association for temporary navigation controls. @aiUsage Application composition supplies these values; the extension never allocates canonical identities or acquires a project. */
export type BrowserReviewContext = { readonly association: BrowserAssociation; readonly target: Target; readonly originalRevision: Revision; readonly history?: BrowserHistory };

let active: { document: Document; contextKey: string; history?: BrowserHistory | undefined; captureText: () => void; dispose: () => void } | undefined;
const policy = { context: 'selection', maxInlineBytes: 16_384, maxCaptureBytes: 65_536 } as const;

function element<K extends keyof HTMLElementTagNameMap>(doc: Document, tag: K, text?: string): HTMLElementTagNameMap[K] {
  const node = doc.createElement(tag);
  if (text) node.textContent = text;
  return node;
}

function showFacts(facts: CaptureFacts, quote: HTMLElement, identity: HTMLElement, detail: HTMLElement): void {
  const selected = facts.evidenceFacts.find((item) => item.state === 'inline' && item.content.kind === 'inline-text');
  quote.textContent = selected?.state === 'inline' && selected.content.kind === 'inline-text' && selected.content.text
    ? selected.content.text : '此元素没有可采集的普通 DOM 文字；未读取 shadow root 或 frame 内部。';
  identity.textContent = `${facts.resourceHint.label}\n${facts.resourceHint.addresses[0]?.value}\n${facts.capturedAt}`;
  detail.textContent = JSON.stringify({ selectors: facts.targetFact.selectors, gaps: facts.gaps }, null, 2);
}

/** @aiPurpose Opens a single page-local temporary review panel. @aiUsage Call after native action injection; repeated actions preserve the draft and capture the new selection. */
export function startReview(doc: Document, artifact: { readonly version: string }, inputContext?: BrowserReviewContext): void {
  const contextKey = inputContext ? canonicalJson({ association: inputContext.association, target: inputContext.target, originalRevision: inputContext.originalRevision } as unknown as JsonValue) : '';
  if (active?.document === doc && (!inputContext || active.contextKey === contextKey && active.history === inputContext.history)) { active.captureText(); return; }
  active?.dispose();
  const context = inputContext ? { ...structuredClone({ association: inputContext.association, target: inputContext.target, originalRevision: inputContext.originalRevision }), history: inputContext.history } : undefined;
  const runtime = (globalThis as unknown as { chrome?: { runtime?: { id?: string; sendMessage(message: unknown): ReturnType<ScreenshotHost['capture']> } } }).chrome?.runtime;
  const source = createBrowserSource({ document: doc, artifact, ...(context?.association ? { association: context.association } : {}), ...(context?.history ? { history: context.history } : {}), ...(runtime ? { screenshotHost: { capture: () => runtime.sendMessage({ type: 'icomment:capture-visible' }) } } : {}), isPagePermitted: () => !!runtime?.id && !!doc.defaultView && doc.defaultView.document === doc });
  const previousFocus = doc.activeElement;
  const host = element(doc, 'aside');
  host.id = 'icomment-temporary-review';
  host.dataset.version = artifact.version;
  const root = host.attachShadow({ mode: 'closed' });
  const panel = element(doc, 'section');
  panel.setAttribute('aria-label', '临时审阅');
  const title = element(doc, 'h2', '临时预览，尚未保存');
  const notice = element(doc, 'p', '可明确捕获文字、元素或可见截图。先添加遮挡区域再截图；截图会隐藏本面板。关闭或刷新会丢失；尚未保存。');
  notice.className = 'muted';
  const controls = element(doc, 'div'); controls.className = 'controls';
  const textButton = element(doc, 'button', '捕获所选文字');
  const pickButton = element(doc, 'button', '选择页面元素');
  const viewportButton = element(doc, 'button', '截取可见视口'); viewportButton.dataset.role = 'viewport';
  const regionButton = element(doc, 'button', '框选截图区域'); regionButton.dataset.role = 'region';
  const maskButton = element(doc, 'button', '添加隐私遮挡'); maskButton.dataset.role = 'mask';
  const clearMaskButton = element(doc, 'button', '清除遮挡');
  const downgradeButton = element(doc, 'button', '确认仅保留已有文字'); downgradeButton.hidden = true; downgradeButton.dataset.role = 'downgrade';
  const cancelButton = element(doc, 'button', '取消采集');
  const closeButton = element(doc, 'button', '关闭');
  const historyButton = element(doc, 'button', '查看冻结历史片段'); historyButton.dataset.role = 'history';
  const resolveButton = element(doc, 'button', '查找当前候选'); resolveButton.dataset.role = 'resolve'; resolveButton.disabled = !context;
  resolveButton.title = context ? '只读查找，不修改原目标或业务状态' : '需要应用显式提供原目标和来源/资源/会话关联';
  const reverseButton = element(doc, 'button', '反转候选显示顺序'); reverseButton.dataset.role = 'reverse'; reverseButton.hidden = true;
  for (const button of [textButton, pickButton, viewportButton, regionButton, maskButton, clearMaskButton, downgradeButton, historyButton, resolveButton, reverseButton, cancelButton, closeButton]) button.type = 'button';
  controls.append(textButton, pickButton, viewportButton, regionButton, maskButton, clearMaskButton, downgradeButton, historyButton, resolveButton, reverseButton, cancelButton, closeButton);
  const status = element(doc, 'p', '请选择页面文字，或点击“选择页面元素”。');
  status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite'); status.dataset.role = 'status';
  const identity = element(doc, 'pre'); identity.className = 'muted'; identity.dataset.role = 'identity';
  const quote = element(doc, 'blockquote'); quote.dataset.role = 'quote';
  const label = element(doc, 'label', '审阅正文（仅本次页面内存）');
  const draft = element(doc, 'textarea'); draft.rows = 4; draft.setAttribute('aria-label', '审阅正文'); label.append(draft);
  const details = element(doc, 'details');
  const detail = element(doc, 'pre'); detail.dataset.role = 'facts';
  details.append(element(doc, 'summary', '选择器与缺口'), detail);
  const visual = element(doc, 'figure'); visual.dataset.role = 'visual';
  const visualInfo = element(doc, 'pre'); visualInfo.dataset.role = 'visual-facts';
  const historical = element(doc, 'pre'); historical.dataset.role = 'history-content'; historical.hidden = true;
  const candidates = element(doc, 'ol'); candidates.dataset.role = 'candidates';
  panel.append(title, notice, controls, status, identity, quote, historical, candidates, visual, visualInfo, label, details);
  const style = element(doc, 'style');
  style.textContent = `
    :host{all:initial;--surface:#fff;--text:#17202a;--muted:#46576b;--border:#9caabc;--focus:#0759c7;
      position:fixed;right:16px;top:16px;z-index:2147483647;font:14px/1.5 system-ui;color:var(--text);color-scheme:light}
    *{box-sizing:border-box}section{background:var(--surface);border:1px solid var(--border);border-radius:8px;padding:16px;
      width:min(400px,calc(100vw - 32px));max-height:calc(100vh - 32px);overflow:auto;box-shadow:0 4px 24px #17202a30}
    h2{font-size:18px;margin:0 0 8px}p{margin:8px 0}.muted{color:var(--muted);font-size:12px}
    .controls{display:flex;gap:6px;flex-wrap:wrap}button{font:inherit;padding:6px 9px;cursor:pointer;background:#f2f5f9;
      color:var(--text);border:1px solid var(--border);border-radius:4px}button:hover{background:#e2e9f2}
    button:focus-visible,textarea:focus-visible,summary:focus-visible{outline:3px solid var(--focus);outline-offset:2px}
    pre,blockquote{white-space:pre-wrap;overflow-wrap:anywhere}blockquote{margin:12px 0;padding:10px;border-left:3px solid var(--focus);background:#f2f5f9}
    textarea{display:block;width:100%;resize:vertical;min-height:80px;margin:6px 0 12px;padding:8px;font:inherit;color:var(--text);background:var(--surface);border:1px solid var(--border)}
    summary{cursor:pointer}details pre{font:12px/1.5 ui-monospace,monospace}[role=status][data-error=true]{color:#a02323}`;
  root.append(style, panel);
  let disposed = false, picking = false, generation = 0;
  let controller: AbortController | undefined;
  let localHistory: BrowserHistory | undefined, observation: SourceResolution | undefined, reversed = false;
  let regionCleanup: (() => void) | undefined, previewUrl: string | undefined, approvedVisual: ScreenshotFacts | undefined;
  let masks: ViewportRect[] = [];
  const releaseVisual = () => { if (previewUrl) URL.revokeObjectURL(previewUrl); previewUrl = undefined; approvedVisual?.attachments.forEach((item) => item.bytes.fill(0)); approvedVisual = undefined; visual.replaceChildren(); };
  const stopRegion = () => { regionCleanup?.(); regionCleanup = undefined; host.style.visibility = ''; };
  const setStatus = (text: string, error = false) => { status.textContent = text; status.dataset.error = String(error); };
  const stopPicking = () => { picking = false; doc.removeEventListener('click', pick, true); };
  function cancel() {
    generation++; controller?.abort(); source.session.cancel(); stopPicking(); stopRegion();
    setStatus('cancelled：采集已取消；正文和已有预览仍保留。', true);
  }
  async function capture(selection: BrowserSelection) {
    stopPicking();
    controller?.abort();
    controller = new AbortController();
    const attempt = ++generation;
    const attemptController = controller;
    setStatus('正在冻结选择…');
    const isVisual = selection.kind === 'viewport' || selection.kind === 'region';
    if (isVisual) { host.style.visibility = 'hidden'; await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))); }
    let result;
    try { result = await source.capture({ selection, policy: isVisual ? { ...policy, maxCaptureBytes: 8_388_608 } : policy, signal: attemptController.signal }); }
    finally { host.style.visibility = ''; }
    if (disposed || attempt !== generation) return;
    if (!result.ok) {
      setStatus(`${result.error.code}：${result.error.message} 正文与已有预览保留。`, true);
      if (isVisual) {
        downgradeButton.hidden = false;
        visualInfo.textContent = JSON.stringify({ state: 'missing', capturedAt: new Date().toISOString(), gap: { code: 'screenshot-failed', description: result.error.message }, previousPreview: !!approvedVisual, downgrade: 'requires-explicit-choice' }, null, 2);
      }
      return;
    }
    if (isVisual) {
      releaseVisual(); approvedVisual = result.value as ScreenshotFacts;
      const attachment = approvedVisual.attachments[0]!;
      previewUrl = URL.createObjectURL(new Blob([attachment.bytes as Uint8Array<ArrayBuffer>], { type: 'image/png' }));
      const image = element(doc, 'img'); image.src = previewUrl; image.alt = '已脱敏的有界截图，尚未保存'; image.style.cssText = 'display:block;width:100%;height:auto';
      const frame = element(doc, 'div'); frame.style.cssText = 'position:relative';
      const overlay = element(doc, 'div'); overlay.dataset.role = 'image-overlay'; overlay.style.cssText = 'position:absolute;inset:0;border:2px solid #0759c7;pointer-events:none';
      frame.append(image, overlay); visual.append(frame, element(doc, 'figcaption', '原图与蓝色标注框分离；可见视口截图不代表完整历史或 DOM/像素原子快照。'));
      visualInfo.textContent = JSON.stringify({ manifest: attachment.manifest, visual: approvedVisual.visual, capturedAt: approvedVisual.capturedAt }, null, 2);
      downgradeButton.hidden = true;
      setStatus('已冻结截图；请检查隐私遮挡。尚未保存，关闭会释放。'); return;
    }
    showFacts(result.value, quote, identity, detail);
    localHistory ??= createBrowserHistory({ kind: 'local', facts: result.value });
    setStatus('已冻结所选内容；仅局部历史证据，尚未保存。');
  }
  function captureText() {
    const selection = doc.getSelection();
    if (!selection || selection.rangeCount !== 1 || selection.isCollapsed) {
      generation++; controller?.abort(); source.session.cancel(); stopPicking(); stopRegion();
      setStatus('invalid-input：请先选择页面中的非空文字。正文保持不变。', true); return;
    }
    void capture({ kind: 'text', range: selection.getRangeAt(0).cloneRange() });
  }
  function pick(event: MouseEvent) {
    if (!picking || event.composedPath().includes(host)) return;
    const target = event.composedPath()[0];
    if (!(target instanceof Element)) return;
    event.preventDefault(); event.stopImmediatePropagation();
    void capture({ kind: 'element', element: target });
  }
  function dispose() {
    if (disposed) return;
    disposed = true; generation++; controller?.abort(); stopPicking(); stopRegion(); releaseVisual(); source.dispose(); localHistory?.dispose();
    doc.removeEventListener('keydown', keydown, true);
    doc.defaultView?.removeEventListener('pagehide', dispose);
    host.remove(); active = undefined;
    if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus({ preventScroll: true });
  }
  function keydown(event: KeyboardEvent) {
    if (event.key !== 'Escape') return;
    event.preventDefault(); event.stopPropagation(); cancel();
  }
  textButton.onmousedown = (event) => event.preventDefault();
  textButton.onclick = captureText;
  pickButton.onclick = () => {
    controller?.abort(); source.session.cancel(); generation++; picking = true;
    doc.addEventListener('click', pick, true);
    setStatus('点击一个页面元素；Esc 取消。不会触发该元素的页面动作。');
  };
  function chooseRegion(forMask: boolean) {
    cancel(); host.style.visibility = 'hidden';
    regionCleanup = selectViewportRegion(doc, (rect) => {
      regionCleanup = undefined; host.style.visibility = '';
      if (forMask) { masks.push(rect); setStatus(`已添加 ${masks.length} 个隐私遮挡区域；截图前可继续添加或清除。`); }
      else void capture({ kind: 'region', rect, redactions: masks });
    }, () => { regionCleanup = undefined; host.style.visibility = ''; setStatus('cancelled：框选已取消，正文保持。', true); });
  }
  viewportButton.onclick = () => { void capture({ kind: 'viewport', redactions: masks }); };
  regionButton.onclick = () => chooseRegion(false);
  maskButton.onclick = () => chooseRegion(true);
  clearMaskButton.onclick = () => { masks = []; setStatus('已清除隐私遮挡；下一次截图将按新选择采集。'); };
  downgradeButton.onclick = () => { downgradeButton.hidden = true; setStatus('已明确选择仅保留已有文字；本次视觉证据缺失。尚未保存。'); };
  historyButton.onclick = () => {
    const history = context?.history ?? localHistory;
    if (!history) { setStatus('unavailable：尚无冻结历史；不会用当前页面补造历史。', true); return; }
    const view = history.read(); historical.hidden = false;
    historical.textContent = `${view.provenance === 'local' ? '冻结本机片段（未持久化）' : '应用提供的授权历史'} · ${view.scope}\n${view.text}\n${view.gaps.join('\n')}`;
    setStatus(`${view.outcome.status}：历史与当前候选独立；不代表已保存或目标已定位。`);
  };
  function showCandidates() {
    candidates.replaceChildren();
    if (!observation || !context) return;
    const retained = observation;
    const display = [...retained.candidateFacts]; if (reversed) display.reverse();
    for (const candidate of display) {
      const item = element(doc, 'li'), button = element(doc, 'button', candidate.label); button.type = 'button'; button.dataset.candidate = candidate.candidateKey;
      button.onclick = async () => {
        const result = await source.open({ intent: 'observed-candidate', target: context.target, originalRevision: context.originalRevision, observation: retained, selection: { observationId: retained.observationId, candidateKey: candidate.candidateKey } });
        if (!disposed) setStatus(result.ok ? `${result.value.status}：${result.value.description}` : `${result.error.code}：${result.error.message}`, !result.ok || result.value.status === 'selection-expired');
      };
      item.append(button, element(doc, 'small', ` ${candidate.locators.length} 项定位依据`)); candidates.append(item);
    }
    reverseButton.hidden = display.length < 2;
  }
  resolveButton.onclick = async () => {
    if (!context) return;
    controller?.abort(); controller = new AbortController(); const attempt = ++generation;
    const result = await source.resolve({ target: context.target, originalRevision: context.originalRevision, representation: { kind: 'current', context: {} }, signal: controller.signal });
    if (disposed || attempt !== generation) return;
    if (!result.ok) { setStatus(`${result.error.code}：${result.error.message}`, true); return; }
    if (observation) source.navigation.releaseObservation(observation.observationId);
    observation = result.value; reversed = false; showCandidates();
    setStatus(`${observation.status}：${observation.candidateFacts.length} 个完整候选，请明确选择；原目标和历史保持不变。`);
  };
  reverseButton.onclick = () => { reversed = !reversed; showCandidates(); };
  cancelButton.onclick = cancel;
  closeButton.onclick = dispose;
  doc.addEventListener('keydown', keydown, true);
  doc.defaultView?.addEventListener('pagehide', dispose);
  active = { document: doc, contextKey, history: context?.history, captureText, dispose };
  // Freeze the existing page selection before adding the overlay to the document.
  captureText();
  doc.documentElement.append(host);
}
