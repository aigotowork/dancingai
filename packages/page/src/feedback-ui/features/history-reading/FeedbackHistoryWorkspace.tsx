/** @aiPurpose Share explicit source selection and exact historical reads across independent Workbench hosts. */
import {Fragment,useEffect, useState} from 'react';
import type {HistoryAddress, HistoryKind, HistoryPage, HistoryRecord, HistoryResult, HistorySelection} from '@dancingai/feedback/history-reading';
import type {EvidenceRef} from '@dancingai/feedback/history-model';
import {Button, Notice} from '@dancingai/ui';
import type {FeedbackHistoryWorkspaceProps} from './contracts.js';
import {HistoryContent} from './HistoryContent.js';
import {HistoryMaterial, type HistoryExtra} from './HistoryMaterial.js';
import './history.css';
const labels: Record<HistoryKind, string> = {review: '评审轮次', packetBundle: '固定资料', annotation: '反馈正文历史', thread: '讨论历史', resolutionRecord: '人的决定', resource: '原资源', revision: '原版本', evidence: '原证据', sourceConnection: '原来源', resolution: '定位历史'};
/** @aiPurpose Present only the source/snapshot selected by the user, preserving old project deep links as constraints. @aiUsage Mount beneath the host's shared Surface; no router, Node provider, current-file fallback or mutation execution is created. */
export function FeedbackHistoryWorkspace(props: FeedbackHistoryWorkspaceProps) {
  const {client, locator, href} = props;
  const source = client.session.sources.find(item => item.sourceId === locator.sourceId && (!locator.projectId || item.project.projectId === locator.projectId) && (!locator.snapshotId || item.snapshotId === locator.snapshotId));
  if (!source) {
    const sources=client.session.sources.filter(item=>!locator.projectId||item.project.projectId===locator.projectId);
    const collection=<>{sources.map(item=>{const row={title:item.project.name,description:`${item.sourceId} · ${item.backend} · ${item.snapshotId}`,href:href({...locator,sourceId:item.sourceId,snapshotId:item.snapshotId})};return <Fragment key={item.sourceId}>{props.renderRow?.(row)??<p><a href={row.href}>{row.title} · {row.description}</a></p>}</Fragment>;})}{!sources.length&&<Notice title="没有选定此原项目的历史来源" tone="warning"/>}</>;
      const detail=<>{locator.sourceId&&<Notice title="原来源或副本身份当前不可用" tone="warning"><p>没有选择同名或较新的资料替代原来源。</p></Notice>}{locator.projectId&&<p>原项目：{locator.projectId}</p>}<Notice title="明确选择原历史资料">历史读取保留原版本、附件和人的决定。选择来源与副本后，再选择类别及明确版本。</Notice></>;
    return props.renderLayout?props.renderLayout({title:'历史来源',description:'明确选择原来源与副本',navigation:null,collection,detail,selected:false}):<section className="feedback-history"><h2>选择原历史资料</h2>{detail}{collection}</section>;
  }
  return <SelectedHistory key={JSON.stringify([client.session.instanceId, source.snapshotId, source.sourceId, locator])} {...props} source={source}/>;
}
function SelectedHistory({client, locator, href, source, renderLayout,renderRow,renderRecord,renderMaterial}: FeedbackHistoryWorkspaceProps & {source: HistorySelection}) {
  const [page, setPage] = useState<HistoryResult<HistoryPage>>(), [record, setRecord] = useState<HistoryResult<HistoryRecord>>(), [error, setError] = useState(''), [offset, setOffset] = useState(0), [extra, setExtra] = useState<HistoryExtra>();
  const kind = locator.kind ?? 'annotation', address = locator.id && locator.version ? {kind, id: locator.id, version: locator.version} : undefined;
  const selection = {sourceId: source.sourceId, snapshotId: source.snapshotId};
  const recordHref = (address: HistoryAddress) => href({...locator, ...selection, kind: address.kind, id: address.id, version: address.version});
  useEffect(() => {
    let active = true;
    const work = address ? client.read(selection, address).then(value => {if (active) setRecord(value);}) : client.list(selection, {kind, ...(locator.id ? {id: locator.id} : {}), ...(locator.annotationId ? {annotationId: locator.annotationId} : {}), ...(locator.resourceId ? {resourceId: locator.resourceId} : {}), ...(locator.workflow ? {workflow: locator.workflow} : {}), offset, limit: 100}).then(value => {if (active) setPage(value);});
    void work.catch(error => {if (active) setError(String(error));}); return () => {active = false;};
  }, [client, source.sourceId, source.snapshotId, locator, offset]);
  async function evidence(ref: EvidenceRef) {
    if (!address || !['annotation', 'packetBundle', 'resolutionRecord'].includes(address.kind)) return;
    try {setExtra({kind: 'evidence', result: await client.evidence(selection, {owner: address as HistoryAddress & {kind: 'annotation' | 'packetBundle' | 'resolutionRecord'}, ref})});} catch (error) {setError(String(error));}
  }
  const item = record?.status === 'available' ? record.value : undefined;
  const original = item?.value;
  const revision = original && 'target' in original ? original.target.revisionId : original && 'packet' in original && locator.itemId ? original.items.find(item => item.itemId === locator.itemId)?.target.revisionId : undefined;
  const review = original && 'packet' in original ? original.packet.reviewId : original && 'reviewId' in original ? original.reviewId : undefined;
  const resource = original && 'target' in original ? original.target.resourceId : original && 'resourceId' in original ? original.resourceId : undefined;
  const annotation = original && 'annotationId' in original ? original.annotationId : undefined;
  const workflow = original && 'workflow' in original ? original.workflow : undefined;
  const mismatch = Boolean(original && (locator.resourceId && resource !== locator.resourceId || locator.annotationId && annotation !== locator.annotationId || locator.workflow && workflow !== locator.workflow || locator.targetRevisionId && revision !== locator.targetRevisionId || locator.reviewId && review !== locator.reviewId));
  const navigation=<nav aria-label="历史资料类别">{(Object.keys(labels) as HistoryKind[]).map(value=><a key={value} aria-current={kind===value?'page':undefined} href={href({...selection,projectId:locator.projectId,kind:value})}>{labels[value]}</a>)}</nav>;
  const collection=<>{page?.status==='available'&&<><p>{labels[kind]} · 本来源共 {page.value.total} 个版本</p>{page.value.records.map(row=>{const link={title:row.address.id,description:`${labels[row.address.kind]} · 版本 ${row.address.version}`,href:recordHref(row.address)};return <Fragment key={JSON.stringify(row.address)}>{renderRow?.(link)??<p><a href={link.href}>{link.title} · {link.description}</a></p>}</Fragment>;})}{!page.value.records.length&&<Notice title="此类历史没有匹配记录"/>}{offset>0&&<Button onClick={()=>setOffset(Math.max(0,offset-100))}>上一页</Button>}{page.value.nextOffset!==null&&<Button onClick={()=>setOffset(page.value.nextOffset!)}>下一页</Button>}</>}{address&&<p><a href={href({...selection,projectId:locator.projectId,kind})}>返回此类历史目录</a></p>}{!address&&!page&&!error&&<p role="status">正在读取原目录…</p>}</>;
  const body=item&&!mismatch?<HistoryContent record={item} client={client} source={selection} evidence={evidence} selectedItem={locator.itemId}/>:null;
  const actions=item?.address.kind==='review'?<Button onClick={()=>{void client.review(selection,{...item.address,kind:'review'}).then(result=>setExtra({kind:'review',result}),error=>setError(String(error)));}}>读取本轮原固定成员</Button>:null;
  const identity=item?<pre>{JSON.stringify(item.value,null,2)}</pre>:null;
  const backHref=href({...selection,projectId:locator.projectId,kind});
  const recordContent=item&&!mismatch?(renderRecord?renderRecord({label:labels[item.address.kind],address:item.address,body,actions,identity,backHref}):<article><h3>{labels[item.address.kind]} · {item.address.id} · 版本 {item.address.version}</h3>{body}{actions}<details><summary>完整原记录与身份</summary>{identity}</details><a href={backHref}>返回此类历史</a></article>):null;
  const material=extra?<HistoryMaterial extra={extra} href={recordHref}/>:null;
  const detail=<>
    {locator.projectId&&(renderLayout?<p>原项目 {locator.projectId} · 原深链约束已保留</p>:<Notice title="原深链已保留" tone="info"><p>原项目与对象标识用于筛选；只有明确选择的版本可以读取。</p></Notice>)}
    {error&&<Notice title="原历史读取失败" tone="warning" role="alert">{error}</Notice>}{page?.status==='unavailable'&&<Notice title="历史列表不可读" tone="warning">{page.description}</Notice>}{record?.status==='unavailable'&&<Notice title="原版本不可读" tone="warning">{record.description}</Notice>}
    {mismatch&&<Notice tone="warning" title="原评审或目标版本不匹配"><p>所选记录不符合原深链的评审与目标版本，未读取其他记录代替。</p></Notice>}
    {recordContent}
    {address&&!record&&!error&&<p role="status">正在读取明确的原版本…</p>}{!address&&<Notice title="选择明确的原版本">目录中的每项保留自己的原身份和版本；不会自动读取最新版本。</Notice>}
    {extra&&<section aria-label="原材料读取结果">{renderMaterial?renderMaterial({kind:extra.kind,content:material}):material}</section>}
  </>;
  const heading=<header><h2>{source.project.name} · 原历史</h2><p>{source.sourceId} · {source.backend}</p><a href={href({...locator,sourceId:undefined,snapshotId:undefined})}>选择历史来源</a></header>;
  return renderLayout?renderLayout({title:source.project.name+' · 原历史',description:`${source.sourceId} · ${source.backend}`,provenance:<dl><dt>原来源</dt><dd>{source.sourceId}</dd><dt>原副本</dt><dd>{source.snapshotId}</dd><dt>原项目</dt><dd>{source.project.projectId}</dd></dl>,navigation:<><a href={href({...locator,sourceId:undefined,snapshotId:undefined})}>选择历史来源</a>{navigation}</>,collection,detail,selected:!!address}):<section className="feedback-history">{heading}{navigation}{collection}{detail}</section>;
}
