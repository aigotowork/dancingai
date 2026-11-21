/** Bind native-derived view inputs to the same prototype presentation used by the actual application. */
import type {ReactNode,MouseEventHandler} from 'react';
import {Archive,Check,CircleCheck,CircleDot,CircleHelp} from 'lucide-react';
import type {FeedbackQueueItemView,FeedbackSubjectView} from '../model/feedback';
import type {ContextItemView} from '../model/contexts';
import {FeedbackRow,FeedbackSubject,FeedbackBody} from './feedback';
import {ContextRow} from './contexts';
import {Status} from './ui';
function displayTime(value?:string){if(!value)return undefined;const date=new Date(value);return Number.isNaN(date.valueOf())?value:new Intl.DateTimeFormat('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(date)}
export function FeedbackQueueItem({item,selected,onSelect}:{item:FeedbackQueueItemView;selected?:boolean;onSelect:MouseEventHandler<HTMLButtonElement>}){
 const value=item.status.value;
 const Icon=value==='open'?CircleDot:value==='addressed'?Check:value==='resolved'?CircleCheck:value==='closed'?Archive:CircleHelp;
 const tone=value==='open'||value==='addressed'||value==='resolved'?value:'neutral';
 return <FeedbackRow title={item.title} selected={selected} onSelect={onSelect}
   status={<span className="feedback-state-icon" data-state={tone} role="img" aria-label={item.status.label}><Icon aria-hidden="true"/></span>}
   time={displayTime(item.createdAt)}/>;
}
export function FeedbackSubjectBlock({item,actions,more,context,byline,status}:{status?:ReactNode;item:FeedbackSubjectView;actions?:ReactNode;more?:ReactNode;context?:ReactNode;byline?:ReactNode}){return <FeedbackSubject id={item.address} title={item.title} status={status??<Status {...item.status}/>} actions={actions} more={more} context={context} byline={byline??<>{item.author&&<><span className="avatar avatar-purple">{item.author.slice(-1)}</span>{item.author}</>}{item.createdAt&&<time title={item.createdAt}>{displayTime(item.createdAt)}</time>}{item.tags.map(tag=><span className="tag" key={tag}>{tag}</span>)}</>}/>}
export function FeedbackBodyBlock({item,materials,unavailable}:{item:FeedbackSubjectView;materials?:ReactNode;unavailable?:ReactNode}){return <FeedbackBody materials={materials}>{item.body!==undefined?item.body.split('\n\n').map((text,i)=><p key={i}>{text}</p>):unavailable}</FeedbackBody>}
export function ContextDirectoryItem({item,selected,onSelect}:{item:ContextItemView;selected?:boolean;onSelect:()=>void}){return <ContextRow id={item.resourceAddress} title={item.label} meta={`${item.resourceAddress} · ${item.kind==='component'?'组件':'元素'}现场`} sides={item.lanes.length} selected={selected} onSelect={onSelect}/>}
