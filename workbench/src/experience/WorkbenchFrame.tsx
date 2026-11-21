/** Product navigation composes canonical geometry without acquiring authority. */
import {useEffect,useState,useRef, type ReactNode} from 'react';
import {WorkbenchShell, NavigationGroup, NavigationItem, StatusIndicator,Button,SearchField,RelationLink,Empty} from '@dancingai/ui';
import {LayoutDashboard, MessageSquare, Layers, Files, History, RotateCcw, Library, PlugZap, Sparkles,Search} from 'lucide-react';
import {SelfInspectionControl} from './SelfInspection';
import {WorkspaceDialog} from './WorkspaceDialog';
import './experience.css';
export const workbenchAreas = [
  ['overview','工作总览',LayoutDashboard], ['feedback','反馈处理',MessageSquare], ['contexts','现场材料',Layers],
  ['files','文件评审',Files], ['history','历史记录',History],
  ['recovery','操作恢复',RotateCcw], ['resources','资源与能力',Library], ['connections','连接与权限',PlugZap],
] as const;
export type ProductArea = typeof workbenchAreas[number][0] | 'source-builds';
export function WorkbenchFrame({area, href, profile, header, children}: {
  area:ProductArea; href(area:ProductArea):string; profile:'service'|'local'; header?:ReactNode; children:ReactNode;
}) {
  const content = useRef<HTMLDivElement>(null);
  return <WorkbenchShell data-ui-layout="workbench-shell" fit="container" className="experience-frame" navigation={<>
    <a className="product-brand" href={href('overview')}><Sparkles size={23}/><strong>DancingAI <small>Workbench</small></strong></a>
    {([['工作空间',workbenchAreas.slice(0,3)],['留存与交接',workbenchAreas.slice(3,6)],['管理',workbenchAreas.slice(6)]] as const).map(([label,items]) => <NavigationGroup key={label} label={label}>{items.map(([id,title,Icon]) => <NavigationItem key={id} selected={area === id} href={href(id)} icon={<Icon size={18}/>}>{title}</NavigationItem>)}</NavigationGroup>)}
    <div className="product-profile"><StatusIndicator label={profile === 'service' ? '服务工作台' : '本地工作台'}/></div>
  </>} header={<><a className="experience-skip" href="#workbench-content" onClick={event=>{event.preventDefault();content.current?.focus();}}>跳到工作区</a>{header ?? <strong>{workbenchAreas.find(([id])=>id===area)?.[1]}</strong>}<SelfInspectionControl/><QuickNavigation href={href}/></>}>
    <div ref={content} id="workbench-content" className="experience-content" data-ui-page={area} tabIndex={-1}>{children}</div>
  </WorkbenchShell>;
}

/** Navigation searches known work areas; bounded object search remains in the owning workspace. */
function QuickNavigation({href}:{href(area:ProductArea):string}){
 const [open,setOpen]=useState(false),[search,setSearch]=useState('');
 useEffect(()=>{function key(event:KeyboardEvent){if((event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==='k'){event.preventDefault();setOpen(value=>!value);}}window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);},[]);
 const items=workbenchAreas.filter(([id,label])=>`${id} ${label}`.toLowerCase().includes(search.toLowerCase()));
 return <><Button variant="quiet" className="product-quick-navigation" aria-label="快速导航" title="快速导航 · Command / Ctrl + K" aria-haspopup="dialog" onClick={()=>setOpen(true)}><Search size={16}/><span>快速导航</span><kbd>⌘ K</kbd></Button><WorkspaceDialog data-ui-block="workbench-quick-navigation" open={open} onOpenChange={setOpen} title="快速导航"><SearchField label="搜索工作区" placeholder="搜索工作区…" value={search} onValueChange={setSearch}/><div className="product-navigation-results">{items.map(([id,title,Icon])=><RelationLink key={id} href={href(id)} title={title} icon={<Icon size={16}/>} onClick={()=>setOpen(false)}/>)}{!items.length&&<Empty title="没有匹配工作区"><Button onClick={()=>setSearch('')}>清除搜索</Button></Empty>}</div><p className="product-navigation-note">反馈与资源内容在各自工作区内按实际载入范围搜索。</p></WorkspaceDialog></>;
}
