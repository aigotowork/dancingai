/** @aiPurpose Copy an unsaved draft and explicit original preview; never save or replay effects. */
import {useEffect, useRef, useState} from "react";
import {Button, Textarea} from "@dancingai/ui";
import {isCaptureReviewPreviewResult, type ReferenceImageDraft} from "@dancingai/inspection-contracts/protocol";
import type {PageInspectionController, PageInspectionSnapshot} from "../inspection-ui/control/index.js";
import type {PageV2Scope} from "../v2/contracts.js";
import {formatPageAgentContext, type PageAgentContext} from "./index.js";

type Image = {name: string; mediaType: string; base64: string};
/** @aiPurpose Offer direct Agent handoff beside the draft. @aiUsage Capture runs only on explicit click under current scope; edits, selection changes, cancellation and unmount fence late replies. Text copy needs no connection. */
export function PageContextCopy({controller, snapshot, scope, document, disabled}: {
  controller: PageInspectionController; snapshot: PageInspectionSnapshot; scope: PageV2Scope | null; document: Document; disabled: boolean;
}) {
  const [text, setText] = useState(""), [message, setMessage] = useState(""), [busy, setBusy] = useState(false);
  const [images, setImages] = useState<readonly Image[]>([]);
  const generation = useRef(0), pending = useRef(false);
  const output = useRef<HTMLTextAreaElement>(null);
  const fingerprint = draftKey(snapshot, controller.getReferenceImageDrafts());
  useEffect(() => {
    generation.current++; pending.current = false; setBusy(false); setText(""); setImages([]); setMessage("");
    return () => {generation.current++; pending.current = false;};
  }, [fingerprint, scope?.key]);
  async function copy(capture: boolean) {
    if (pending.current || disabled) return;
    const draft = controller.getSnapshot(), references = structuredClone(controller.getReferenceImageDrafts());
    const originalKey = draftKey(draft, references), url = document.location.href;
    const ticket = ++generation.current;
    const current = () => ticket === generation.current && document.location.href === url && draftKey(controller.getSnapshot(), controller.getReferenceImageDrafts()) === originalKey && (!capture || scope?.isCurrent() === true);
    const input: PageAgentContext = {page: {url, title: document.title}, annotation: draft.annotation, severity: draft.severity, preparedAt: Date.now(), selection: draft.selection ?? null, component: draft.component ?? null, references: references.map(({name, mediaType, width, height}) => ({name, mediaType, width, height}))};
    let context = input;
    const attachments: Image[] = references.map(({name, mediaType, base64}) => ({name, mediaType, base64}));
    if (capture) {
      if (!scope?.isCurrent() || !draft.selection) return;
      pending.current = true; setBusy(true); setText(""); setImages([]); setMessage("正在采集当前对象；尚未保存反馈…");
      const params = {selection: structuredClone(draft.selection), includeScreenshot: draft.includeScreenshot === true};
      try {
        const result = await scope.transport.request({method: "capture_review_preview", sessionId: scope.session.id, params});
        if (!current()) return;
        if (!isCaptureReviewPreviewResult(result, params, {projectId: scope.session.projectId, sessionId: scope.session.id})) throw new Error("The evidence did not match the original object or page scope");
        if (result.status === "captured") {
          context = {...input, preview: result.preview};
          for (const image of result.preview.screenshots) if (image.status === "captured") attachments.push({name: `screenshot-${image.role}.${image.mimeType === "image/png" ? "png" : "webp"}`, mediaType: image.mimeType, base64: image.base64});
        } else context = {...input, unavailableReason: `Evidence unavailable: ${result.reason}`};
      } catch (error) {
        context = {...input, unavailableReason: `Evidence capture failed: ${error instanceof Error ? error.message : "unknown error"}. No retry was attempted.`};
      } finally {
        if (ticket === generation.current) {pending.current = false; setBusy(false);}
      }
    }
    if (!current()) {if (ticket === generation.current) setMessage("原页面或草稿已变化，采集结果已丢弃。可重新选择后明确采集，或仅复制文字。"); return;}
    const value = formatPageAgentContext(context);
    setText(value); setImages(attachments);
    try {
      const clipboard = document.defaultView?.navigator.clipboard;
      if (!clipboard) throw new Error("clipboard unavailable");
      await clipboard.writeText(value);
      if (current()) setMessage(`已复制，可直接粘贴给 Agent。${attachments.length ? "图片请单独附加。" : ""}`);
    } catch {
      if (current()) setMessage("浏览器未允许剪贴板写入。请在下方选择并手动复制全文。");
    }
  }
  function cancel() {generation.current++; pending.current = false; setBusy(false); setMessage("已停止等待，未保存反馈，也不会自动重试采集。");}
  return <section className="dv-section" aria-label="复制页面上下文">
    <div className="dv-actions">
      <Button variant="primary" disabled={disabled || busy || !snapshot.selection || !scope?.isCurrent()} onClick={() => void copy(true)}>采集现场并复制给 Agent</Button>
      <Button disabled={disabled || busy} onClick={() => void copy(false)}>仅复制文字与对象</Button>
      {busy && <Button onClick={cancel}>停止等待采集</Button>}
    </div>
    {!scope && <p className="dv-note">当前未连接，仍可复制文字。</p>}
    {message && <p role="status">{message}</p>}
    {text && <>
      <label className="dv-field"><span>可直接粘贴的上下文</span><Textarea ref={output} aria-label="Agent 上下文" readOnly value={text} rows={7}/></label>
      <Button onClick={() => {output.current?.focus(); output.current?.select();}}>选择全文</Button>
      {images.length > 0 && <div className="dv-actions" aria-label="单独附加图片">{images.map((image, index) => <a key={index} download={image.name || `image-${index}`} href={`data:${image.mediaType};base64,${image.base64}`}>下载 {image.name || `图片 ${index + 1}`}</a>)}</div>}
    </>}
  </section>;
}
function draftKey(snapshot: PageInspectionSnapshot, references: readonly ReferenceImageDraft[]): string {
  return JSON.stringify([snapshot.selection, snapshot.annotation, snapshot.severity, snapshot.includeScreenshot, references]);
}
