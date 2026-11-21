/** @aiPurpose Compose canonical controls with keyboard and touch reachable contextual tooltips and popovers. */
import {useEffect,useRef,useState,type ComponentProps,type ReactNode} from 'react';
import {Tooltip,Popover} from 'radix-ui';
import {Button,IconButton} from '@dancingai/ui';

/** @aiPurpose Name a compact operation at its trigger. @aiUsage Supply the actual icon and meaningful action label; native title is suppressed in favor of focusable tooltip. */
export function Tool({label,children,onClick,onPointerDown,onPointerUp,onPointerCancel,...props}:ComponentProps<typeof IconButton>) {
  const [open,setOpen]=useState(false),timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined),held=useRef(false);
  useEffect(()=>()=>clearTimeout(timer.current),[]);
  return <Tooltip.Root open={open} onOpenChange={setOpen}><Tooltip.Trigger asChild><IconButton variant="quiet" {...props} label={label} title="" onPointerDown={event=>{held.current=false;onPointerDown?.(event);if(event.pointerType==='touch')timer.current=setTimeout(()=>{held.current=true;setOpen(true);},480);}} onPointerUp={event=>{clearTimeout(timer.current);onPointerUp?.(event);}} onPointerCancel={event=>{clearTimeout(timer.current);onPointerCancel?.(event);}} onClick={event=>{if(held.current){event.preventDefault();held.current=false;return;}onClick?.(event);}}>{children}</IconButton></Tooltip.Trigger><Tooltip.Portal><Tooltip.Content className="studio-tooltip" sideOffset={7}>{label}<Tooltip.Arrow/></Tooltip.Content></Tooltip.Portal></Tooltip.Root>;
}
/** @aiPurpose Disclose bounded options without adding inline explanatory content. @aiUsage Children are interactive content; Radix owns dismissal and focus return. */
export function ActionPopover({trigger,children,label,align='end'}:{trigger:ReactNode;children:ReactNode;label:string;align?:'start'|'end'|'center'}){
  const [open,setOpen]=useState(false);
  return <Popover.Root open={open} onOpenChange={setOpen}><Popover.Trigger asChild>{trigger}</Popover.Trigger><Popover.Portal><Popover.Content className="studio-popover" align={align} sideOffset={8} aria-label={label} onClick={event=>{if((event.target as HTMLElement).closest('button'))setOpen(false);}}>{children}</Popover.Content></Popover.Portal></Popover.Root>;
}
/** @aiPurpose Expose all peer perspectives with conventional keyboard navigation. @aiUsage Parent controls the selected panel; panel ID remains stable by group and key. */
export function ViewTabs({items,value,onChange,label}:{items:readonly {id:string;label:string;count?:number}[];value:string;onChange:(id:string)=>void;label:string}){
  const group=label.replaceAll(' ','-');
  return <div className="view-tabs" role="tablist" aria-label={label}>{items.map((item,index)=><button key={item.id} id={`${group}-tab-${item.id}`} role="tab" aria-selected={value===item.id} aria-controls={`${group}-panel`} tabIndex={value===item.id?0:-1} onClick={()=>onChange(item.id)} onKeyDown={event=>{let next=index;if(event.key==='ArrowRight')next=(index+1)%items.length;else if(event.key==='ArrowLeft')next=(index-1+items.length)%items.length;else if(event.key==='Home')next=0;else if(event.key==='End')next=items.length-1;else return;event.preventDefault();onChange(items[next].id);const target=event.currentTarget.parentElement?.children[next] as HTMLElement|undefined;target?.focus();}}>{item.label}{item.count!==undefined&&<span>{item.count}</span>}</button>)}</div>;
}
export {Button};
