/** @aiPurpose Map product labels, icons and compatibility props onto the canonical UI. */
import type {ReactNode} from 'react';
import {ChevronRight, Search, CheckCircle2, Clock3, CircleDot, Layers} from 'lucide-react';
import {Button, IconButton, PageHeading, Panel as SharedPanel, StatusIndicator, Fact, SearchField as SharedSearch, RelationLink as SharedRelation, Empty} from '@dancingai/ui';
export {Button, IconButton, PageHeading, Fact};
export function Panel({action, ...props}: {title:string;meta?:string;action?:ReactNode;children:ReactNode;className?:string;'data-ui-block'?:string}) {
  return <SharedPanel {...props} actions={action}/>;
}
export function Status({label,value,tone='neutral'}:{label:string;value?:string;tone?:'neutral'|'success'|'warning'|'danger'|'info'|'accent'}) {
  const Icon=tone==='success'?CheckCircle2:tone==='warning'?Clock3:CircleDot;
  return <StatusIndicator tone={tone==='accent'?'info':tone} label={label} icon={<Icon/>} className={value==='open'||value==='addressed'||value==='resolved'?`status-${value}`:undefined}/>;
}
export function SearchField({onChange,label='搜索',placeholder='搜索当前范围',...props}:{value:string;onChange(value:string):void;placeholder?:string;label?:string}) {
  return <SharedSearch {...props} label={label} placeholder={placeholder} onValueChange={onChange} icon={<Search/>}/>;
}
export function RelationLink({icon:Icon=Layers,label,meta,onClick}:{icon?:typeof Layers;label:string;meta:string;onClick():void}) {
  return <SharedRelation title={label} description={meta} icon={<Icon/>} trailing={<ChevronRight/>} onClick={onClick}/>;
}
export function EmptyResult({clear}:{clear():void}) {
  return <Empty className="empty-result" icon={<Search/>} title="没有匹配的结果" actions={<Button onClick={clear}>清除筛选</Button>}>试试其他关键词，或清除当前条件。</Empty>;
}
