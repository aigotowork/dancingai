/** @aiPurpose Offer scoped clipboard, status and local attachment controls. */
import type {FeedbackSourcePositions} from '@dancingai/api/feedback';
import {useEffect,useRef,useState} from 'react';
import {Link,ClipboardCopy,ListChecks,Layers,Paperclip} from 'lucide-react';
import {copyText} from '@dancingai/inspection-page/feedback-ui/agent-handoff';
import {IconButton} from '../presentation/ui';
import {useNotify} from '../presentation/notifications';
import type {ServiceAdmission} from '../../service-feedback/admission';
import type {ServiceLocation} from '../../service-feedback/navigation';
import type {FeedbackSubjectView} from '../model/feedback';
import {feedbackStatusView} from '../model/feedback';
import type {useFeedbackDetailController} from './feedback-controller';
import {feedbackLink,feedbackHandoff} from './feedback-handoff';
/** @aiPurpose Offer direct controls for the selected feedback. @aiUsage Read-only grants disable mutations; evidence opens from its actual trigger for focus return. */
export function FeedbackControls({admission,location,item,controller:c,sourcePositions,onHandling,onEvidence,evidenceOpen}:{admission:ServiceAdmission;location:ServiceLocation;item:FeedbackSubjectView;controller:ReturnType<typeof useFeedbackDetailController>;sourcePositions?:FeedbackSourcePositions;onHandling():void;onEvidence(origin:HTMLElement):void;evidenceOpen:boolean}){
 const [copying,setCopying]=useState(false),notify=useNotify(),alive=useRef(true);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false}},[]);
 async function copy(kind:'link'|'context',origin:HTMLElement){setCopying(true);try{await copyText(document,kind==='link'?feedbackLink(location):feedbackHandoff(admission,location,item,c.responses,sourcePositions?.positions),origin);if(alive.current)notify(kind==='link'?'已复制反馈链接':'已复制反馈上下文');}catch(error){if(alive.current){notify('复制失败，请重试',{tone:'error'});}}finally{if(alive.current)setCopying(false);}}
 const statuses=['open','addressed','resolved','closed'],status=item.status.value??'';
 return <><select className="feedback-status-control" aria-label="反馈状态" title="反馈状态" value={status} disabled={!c.record||c.blocked||c.refreshing||!c.capabilities.setStatus} onChange={e=>void c.submit('status',e.target.value)}>{!statuses.includes(status)&&<option value={status}>{item.status.label}</option>}{statuses.map(value=><option key={value} value={value}>{feedbackStatusView(value).label}</option>)}</select>
 <IconButton variant="quiet" label="复制反馈链接" pending={copying} onClick={e=>void copy('link',e.currentTarget)}><Link/></IconButton>
 <IconButton variant="quiet" label="复制反馈上下文" pending={copying} onClick={e=>void copy('context',e.currentTarget)}><ClipboardCopy/></IconButton>
 <IconButton variant="quiet" label="处理与复核" aria-haspopup="dialog" onClick={onHandling}><ListChecks/></IconButton>
 <IconButton variant="quiet" label="现场与关联" aria-expanded={evidenceOpen} onClick={event=>onEvidence(event.currentTarget)}><Layers/></IconButton>
 </>;
}
/** @aiPurpose Pick native file attachments from a compact add control. @aiUsage Mount inside the original draft; label identifies its file input. */
export function AttachmentButton({disabled,onFiles,label}:{disabled:boolean;onFiles(files:FileList|null):void;label:string}){
 const input=useRef<HTMLInputElement>(null);
 return <><input hidden ref={input} aria-label={label} type="file" multiple disabled={disabled} onChange={e=>{onFiles(e.target.files);e.target.value='';}}/><IconButton variant="quiet" label="添加附件" disabled={disabled} onClick={()=>input.current?.click()}><Paperclip/></IconButton></>;
}
