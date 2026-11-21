/** @aiPurpose Give navigation and header their own inspectable React boundaries. */
import type {MouseEvent,ReactNode} from 'react';
import {Layers,ChevronRight,Search,Plug,Menu,LayoutDashboard,MessageSquare,Files,History,RotateCcw,Shapes,Settings2,type LucideIcon} from 'lucide-react';
import {IconButton} from '@dancingai/ui';
import {WorkbenchIcon} from '../../experience/WorkbenchIcon';
import type {ProductArea} from '../model/workspace';
import type {ProductFrameProps} from './frame';

export const productNavigation = [
  ['overview','工作总览',LayoutDashboard,'工作空间'],['feedback','反馈处理',MessageSquare,'工作空间'],
  ['contexts','现场材料',Layers,'工作空间'],
  ['files','文件评审',Files,'留存与交接'],['history','历史记录',History,'留存与交接'],
  ['recovery','操作恢复',RotateCcw,'留存与交接'],['resources','资源与能力',Shapes,'管理'],['connections','连接与权限',Settings2,'管理'],
] as const satisfies readonly NavigationItem[];
export type NavigationItem = readonly [ProductArea,string,LucideIcon,string];
type Identity=ProductFrameProps['identity'];
type Navigate=(area:ProductArea)=>void;

export function isCurrentTabActivation(event:MouseEvent<HTMLAnchorElement>) {
  return event.button===0&&!event.altKey&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&!event.defaultPrevented;
}

function WorkbenchBrand({href,onClick}:{href:string;onClick(event:MouseEvent<HTMLAnchorElement>):void}) {
  return <a className="brand" href={href} onClick={onClick}><span className="brand-symbol"><WorkbenchIcon name="brand"/></span><strong>DancingAI<small>Workbench</small></strong></a>;
}
function WorkspaceIdentity({identity}:{identity:Identity}) {
  return <div className="workspace-identity" title={identity.description}>
    <span className="workspace-icon"><Layers aria-hidden="true"/></span>
    <span><strong>{identity.workspace}</strong>{identity.description&&<small>{identity.description}</small>}</span>
  </div>;
}
function WorkbenchSearchTrigger({onClick}:{onClick():void}) {
  const shortcut=/Mac|iPhone|iPad/i.test(navigator.platform)?'⌘ K':'Ctrl K';
  return <button type="button" className="command-trigger" aria-haspopup="dialog" aria-keyshortcuts="Control+K Meta+K" onClick={onClick}><Search aria-hidden="true"/><span>搜索与快捷导航</span><kbd aria-hidden="true">{shortcut}</kbd></button>;
}

type NavigationProps=Pick<ProductFrameProps,'area'|'navigationHref'|'counts'|'navigation'>&{onNavigate:Navigate};
function WorkbenchNavigationItem({item:[id,label,Icon],area,href,count,onNavigate}:{item:NavigationItem;area:ProductArea;href:string;count?:number;onNavigate:Navigate}) {
  return <a className={`nav-item ${area===id?'active':''}`} href={href} aria-current={area===id?'page':undefined}
    onClick={event=>{if(isCurrentTabActivation(event))onNavigate(id);}}>
    <Icon aria-hidden="true"/><span>{label}</span>{count!==undefined&&<span className={`nav-count ${id==='recovery'?'warning-count':''}`}>{count}</span>}
  </a>;
}
export function WorkbenchNavigation({area,navigationHref,counts,navigation=productNavigation,onNavigate}:NavigationProps) {
  return <nav className="workbench-navigation" aria-label="工作区">{[...new Set(navigation.map(item=>item[3]))].map(group=>
    <div className="nav-group" key={group}><div className="nav-caption">{group}</div>
      {navigation.filter(item=>item[3]===group).map(item=><WorkbenchNavigationItem key={item[0]} item={item} area={area}
        href={navigationHref(item[0])} count={counts?.[item[0]]} onNavigate={onNavigate}/>)}
    </div>)}</nav>;
}
function WorkbenchUser({identity,avatar}:{identity:Identity;avatar:ReactNode}) {
  return <div className="user-profile">{avatar}<span><strong>{identity.actor}</strong>{identity.detail&&<small title={identity.detail}>{identity.detail}</small>}</span></div>;
}

type SidebarProps=NavigationProps & Pick<ProductFrameProps,'identity'|'sidebarInfo'|'home'> & {avatar:ReactNode;onSearch():void};
export function WorkbenchSidebar({identity,navigationHref,area,counts,sidebarInfo,avatar,onSearch,navigation,home='overview',onNavigate}:SidebarProps) {
  return <aside className="sidebar" aria-label="主导航">
    <WorkbenchBrand href={navigationHref(home)} onClick={event=>{if(isCurrentTabActivation(event))onNavigate(home);}}/>
    <WorkspaceIdentity identity={identity}/>
    <WorkbenchSearchTrigger onClick={onSearch}/>
    <WorkbenchNavigation area={area} navigationHref={navigationHref} counts={counts} navigation={navigation} onNavigate={onNavigate}/>
    <div className="sidebar-bottom">{sidebarInfo}<WorkbenchUser identity={identity} avatar={avatar}/></div>
  </aside>;
}

type HeaderProps={title:string;workspace:string;connected:boolean;connectionLabel:string;connectionAction?:()=>void;actions?:ReactNode;onSearch():void;onOpenNavigation():void};
function WorkbenchBreadcrumbs({title,workspace}:{title:string;workspace:string}) {
  return <div className="breadcrumbs"><span title={workspace}>{workspace}</span><ChevronRight aria-hidden="true"/><strong>{title}</strong></div>;
}
function WorkbenchConnectionMenu({connected,label,onClick}:{connected:boolean;label:string;onClick():void}) {
  return <button type="button" className="service-pill" title={label} onClick={onClick}>
    <Plug aria-hidden="true"/><span>{label}</span><span className={`connection-dot ${connected?'':'disconnected'}`} aria-hidden="true"/>
    <span className="sr-only">{connected?'，服务已连接':'，服务未连接'}</span>
  </button>;
}
export function WorkbenchHeader({title,workspace,connected,connectionLabel,connectionAction,actions,onSearch,onOpenNavigation}:HeaderProps) {
  return <header className="topbar">
    <IconButton label="打开主导航" variant="quiet" className="mobile-menu" aria-haspopup="dialog" onClick={onOpenNavigation}><Menu aria-hidden="true"/></IconButton>
    <WorkbenchBreadcrumbs title={title} workspace={workspace}/>
    <div className="topbar-actions">
      {actions}
      {connectionAction&&<WorkbenchConnectionMenu connected={connected} label={connectionLabel} onClick={connectionAction}/>}
      <IconButton label="搜索与快捷导航" variant="quiet" className="mobile-command" aria-haspopup="dialog" aria-keyshortcuts="Control+K Meta+K" onClick={onSearch}><Search aria-hidden="true"/></IconButton>
    </div>
  </header>;
}
