/** Local overview names the same task regions without inventing a cross-source population query. */
import {Fact,StatusIndicator,RelationLink,Notice} from '@dancingai/ui';
import {FolderOpen} from 'lucide-react';
import {OverviewLayout,WorkPath} from '../../../../../src/experience/Overview';
import {ProductPage,ProductPanel} from '../../../../../src/experience/ProductPage';
import type {HostConfiguration} from '../../files/composition/configuration';
export type LocalSession={instanceId:string;current:boolean;sourceFiles:boolean;history:boolean;recovery:boolean};
export function LocalOverview({session,configuration}:{session:LocalSession;configuration:HostConfiguration}){
 const metrics=[{label:'明确文件来源',value:String(configuration.sources.length),href:'/files'},{label:'当前反馈',value:session.current?'已配置':'未配置',href:'/feedback'},{label:'关闭历史副本',value:session.history?'已配置':'未配置',href:'/history'},{label:'原操作来源',value:session.recovery?'已配置':'未配置',href:'/recovery'}].map(item=><ProductPanel key={item.href} title={item.label}><strong className="product-stat-value local-capability-value">{item.value}</strong><RelationLink href={item.href} title="打开工作区"/></ProductPanel>);
 const attention=<ProductPanel title="继续文件工作" data-ui-block="overview-attention" meta={`${configuration.sources.length}个配置来源`}>{configuration.sources.map(source=><RelationLink key={source.id} href={'/files?'+new URLSearchParams({source:source.id})} title={source.label} description={source.writable?'阅读文本 · 原版本条件保存':'只读参考 · 不可保存'} icon={<FolderOpen size={18}/>}/>)}<RelationLink href="/feedback" title="继续反馈处理" description="选择原来源与反馈"/></ProductPanel>;
 const path=<WorkPath steps={[{title:'选择文件',href:'/files',description:'明确Source与原路径'},{title:'阅读原文',href:'/files',description:'原文本与版本'},{title:'评审反馈',href:'/feedback',description:'原要求与人的核对'},{title:'固定交接',href:'/reviews',description:'明确成员与当时内容'}]}/>;
 return <ProductPage title="工作总览" description="从已配置来源继续阅读、评审与原操作核对。"><OverviewLayout metrics={metrics} attention={attention} path={path} connection={<LocalOverviewConnection session={session} configuration={configuration}/>} retained={<LocalOverviewRetained session={session}/>}/></ProductPage>;
}
function LocalOverviewConnection({session,configuration}:{session:LocalSession;configuration:HostConfiguration}){
 return <ProductPanel title="连接状态" data-ui-block="overview-connection" meta={<StatusIndicator label="本地主机已连接" tone="success"/>}><dl className="product-overview-connection"><Fact label="主机">{configuration.label??'本地工作台'}</Fact><Fact label="文件来源">{configuration.sources.map(source=>`${source.label} · ${source.writable?'可写候选':'只读'}`).join(' / ')||'未配置'}</Fact><Fact label="当前反馈">{session.current?'已配置 · 待原root准入':'未配置'}</Fact><Fact label="Native项目">当前本地profile未提供</Fact></dl><RelationLink href="/connections" title="核对连接与权限"/></ProductPanel>;
}
function LocalOverviewRetained({session}:{session:LocalSession}){
 return <ProductPanel title="最近留存" data-ui-block="overview-retained" meta="明确原来源后读取"><Notice title={session.history?'尚未读取原历史列表':'未配置历史来源'}>不推断最新记录。原来源、副本及版本须分别明确选择。</Notice><RelationLink href="/history" title="打开原历史入口"/><RelationLink href="/recovery" title="原输入与原回执" description="不重发未知操作"/></ProductPanel>;
}
