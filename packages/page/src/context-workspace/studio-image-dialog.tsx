import {usePageIds} from '../automation.js';
import {MediaReader} from '@dancingai/ui';
import {IconLink} from '@dancingai/ui';
/** The prototype capture disclosure, supplied by the original scope-specific image capability. */
import {useEffect,useRef,useState} from 'react';
import {Dialog} from '@dancingai/ui';
import {Copy,Download,Layers,Monitor,Plus,Square} from 'lucide-react';
import type {ContextCapture,ContextVisualRole} from '@dancingai/inspection-contracts/context';
import {StudioTool as Tool} from './studio-controls.js';
import {contextImagePng} from './copy-actions.js';
import {useCopyNotice} from './interaction.js';
import type {PromptResourceInput} from '../feedback-ui/context-composer/contracts.js';

export function StudioImageDialog({document,open,onOpenChange,subjectKey,capture,add,returnFocus}:{
 document:Document;open:boolean;onOpenChange(open:boolean):void;subjectKey:string;capture(role:ContextVisualRole,signal:AbortSignal):Promise<ContextCapture>;add(resource:PromptResourceInput):Promise<boolean>;returnFocus?:HTMLElement|null;
}) {
 const ids = usePageIds();
  const [role,setRole]=useState<ContextVisualRole>('selected'),[sample,setSample]=useState<ContextCapture>(),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const pending=useRef<AbortController|undefined>(undefined),latest=useRef({capture,subjectKey,open});latest.current={capture,subjectKey,open};
 const notice=useCopyNotice();
 async function load(next:ContextVisualRole){pending.current?.abort();const abort=new AbortController();pending.current=abort;const key=latest.current.subjectKey;setRole(next);setSample(undefined);setBusy(true);setError('');try{const value=await latest.current.capture(next,abort.signal);if(!abort.signal.aborted&&latest.current.open&&key===latest.current.subjectKey)setSample(value);}catch(reason){if(!abort.signal.aborted)setError(String(reason));}finally{if(pending.current===abort)setBusy(false);}}
 useEffect(()=>{if(open)void load('selected');return()=>pending.current?.abort();},[open,subjectKey]);
 async function run(action:()=>Promise<void>){setError('');try{await action();}catch(reason){setError(String(reason));}}
 const image=sample?.visual?.find(image=>image.role===role),name=role==='selected'?'当前组件':role==='parent'?'父级组件':'全局页面';
 return <Dialog {...ids('css-screenshot-dialog')} floating open={open} onOpenChange={onOpenChange} title="截图" returnFocus={returnFocus}><MediaReader className="dv-studio-capture" toolbar={<><div className="capture-scope"><nav aria-label="截图范围" className="capture-targets">{(['selected','parent','page'] as const).map(value=><Tool key={value} {...ids(`css-screenshot-scope-${value}`)} label={value==='selected'?'当前对象':value==='parent'?'父级':'页面'} aria-pressed={role===value} onClick={()=>void load(value)}>{value==='selected'?<Square/>:value==='parent'?<Layers/>:<Monitor/>}</Tool>)}</nav><span className="capture-scope-name">{name}</span></div></>} footer={<><small>{image?new Date(image.capturedAt).toLocaleTimeString():''}</small><Tool {...ids('css-screenshot-copy')} label="复制截图" disabled={!image} onClick={event=>{const anchor=event.currentTarget;void run(async()=>{const window=document.defaultView!,blob=await contextImagePng(document,image!);await window.navigator.clipboard.write([new window.ClipboardItem({'image/png':blob})]);notice(anchor,'图片已复制');});}}><Copy/></Tool>{image&&<IconLink {...ids('css-screenshot-download')} label="下载截图" download={`inspection-${role}.${image.mediaType.split('/')[1]}`} href={`data:${image.mediaType};base64,${image.base64}`}><Download size={14}/></IconLink>}<Tool {...ids('css-screenshot-add-to-feedback')} label="加入反馈" variant="primary" disabled={!image||busy} onClick={()=>void run(async()=>{if(!image||!sample)return;if(!await add({source:'file',name:`inspection-${role}.${image.mediaType.split('/')[1]}`,mediaType:image.mediaType,base64:image.base64,capturedAt:image.capturedAt,page:sample.snapshot.page,...(sample.snapshot.feedbackAnchor?{feedbackAnchor:sample.snapshot.feedbackAnchor}:{})}))throw Error('截图未加入草稿。');onOpenChange(false);})}><Plus/></Tool></>}>{image?<img src={`data:${image.mediaType};base64,${image.base64}`} alt={`${name}截图`}/>:<div className="dv-studio-empty">{busy?'正在截图…':error||'截图未取得'}</div>}{error&&image&&<p role="alert">{error}</p>}</MediaReader></Dialog>;
}
