/** @aiPurpose Preview a frozen screenshot and add it through the original Notes image channel. */
import {useEffect, useRef, useState} from 'react';
import {Button, Dialog} from '@dancingai/ui';
import {Camera} from 'lucide-react';
import type {PromptResourceInput} from '../feedback-ui/context-composer/contracts.js';

/** @aiPurpose Preview and dispatch the same frozen raster. @aiUsage Mount by object identity; current guards asynchronous capture and the original Notes owner handles persistence. */
export function ImageCaptureActions({capture, add, current}: {capture(): Promise<PromptResourceInput>; add(image: PromptResourceInput): Promise<void>; current(): boolean}) {
  const [image, setImage] = useState<PromptResourceInput>(), [busy, setBusy] = useState(false), [notice, setNotice] = useState(''), [preview, setPreview] = useState(false);
  const alive = useRef(true), frozen = useRef<PromptResourceInput | undefined>(undefined), added = useRef<PromptResourceInput | undefined>(undefined), pending = useRef(false);
  useEffect(() => {alive.current = true; return () => {alive.current = false;};}, []);
  async function run(send: boolean) {
    if (pending.current) return; pending.current = true; setBusy(true); setNotice('');
    try {
      if (!current()) throw Error('原对象已结束，请重新选择。');
      let value = send ? frozen.current : undefined;
      if (!value) {value = await capture(); if (!alive.current || !current()) return; frozen.current = value; setImage(value);}
      if (send) {
        if (added.current === value) {setNotice('这张截图已在当前反馈中。'); return;}
        await add(value); added.current = value;
        if (alive.current) setNotice('截图已添加到当前反馈。');
      }
    } catch (error) {if (alive.current) setNotice(error instanceof Error ? error.message : String(error));}
    finally {pending.current = false; if (alive.current) setBusy(false);}
  }
  const src = image ? `data:${image.mediaType};base64,${image.base64}` : undefined;
  return <div className="dv-inspection-copy" aria-label="对象截图">
    <div className="dv-inspection-actions"><Button variant="quiet" disabled={busy} onClick={() => void run(false)}><Camera size={14}/>读取截图</Button><Button variant="quiet" disabled={busy} onClick={() => void run(true)}><Camera size={14}/>截图到反馈</Button></div>
    {image && <section aria-label="已采集截图"><figure className="dv-inspection-image"><button type="button" className="dv-inspection-image-preview" aria-label="预览对象截图" onClick={() => setPreview(true)}><img src={src} alt="对象截图缩略图"/></button><figcaption>{image.name} <a href={src} download={image.name}>下载原图</a></figcaption></figure></section>}
    <Dialog floating open={preview} onOpenChange={setPreview} title="对象截图原图" className="dv-inspection-image-dialog">{image && <img className="dv-inspection-image-full" src={src} alt="对象截图原图"/>}</Dialog>
    {notice && <p role="status">{notice}</p>}
  </div>;
}
