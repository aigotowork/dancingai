/** @aiPurpose Search admitted destinations without changing workspace scope or object selection. */
import {useLayoutEffect,useRef,useState,type KeyboardEvent,type MouseEvent} from 'react';
import {ChevronRight,CornerDownLeft,Search} from 'lucide-react';
import {Dialog,RelationLink,SearchField} from '@dancingai/ui';
import {isCurrentTabActivation,type NavigationItem} from './frame-regions';
import type {ProductArea} from '../model/workspace';

interface CommandProps {
  open:boolean; onClose():void; area:ProductArea; navigation:readonly NavigationItem[];
  navigationHref(area:ProductArea):string; onNavigate(area:ProductArea):void;
}

export function WorkbenchCommand({open,onClose,area,navigation,navigationHref,onNavigate}:CommandProps) {
  const [query,setQuery]=useState('');
  const input=useRef<HTMLInputElement>(null),list=useRef<HTMLUListElement>(null);
  useLayoutEffect(()=>{if(open)input.current?.focus({preventScroll:true});else setQuery('');},[open]);

  const terms=query.normalize('NFKC').toLowerCase().trim().split(/\s+/).filter(Boolean);
  const results=navigation.filter(([id,label,,group])=>terms.every(term=>`${label} ${group} ${id}`.toLowerCase().includes(term)));
  function move(event:KeyboardEvent,fromInput=false){
    if(event.nativeEvent.isComposing||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey) return;
    const links=[...(list.current?.querySelectorAll<HTMLAnchorElement>('a')??[])];
    if(fromInput&&event.key==='Enter'&&links.length){event.preventDefault();links[0]?.click();return;}
    if(event.key!=='ArrowDown'&&event.key!=='ArrowUp')return;
    if(!links.length)return;
    event.preventDefault();
    const current=links.indexOf(event.target as HTMLAnchorElement);
    if(fromInput)links.at(event.key==='ArrowDown'?0:-1)?.focus();
    else if(event.key==='ArrowUp'&&current===0||event.key==='ArrowDown'&&current===links.length-1)input.current?.focus();
    else links[current+(event.key==='ArrowDown'?1:-1)]?.focus();
  }
  return <Dialog open={open} onOpenChange={onClose} title="搜索与快捷导航" className="workbench-command" footer={<span className="command-keys"><kbd>↑</kbd><kbd>↓</kbd> 选择 <kbd><CornerDownLeft aria-hidden="true"/><span className="sr-only">Enter</span></kbd> 打开 <kbd>Esc</kbd> 关闭</span>}>
    <SearchField ref={input} value={query} onValueChange={setQuery} onKeyDown={event=>move(event,true)}
      label="搜索工作区" placeholder="按页面名称搜索" icon={<Search/>}/>
    <p className="sr-only" role="status">{results.length?`${results.length} 个工作区入口`:'没有匹配的工作区入口'}</p>
    {results.length?<ul ref={list} className="command-results" onKeyDown={event=>move(event)}>
      {results.map(([id,label,Icon,group])=><li key={id}><RelationLink href={navigationHref(id)} title={label}
        description={group} aria-current={id===area?'page':undefined} icon={<Icon/>} trailing={<ChevronRight/>}
        onClick={(event:MouseEvent<HTMLAnchorElement>)=>{if(isCurrentTabActivation(event))onNavigate(id);}}/></li>)}
    </ul>:<p className="command-empty">{terms.length?'没有匹配的工作区入口。试试其他关键词。':'当前没有可用的工作区入口。'}</p>}
  </Dialog>;
}
