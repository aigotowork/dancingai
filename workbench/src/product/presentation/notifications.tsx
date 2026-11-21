/** Product notifications: short results float above the workspace; recovery stays actionable. */
import {createContext,useContext,useEffect,useRef,useState,useCallback,type ReactNode} from 'react';
import {createPortal} from 'react-dom';
import {CheckCircle2,AlertCircle,X} from 'lucide-react';
import {IconButton,Button} from './ui';
type Notification={id:number;message:string;tone?:'success'|'error';action?:{label:string;run():void}};
type Notify=(message:string,options?:Omit<Notification,'id'|'message'>)=>void;
const Notifications=createContext<Notify>(()=>{});
export const useNotify=()=>useContext(Notifications);
export function NotificationProvider({children}:{children:ReactNode}){
 const [items,setItems]=useState<Notification[]>([]),sequence=useRef(0),surface=useRef<HTMLDivElement>(null);
 useEffect(()=>{const node=surface.current;if(items.length&&node?.showPopover&&!node.matches(':popover-open'))node.showPopover();else if(!items.length&&node?.hidePopover&&node.matches(':popover-open'))node.hidePopover();},[items]);
 const dismiss=(id:number)=>setItems(items=>items.filter(item=>item.id!==id));
 const notify:Notify=useCallback((message,options)=>setItems(items=>[...items.slice(-3),{id:++sequence.current,message,...options}]),[]);
 return <Notifications.Provider value={notify}>{children}{createPortal(<div ref={surface} popover="manual" className="hui-root product-presentation feedback-toasts" data-hui-theme="light" data-hui-density="compact" data-hui-variant="workbench" aria-label="操作通知">{items.map(item=><Toast key={item.id} item={item} dismiss={()=>dismiss(item.id)}/>)}</div>,document.body)}</Notifications.Provider>;
}
function Toast({item,dismiss}:{item:Notification;dismiss():void}){
 const [paused,setPaused]=useState(false),remove=useRef(dismiss);remove.current=dismiss;
 useEffect(()=>{if(paused||item.tone==='error'||item.action)return;const timer=setTimeout(()=>remove.current(),4000);return()=>clearTimeout(timer);},[paused,item]);
 return <div className="feedback-toast" data-tone={item.tone??'success'} role={item.tone==='error'?'alert':'status'} onMouseEnter={()=>setPaused(true)} onMouseLeave={()=>setPaused(false)} onFocus={()=>setPaused(true)} onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setPaused(false);}}>{item.tone==='error'?<AlertCircle/>:<CheckCircle2/>}<span>{item.message}</span>{item.action&&<Button variant="quiet" onClick={()=>{dismiss();item.action!.run();}}>{item.action.label}</Button>}<IconButton label="关闭通知" variant="quiet" onClick={dismiss}><X/></IconButton></div>;
}
