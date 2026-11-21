/** Lossless read-only material actions; callers own the original value and authority. */
import {useEffect,useRef,useState} from 'react';
import {Dialog} from '@dancingai/ui';
import {Copy,Download,FileText} from 'lucide-react';
import {Button} from './ui';
import {useNotify} from './notifications';

export function OriginalActions({text,label,downloadName}:{text:string;label:string;downloadName?:string}){
 const notify=useNotify();
 const [expanded,setExpanded]=useState(false);
 const [busy,setBusy]=useState(false);
 const mounted=useRef(true);
 const revision=useRef(0);
 const opener=useRef<HTMLElement|null>(null);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 useEffect(()=>{revision.current++;setExpanded(false);},[text,label]);
 async function copy(){
  const current=revision.current;
  setBusy(true);
  let copied=false;
  try{if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(text);copied=true;}}catch{/* Ordinary HTTP and denied clipboard use the explicit selection fallback. */}
  if(!copied){
   const active=document.activeElement;
   const selection=document.getSelection();
   const ranges=selection?Array.from({length:selection.rangeCount},(_,index)=>selection.getRangeAt(index).cloneRange()):[];
   const field=document.createElement('textarea');
   field.value=text;field.readOnly=true;field.setAttribute('aria-label',label);field.style.cssText='position:fixed;left:0;top:0;opacity:0;pointer-events:none';
   document.body.append(field);
   const preserveOriginal=(event:ClipboardEvent)=>{if(event.clipboardData){event.clipboardData.setData('text/plain',text);event.preventDefault();}};
   document.addEventListener('copy',preserveOriginal);
   try{field.focus();field.select();copied=document.execCommand('copy');}catch{copied=false;}finally{
    document.removeEventListener('copy',preserveOriginal);field.remove();if(active instanceof HTMLElement)active.focus({preventScroll:true});
    if(selection){selection.removeAllRanges();ranges.forEach(range=>selection.addRange(range));}
   }
  }
  if(mounted.current){setBusy(false);if(current===revision.current){notify(copied?`已复制${label}`:`无法自动复制${label}，请在原文中全选复制。`,{tone:copied?'success':'error'});if(!copied)setExpanded(true);}}
 }
 function download(){
  if(!downloadName)return;
  try{
   const url=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}));
   const link=document.createElement('a');link.href=url;link.download=downloadName;document.body.append(link);link.click();link.remove();
   window.setTimeout(()=>URL.revokeObjectURL(url),1000);
   notify(`已发起下载${label}`);
  }catch{notify(`无法下载${label}，可打开原文复制保存。`,{tone:'error'});}
 }
 return <div className="original-actions" role="group" aria-label={`${label}原文操作`}>
  <span className="original-action-label">{label}</span>
  <Button variant="quiet" type="button" onClick={event=>{opener.current=event.currentTarget;void copy();}} disabled={busy} aria-label={`复制${label}`}><Copy/>{busy?'复制中…':'复制'}</Button>
  {downloadName&&<Button variant="quiet" type="button" onClick={download} aria-label={`下载${label}`}><Download/>下载</Button>}
  <Button variant="quiet" type="button" onClick={event=>{opener.current=event.currentTarget;setExpanded(true);}} aria-label={`查看${label}原文`}><FileText/>原文</Button>
  <Dialog returnFocus={opener.current} open={expanded} onOpenChange={setExpanded} title={`${label}原文`} className="original-text-dialog">
   <p>完整原文，可全选复制。</p><textarea aria-label={`${label}完整原文`} readOnly value={text} onFocus={event=>event.currentTarget.select()}/>
  </Dialog>
 </div>;
}
