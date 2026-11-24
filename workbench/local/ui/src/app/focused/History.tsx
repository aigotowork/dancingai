/** @aiPurpose Adapt focused path routes into the public history workspace's complete original locator. */
import {useEffect, useMemo, useState,useRef} from 'react';
import {localHref, useLocalLocation} from './local-navigation';
import {openFeedbackHistoryClient} from '@dancingai/api/feedback-history';
import type {FeedbackHistoryClient} from '@dancingai/api/feedback-history';
import {FeedbackHistoryWorkspace} from '@dancingai/inspection-page/feedback-ui/history-reading';
import type {FeedbackHistoryRegions,FeedbackHistoryRecordRegions} from '@dancingai/inspection-page/feedback-ui/history-reading';
import {Notice,ListDetail,Panel,PanelBody,Button,ObjectHeader,ReaderSurface,CollectionRow,StatusIndicator} from '@dancingai/ui';
import {ProductPanel} from '../../../../../src/experience/ProductPage';
import {focusedHistoryHref, focusedHistoryLocator} from './history-routes';
/** @aiPurpose Bind one advertised history session and preserve original path identity. @aiUsage Host owns routing; common UI owns source/version presentation. Missing configuration remains visible. */
export function History() {
  const {pathname, search} = useLocalLocation(), [client, setClient] = useState<FeedbackHistoryClient>(), [error, setError] = useState('');
  useEffect(() => {let active = true; void openFeedbackHistoryClient({origin: window.location.origin}).then(value => {if (active) setClient(value);}, error => {if (active) setError(String(error));}); return () => {active = false;};}, []);
  const locator = useMemo(() => {
    try {return focusedHistoryLocator(pathname.startsWith('/projects/') ? pathname : '/history', search);} catch {return undefined;}
  }, [pathname, search]);
  if (!locator) return <Notice title="原历史地址无效" tone="warning"/>;
  if (error) return <Notice title="原历史服务不可用" tone="warning"><p>{error}</p></Notice>;
  if (!client) return <p role="status">正在读取可用的原历史来源…</p>;
  return <FeedbackHistoryWorkspace client={client} locator={locator} href={value=>localHref(focusedHistoryHref(value))} renderRow={row=><CollectionRow {...row}/>} renderLayout={regions=><HistoryPresentation {...regions}/>} renderRecord={regions=><HistoryRecordBlock {...regions}/>} renderMaterial={({kind,content})=><ProductPanel title={kind==='evidence'?'原证据读取结果':'本轮原固定成员'}>{content}</ProductPanel>}/>;
}

/** Host-specific layout borrows reader regions without owning any history reads. */
function HistoryPresentation({title,description,navigation,provenance,collection,detail,selected}:FeedbackHistoryRegions){
 const [pane,setPane]=useState<'list'|'detail'>(selected?'detail':'list'),heading=useRef<HTMLHeadingElement>(null),directory=useRef<HTMLDivElement>(null);
 useEffect(()=>{setPane(selected?'detail':'list');if(selected)requestAnimationFrame(()=>heading.current?.focus());},[selected,title]);
 return <ListDetail variant="panels" activePane={pane} listLabel="原历史目录" detailLabel="明确原版本阅读" list={<Panel fit="container" title={selected?'原版本导航':'历史目录'}>{navigation&&<PanelBody><div className="product-history-navigation">{navigation}</div></PanelBody>}<div className="product-collection-rows" ref={directory}>{collection}</div><div className="product-collection-footer">明确source / snapshot / version</div></Panel>}
 detail={<Panel fit="container" title="原历史阅读" actions={<Button className="product-directory-button" variant="quiet" onClick={()=>{setPane('list');requestAnimationFrame(()=>directory.current?.querySelector<HTMLElement>('a,button')?.focus());}}>返回历史目录</Button>}><ObjectHeader variant="panel" headingRef={heading} title={title} description={description} status={<StatusIndicator label="只读原副本"/>}/><ReaderSurface label="原历史内容" footer={<><span>只读关闭副本 · 不重放操作</span>{provenance&&<details className="local-history-provenance"><summary>来源与副本身份</summary>{provenance}</details>}</>}><div className="product-history-detail">{detail}</div></ReaderSurface></Panel>}/>;
}

function HistoryRecordBlock({label,address,body,actions,identity,backHref}:FeedbackHistoryRecordRegions){
 return <div className="local-history-record"><ProductPanel title={label} meta={`原版本 ${address.version}`} actions={actions}><div className="local-history-summary">{body}</div><details className="local-history-original"><summary>完整原记录与身份</summary><p className="product-object-meta">{address.kind} · {address.id} · 原版本 {address.version}</p>{identity}</details></ProductPanel><div className="local-history-return"><CollectionRow href={backHref} title="返回此类历史" description="保留已选原来源与副本"/></div></div>;
}
