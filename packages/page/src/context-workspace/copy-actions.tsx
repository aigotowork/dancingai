/** Local portable handoff; clipboard work never retains or submits a capture. */
import {useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref} from 'react';
import {Button, Dialog, Disclosure, IconButton, Input, Textarea} from '@dancingai/ui';
import {Camera, Copy, Download, Plus, Save} from 'lucide-react';
import {formatContextCapture, formatContextStructure, type ContextCapture, type InspectionProvider} from '@dancingai/inspection-contracts/context';
import {summarizeInspectionMaterial} from '../feedback-ui/context-composer/inspection-summary.js';
import {formatRetainedContextLocation, type ContextComposerOptions, type ContextRetainResult} from '../feedback-ui/context-composer/index.js';
import type {PageV2Scope} from '../v2/contracts.js';
import {createRuntimeInspectionProvider} from './provider.js';
import {useCopyNotice} from './interaction.js';

type ContextImage = NonNullable<ContextCapture['visual']>[number];
const imageLabels = {selected: '选中对象', parent: '父级', page: '可见页面'};
export interface InspectionActionPorts {
  onAddLocal(capture: ContextCapture): boolean | Promise<boolean>;
  onAddResource?(resource: import('../feedback-ui/context-composer/contracts.js').PromptResourceInput): Promise<boolean>;
  onStudioActions?(actions: {structure(signal: AbortSignal): Promise<ContextCapture | undefined>; screenshot(signal: AbortSignal): Promise<ContextCapture | undefined>} | undefined): void;
  retain?: ContextComposerOptions['retain'];
  onAddRetained(capture: ContextCapture, result: Extract<ContextRetainResult, {state: 'saved'}>): void | Promise<void>;
}
export interface InspectionActionHandle {readonly nodeId: string; addLocal(): Promise<void>}

/** Clipboard images always contain PNG pixels, including when the provider returns JPEG/WebP. */
export async function contextImagePng(document: Document, image: ContextImage): Promise<Blob> {
  const view = document.defaultView!;
  const bytes = Uint8Array.from(view.atob(image.base64), char => char.charCodeAt(0));
  const blob = new view.Blob([bytes], {type: image.mediaType});
  if (image.mediaType === 'image/png') return blob;
  const bitmap = await view.createImageBitmap(blob);
  try {
    const canvas = document.createElement('canvas'); canvas.width = bitmap.width; canvas.height = bitmap.height;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('当前页面无法转换 PNG。');
    context.drawImage(bitmap, 0, 0);
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error('PNG 转换失败。')), 'image/png'));
  } finally {bitmap.close();}
}

export function InspectionCopyActions({scope, document, componentId, ...ports}: {scope: PageV2Scope; document: Document; componentId: string; enabled?: boolean; ref?: Ref<InspectionActionHandle>} & InspectionActionPorts) {
  const provider = useMemo(() => createRuntimeInspectionProvider(scope, document), [scope, document]);
  return <ProviderCopyActions provider={provider} document={document} nodeId={componentId} {...ports}/>;
}

export function ProviderCopyActions({provider, document, nodeId, enabled = true, onAddLocal, retain, onAddRetained, ref, retentionOnly=false}: {provider: InspectionProvider; document: Document; nodeId: string; enabled?: boolean; ref?: Ref<InspectionActionHandle>;retentionOnly?:boolean} & InspectionActionPorts) {
  const [capture, setCapture] = useState<ContextCapture>();
  const frozen = useRef<ContextCapture | undefined>(undefined);
  const screenshotReferences = useMemo(() => new WeakMap<ContextCapture, Map<ContextImage, ContextCapture>>(), [provider, nodeId]);
  const [preview, setPreview] = useState<number>();
  const previewOpener = useRef<HTMLButtonElement | null>(null);
  const [busy, setBusy] = useState(false), [notice, setNotice] = useState(''), [manual, setManual] = useState('');
  const [retention, setRetention] = useState<ContextRetainResult>();
  const retaining = useRef(false), attempted = useRef(false);
  const actionAnchor = useRef<HTMLDivElement>(null), showCopied = useCopyNotice();
  const pending = useRef<AbortController | null>(null);
  const inFlight = useRef<Promise<ContextCapture | undefined> | undefined>(undefined);
  const current = useRef(true);
  const available = useRef(enabled); available.current = enabled;
  const generation = useRef({provider, nodeId});
  if (generation.current.provider !== provider || generation.current.nodeId !== nodeId) generation.current = {provider, nodeId};
  const originalGeneration = generation.current;
  const uncertain = retention?.state === 'failed' && retention.effect !== 'none';
  useEffect(() => {
    current.current = true; frozen.current = undefined; attempted.current = false; retaining.current = false;
    setBusy(false); setCapture(undefined); setRetention(undefined); setPreview(undefined); setManual(''); setNotice('');
    return () => {current.current = false; pending.current?.abort(); pending.current = null; inFlight.current = undefined;};
  }, [provider, nodeId]);
  useEffect(() => {
    if (enabled) return;
    pending.current?.abort(); pending.current = null; inFlight.current = undefined; setBusy(false); setPreview(undefined);
    if (retaining.current && attempted.current) {
      const message = '保存等待已取消；请核对原请求，不会重复保存。';
      setRetention({state: 'failed', effect: 'unknown', message, steps: []}); setNotice(message);
    } else if (!uncertain) setNotice('');
  }, [enabled]);
  const isCurrent = () => current.current && available.current && generation.current === originalGeneration && provider.isCurrent();
  function acquire(refresh = false): Promise<ContextCapture | undefined> {
    if (!isCurrent()) return Promise.resolve(undefined);
    if (!refresh && frozen.current) return Promise.resolve(frozen.current);
    if (inFlight.current) return inFlight.current;
    if (refresh && uncertain) return Promise.resolve(undefined);
    const work = collect(); inFlight.current = work;
    void work.finally(() => {if (inFlight.current === work) inFlight.current = undefined;});
    return work;
  }
  async function collect() {
    pending.current?.abort(); const abort = new AbortController(); pending.current = abort;
    setBusy(true); setNotice('正在采集…');
    try {
      const value = await provider.capture(nodeId, abort.signal);
      if (abort.signal.aborted || !isCurrent()) return;
      frozen.current = value; attempted.current = false;
      setCapture(value); setRetention(undefined); setPreview(undefined); setNotice(''); return value;
    } catch (error) {
      if (!abort.signal.aborted) setNotice(error instanceof Error ? error.message : '采集失败。');
    } finally {if (pending.current === abort) setBusy(false);}
  }
  async function writeText(text: string, anchor: HTMLElement, message = '已复制') {
    try {await document.defaultView!.navigator.clipboard.writeText(text); if (!isCurrent()) return; setManual(''); setNotice(''); showCopied(anchor, message);}
    catch {if (isCurrent()) {setManual(text); setNotice('请手动复制下方文字。');}}
  }
  async function copyContext(anchor: HTMLElement) {
    const value = await acquire();
    if (value && isCurrent()) {
      const summary = summarizeInspectionMaterial({kind: 'inspection-panel', version: 1, capture: value});
      await writeText(summary ? `${summary.label}\n页面：${value.snapshot.page.url}\n${summary.content}` : formatContextCapture(value), anchor);
    }
  }
  async function copyStructure(anchor: HTMLElement) {
    const value = await acquire();
    if (!value || !isCurrent()) return;
    if (!value.structure) {setNotice('当前现场未提供结构。'); return;}
    await writeText(formatContextStructure(value.structure), anchor);
  }
  async function copyImage(image: ContextImage, anchor: HTMLElement) {
    try {
      const view = document.defaultView!;
      if (!view.ClipboardItem || !view.navigator.clipboard?.write) throw new Error('当前浏览器不支持图片剪贴板。');
      await view.navigator.clipboard.write([new view.ClipboardItem({'image/png': contextImagePng(document, image)})]);
      if (isCurrent()) {setNotice(''); showCopied(anchor, `${image.role ? imageLabels[image.role] : '截图'}图片已复制`);}
    } catch (error) {if (isCurrent()) setNotice(`${error instanceof Error ? error.message : '图片复制失败。'} 可下载原图。`);}
  }
  async function addLocal() {
    const value = await acquire();
    if (!value || !isCurrent()) return;
    try {if (!await onAddLocal(value) && isCurrent()) setNotice('未确认添加到反馈，请核对当前草稿与原添加结果。');}
    catch (error) {if (isCurrent()) setNotice(error instanceof Error ? error.message : '添加未确认，请核对当前草稿。');}
  }
  async function addScreenshot(image?: ContextImage) {
    // An explicit retry must not reuse a previous capture that had no image.
    const retry = !image && !!frozen.current && !frozen.current.visual?.some(image => image.role === 'selected');
    const value = await acquire(retry);
    if (!value || !isCurrent()) return;
    const selected = image ?? value.visual?.find(image => image.role === 'selected');
    if (!selected) {setNotice('未取得选中对象截图，未添加图片。请展开采集缺口查看原因，或再次点击重试。'); return;}
    let references = screenshotReferences.get(value);
    if (!references) {references = new Map(); screenshotReferences.set(value, references);}
    let reference = references.get(selected);
    if (!reference) {reference = {snapshot: value.snapshot, visual: [selected]}; references.set(selected, reference);}
    try {
      if (!await onAddLocal(reference) && isCurrent()) setNotice('截图未确认添加，请核对当前反馈草稿。');
    } catch (error) {if (isCurrent()) setNotice(error instanceof Error ? error.message : '截图添加失败，当前草稿保留。');}
  }
  useImperativeHandle(ref, () => ({nodeId, addLocal}));
  async function saveContext() {
    if (!retain || retaining.current || attempted.current) return;
    retaining.current = true;
    try {
      const value = await acquire();
      if (!value || !isCurrent()) return;
      attempted.current = true;
      const abort = new AbortController(); pending.current = abort;
      setBusy(true); setNotice('正在保存上下文…');
      let result: ContextRetainResult;
      try {result = await retain(value, abort.signal);}
      catch (error) {result = {state: 'failed', effect: 'unknown', message: error instanceof Error ? `保存未确认：${error.message}；请核对原请求，不会重复保存。` : '保存未确认；请核对原请求，不会重复保存。', steps: []};}
      if (!abort.signal.aborted && isCurrent()) {if (result.state === 'failed' && result.effect === 'none') attempted.current = false; setRetention(result); setNotice(result.state === 'saved' ? '' : result.message);}
    } finally {retaining.current = false; if (isCurrent()) setBusy(false);}
  }
  const previewImage = preview === undefined ? undefined : capture?.visual?.[preview];
  const previewLabel = previewImage?.role ? imageLabels[previewImage.role] : `截图 ${(preview ?? 0) + 1}`;
  return <div className="dv-inspection-copy" aria-label="复制检查上下文">
    <div ref={actionAnchor} className="dv-inspection-actions">
      {!retentionOnly&&<><Button variant="quiet" disabled={!enabled || busy} onClick={event => void copyContext(event.currentTarget)}><Copy size={14} aria-hidden="true"/>复制现场</Button>
      <Button variant="quiet" disabled={!enabled || busy} onClick={event => void copyStructure(event.currentTarget)}>复制结构</Button>
      <Button variant="quiet" disabled={!enabled || busy || uncertain} onClick={() => void acquire(true)}><Camera size={14} aria-hidden="true"/>读取截图</Button>
      <Button variant="quiet" disabled={!enabled || busy} onClick={() => void addScreenshot()}><Camera size={14} aria-hidden="true"/>截图到反馈</Button>
      <Button variant="primary" disabled={!enabled || busy} onClick={() => void addLocal()}><Plus size={14} aria-hidden="true"/>添加到反馈</Button></>}
      {retain && <Button disabled={!enabled || busy || attempted.current} onClick={() => void saveContext()}><Save size={14} aria-hidden="true"/>保存上下文</Button>}
    </div>
    {!retentionOnly&&capture && <section aria-label="已采集截图">
      <div className="dv-inspection-images">
        {capture.visual?.map((image, index) => {
          const label = image.role ? imageLabels[image.role] : `截图 ${index + 1}`, src = `data:${image.mediaType};base64,${image.base64}`;
          return <figure key={index} className="dv-inspection-image">
            <button type="button" className="dv-inspection-image-preview" aria-label={`预览${label}`} title={`预览${label}原图`} onClick={event => {previewOpener.current = event.currentTarget; setPreview(index);}}><img src={src} alt={`${label}截图缩略图`}/></button>
            <figcaption><span>{label}</span><div className="dv-inspection-image-actions">
              <IconButton label={`添加${label}截图到反馈`} variant="quiet" disabled={!enabled || busy} onClick={() => void addScreenshot(image)}><Plus size={14} aria-hidden="true"/></IconButton>
              <IconButton label={`复制${label}`} variant="quiet" onClick={event => void copyImage(image, event.currentTarget)}><Copy size={14} aria-hidden="true"/></IconButton>
              <a aria-label={`下载${label}原图`} title={`下载${label}原图`} download={`inspection-${image.role ?? index + 1}.${image.mediaType.split('/')[1]}`} href={src}><Download size={14} aria-hidden="true"/></a>
            </div></figcaption>
          </figure>;
        })}
      </div>
      {!capture.visual?.length && <p>当前未取得截图。</p>}
      {!!capture.snapshot.gaps.length && <Disclosure variant="plain" summary="采集缺口"><ul>{capture.snapshot.gaps.map((gap, index) => <li key={index}>{gap}</li>)}</ul></Disclosure>}
    </section>}
    <Dialog floating open={!!previewImage} onOpenChange={open => {if (!open) setPreview(undefined);}} title={`${previewLabel}原图`} className="dv-inspection-image-dialog" returnFocus={previewOpener.current}>
      {previewImage && <img className="dv-inspection-image-full" src={`data:${previewImage.mediaType};base64,${previewImage.base64}`} alt={`${previewLabel}原图`}/>}
    </Dialog>
    {capture && retention && <section aria-label="Inspection保存结果" className="dv-retained-result">
      <strong>{capture.snapshot.kind === 'component' ? capture.snapshot.component.displayName : capture.snapshot.element.tag}</strong>
      <section aria-label="保存位置与读取信息">
        {retention.state === 'saved' ? <>
          <Input aria-label="上下文读取地址" readOnly value={formatRetainedContextLocation(retention.reference)}/>
          <Button onClick={event => void writeText(formatRetainedContextLocation(retention.reference), event.currentTarget, '引用已复制')}>复制引用</Button>
          <Button onClick={() => void Promise.resolve(onAddRetained(capture, retention)).catch(error => {if (isCurrent()) setNotice(error instanceof Error ? error.message : '添加未确认，请核对当前草稿。');})}>添加已保存引用到反馈</Button>
        </> : <pre>{JSON.stringify(retention.steps, null, 2)}</pre>}
      </section>
      {uncertain && <p>请核对原保存结果；当前现场不会重复保存或刷新。</p>}
    </section>}
    {notice && <p role="status">{notice}</p>}
    {manual && <Textarea readOnly aria-label="手动复制检查上下文" value={manual} onFocus={event => event.currentTarget.select()}/>}
  </div>;
}
