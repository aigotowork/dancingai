/** @aiPurpose Compose inspectable shell regions while the application owns routing, identity and effects. */
import {useEffect,useLayoutEffect,useRef,useState,type ReactNode} from 'react';
import {Dialog,Surface} from '@dancingai/ui';
import type {ProductArea} from '../model/workspace';
import {WorkbenchSidebar,WorkbenchHeader,WorkbenchNavigation,productNavigation,type NavigationItem} from './frame-regions';
import {WorkbenchCommand} from './workbench-command';
import './styles.css';
import './shell.css';
export type {ProductArea} from '../model/workspace';
export {productNavigation} from './frame-regions';

export interface ProductFrameProps {
  area: ProductArea; children: ReactNode; navigationHref: (area: ProductArea) => string;
  identity: { workspace: string; description?: string; actor: string; detail?: string; initial?: string };
  connectionAction?: () => void; connectionLabel?: string; connected?: boolean;
  status?: ReactNode; statusActions?: ReactNode; topbarActions?: ReactNode; sidebarInfo?: ReactNode;
  counts?: Partial<Record<ProductArea, number>>; overlays?: ReactNode;
  navigation?: readonly NavigationItem[]; home?: ProductArea; bottomTools?:boolean;
}

/** @aiPurpose Keep navigation and search in separate native disclosures, restoring focus on dismissal. */
export function ProductFrame({area,children,navigationHref,identity,connectionAction,connectionLabel='未连接',connected=false,status,statusActions,topbarActions,sidebarInfo,counts,overlays,navigation=productNavigation,home='overview',bottomTools=false}:ProductFrameProps) {
  const [disclosure,setDisclosure]=useState<'navigation'|'command'|null>(null);
  const main=useRef<HTMLElement>(null),navigationTarget=useRef<ProductArea|undefined>(undefined);
  const close=()=>setDisclosure(null),openCommand=()=>setDisclosure('command');

  useEffect(()=>{
    const desktop=window.matchMedia('(min-width: 761px)');
    const resize=()=>{
      if(!desktop.matches||!document.querySelector('.workbench-nav-drawer:modal'))return;
      navigationTarget.current=area;
      close();
    };
    desktop.addEventListener('change',resize);
    return()=>desktop.removeEventListener('change',resize);
  },[area]);
  useEffect(()=>{
    const key=(event:KeyboardEvent)=>{
      if(event.defaultPrevented||event.isComposing||event.altKey||!(event.metaKey||event.ctrlKey)||event.key.toLowerCase()!=='k') return;
      if(disclosure==='navigation'||(!disclosure&&document.querySelector('dialog:modal'))) return;
      event.preventDefault();
      if(!event.repeat)setDisclosure(disclosure==='command'?null:'command');
    };
    window.addEventListener('keydown',key);
    return()=>window.removeEventListener('keydown',key);
  },[disclosure]);
  useLayoutEffect(()=>{
    if(disclosure===null&&navigationTarget.current===area){
      navigationTarget.current=undefined;
      main.current?.focus({preventScroll:true});
    }
  },[area,disclosure]);

  function navigate(target:ProductArea){
    if(target!==area)navigationTarget.current=target;
    close();
  }
  const title=(navigation.find(x=>x[0]===area)??productNavigation.find(x=>x[0]===area))?.[1]??'工作台';
  const avatar=<span className="avatar avatar-purple" aria-hidden="true">{identity.initial||identity.actor.slice(0,1)}</span>;
  return <Surface theme="light" density="compact" variant="workbench" className="product-presentation">
    <a className="skip-link" href="#main-content" onClick={event=>{event.preventDefault();main.current?.focus();}}>跳至工作内容</a>
    <div className="workbench-frame" data-ui-layout="workbench-shell" data-bottom-tools={bottomTools||undefined}>
      <WorkbenchSidebar identity={identity} navigationHref={navigationHref} area={area} navigation={navigation} home={home} counts={counts} sidebarInfo={sidebarInfo} avatar={avatar} onSearch={openCommand} onNavigate={navigate}/>
      <div className="workspace-main">
        <WorkbenchHeader title={title} workspace={identity.workspace} connected={connected} connectionLabel={connectionLabel} connectionAction={connectionAction}
          actions={topbarActions} onSearch={openCommand} onOpenNavigation={()=>setDisclosure('navigation')}/>
        <main ref={main} id="main-content" tabIndex={-1} aria-label={title} data-ui-page={area}>{children}</main>
        {(status||statusActions)&&<footer className="workspace-statusbar"><span>{status}</span><span className="statusbar-right">{statusActions}</span></footer>}
      </div>
    </div>
    <Dialog open={disclosure==='navigation'} onOpenChange={close} title="主导航" closeLabel="关闭导航" className="workbench-nav-drawer">
      <WorkbenchNavigation area={area} navigationHref={navigationHref} counts={counts} navigation={navigation} onNavigate={navigate}/>
    </Dialog>
    <WorkbenchCommand open={disclosure==='command'} onClose={close} area={area} navigation={navigation} navigationHref={navigationHref} onNavigate={navigate}/>
    {overlays}
  </Surface>;
}
