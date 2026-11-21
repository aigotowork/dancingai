/** @aiPurpose Compose public current-file features with host navigation and the shared governance layout. */
import {useEffect, useId, useRef, useState} from 'react';
import {CurrentFilesProvider, FileDiscussion, ResourceMessageComposer, type CurrentFilesButtonProps} from '@dancingai/inspection-page/feedback-ui';
import type {CurrentQueryResponse, CurrentRecordSummary} from '@dancingai/feedback/service';
import type {CurrentRecord} from '@dancingai/feedback/model';
import {createFileFeedbackReadRecipe} from '@dancingai/cli/current-files';
import {Button, Disclosure, Notice, ObjectHeader, PathText, SelectField, TextField, WorkspaceFrame, type WorkspacePane} from '../../design-system/index.js';
import type {FeedbackSelection, FeedbackWorkspaceProps} from './contracts.js';
import {feedbackModule} from './location.js';
import {FeedbackRecords} from './FeedbackRecords.js';
import {FeedbackStatus, feedbackExcerpt} from './presentation.js';
import './feedback.css';

function DomainButton({variant, ...props}: CurrentFilesButtonProps) {return <Button {...props} variant={variant === 'outline' ? 'secondary' : 'primary'}/>;}

/** @aiPurpose Mount one admitted directory without retaining a second copy of comment state. @aiUsage Host revokes the old client and changes admissionKey on scope replacement; recovery survives unmount through its original owner. */
export function FeedbackWorkspace(props: FeedbackWorkspaceProps) {
  const location = feedbackModule.codec.decode(props.selection);
  if (location.kind !== 'valid') return <Notice tone="danger" title={location.message}/>;
  if (props.client.binding.rootId !== props.root.rootId || props.client.binding.directory !== props.selection.directory) return <Notice tone="danger" title="所选目录尚未获得对应读取资格"/>;
  return <CurrentFilesProvider recovery={props.recovery} button={DomainButton}><Workspace key={`${props.admissionKey}/${props.client.binding.bindingId}/${props.root.workspace}`} {...props}/></CurrentFilesProvider>;
}

function Workspace({client, root, selection, onSelect, href, related, returnAction}: FeedbackWorkspaceProps) {
  const [refresh, setRefresh] = useState(0), force = useRef(false);
  const [records, setRecords] = useState<CurrentQueryResponse<CurrentRecordSummary>>(), [ancestors, setAncestors] = useState<CurrentQueryResponse<CurrentRecordSummary>>();
  const [error, setError] = useState(''), [pane, setPane] = useState<WorkspacePane>(selection.address ? 'main' : 'list');
  const [relatedOpen, setRelatedOpen] = useState(!!related), [composing, setComposing] = useState(false), [query, setQuery] = useState('');
  const composerId = useId(), composer = useRef<HTMLElement>(null), createButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {setPane(selection.address ? 'main' : 'list');}, [selection.address]);
  useEffect(() => {if (composing) composer.current?.querySelector<HTMLTextAreaElement>('textarea')?.focus();}, [composing]);
  useEffect(() => {setQuery('');}, [selection.mode, selection.target]);
  useEffect(() => {
    let current = true; setRecords(undefined); setAncestors(undefined); setError('');
    const options = force.current ? {refresh: 'force' as const} : {}; force.current = false;
    const pending = selection.mode === 'target' ? client.target({file: selection.target!, includeAncestors: true, limit: 200, ...options}) : client.list({scope: selection.mode === 'direct' ? 'directory' : 'subtree', limit: 200, ...(selection.mode === 'subtree' ? options : {})});
    void pending.then(value => {
      if (!current) return;
      if (selection.mode !== 'target' || 'error' in value) setRecords(value);
      else {setRecords({...value, items: value.items.filter(item => item.applicability === 'direct')}); setAncestors({...value, items: value.items.filter(item => item.applicability === 'scope')});}
    }).catch(cause => {if (current) setError(String(cause instanceof Error ? cause.message : cause));});
    return () => {current = false;};
  }, [client, selection.mode, selection.target, refresh]);
  const title = selection.mode === 'target' ? '针对所选文件' : '意见列表';
  const scope = selection.mode === 'target' ? `针对 ${selection.target}` : selection.mode === 'subtree' ? '目录及子目录' : '当前目录';
  const writable = root.writable && client.binding.writable;
  const changed = () => setRefresh(value => value + 1);
  const openDiscussion = (address: string) => {setComposing(false); setPane('main'); onSelect({...selection, address});};
  const closeComposer = () => {setComposing(false); setPane(selection.address ? 'main' : 'list'); createButton.current?.focus();};
  const links = {selected: selection.address, query, href: (address: string) => href?.({...selection, address}) ?? '#', onSelect: openDiscussion};
  const list = <>
    <div className="gw-feedback-list-tools">
      <div className="gw-feedback-scope"><strong>{scope}</strong><PathText>{selection.directory}</PathText></div>
      <Disclosure label="调整读取范围">
        <QueryForm key={`${selection.directory}/${selection.mode}/${selection.target ?? ''}`} selection={selection} onSelect={onSelect}/>
        <p>路径基准：<PathText>{root.workspace}</PathText></p>
        {selection.mode !== 'direct' && <Button onClick={() => {force.current = true; changed();}}>刷新列表索引</Button>}
      </Disclosure>
      <TextField label="筛选已加载的意见" placeholder="摘要、作者或原地址" type="search" value={query} onChange={event => setQuery(event.target.value)}/>
    </div>
    {error ? <Notice tone="danger" title="意见查询失败" announcement="assertive">{error}</Notice> : !records ? <p role="status">正在读取意见…</p> : <FeedbackRecords value={records} title={title} {...links}/>}
    {ancestors && <FeedbackRecords value={ancestors} title="祖先目录的整体意见" {...links}/>}
  </>;
  const detail = <>
    {writable && <section className="gw-feedback-composer" id={composerId} ref={composer} aria-label="新建文件意见" hidden={!composing}>
      <div className="gw-feedback-detail-heading"><h2>新建意见</h2><Button variant="quiet" onClick={closeComposer}>{selection.address ? '返回讨论' : '返回列表'}</Button></div>
      <p className="gw-feedback-hint">保存到 {selection.directory}，可填写文字或添加附件。</p>
      <ResourceMessageComposer client={client} root={root} onChanged={address => {changed(); if (address) {onSelect({...selection, address}); setPane('main');}}}/>
    </section>}
    <div className="gw-feedback-discussion" hidden={composing}>
      {selection.address ? <FileDiscussion key={selection.address} client={client} root={root} address={selection.address} refresh={refresh} onChanged={changed} layout="discussion"
        renderHeader={value => <DiscussionHeader {...value} workspace={root.workspace}/>}/>
        : <div className="gw-feedback-empty-detail"><h2>选择一条意见，继续讨论</h2><p>从列表打开正文、回复与附件。{writable ? '也可以新建意见。' : '当前范围仅供读取。'}</p></div>}
    </div>
  </>;
  return <div className="gw-feedback current-files">
    <ObjectHeader title="文件意见" description={<>{root.label} · {scope}{!writable && ' · 只读'}</>} back={returnAction && {label: returnAction.label, onClick: returnAction.run}}
      actions={<><Button onClick={changed}>刷新当前文件</Button>{writable && <Button ref={createButton} variant="primary" aria-expanded={composing} aria-controls={composerId} onClick={() => {setComposing(true); setPane('main');}}>新建意见</Button>}</>}/>
    <WorkspaceFrame list={list} listLabel="意见列表" main={detail} mainLabel={composing ? '新建意见' : '正文与讨论'} related={related}
      relatedLabel="材料关系" activePane={pane} onActivePaneChange={setPane} relatedOpen={relatedOpen} onRelatedOpenChange={setRelatedOpen}/>
  </div>;
}

function DiscussionHeader({address, record, workspace}: {address: string; record?: CurrentRecord; workspace: string}) {
  const metadata = record?.metadata;
  const text = metadata?.description || record?.content.split(/\r?\n/).find(line => line.trim());
  const title = text ? feedbackExcerpt(text, 100) : record ? '意见与附件' : '文件讨论';
  return <header className="gw-feedback-discussion-header">
    <div className="gw-feedback-detail-heading"><h2 title={text || title}>{title}</h2>{metadata?.schema === 'feedback-annotation' && <FeedbackStatus value={metadata.status}/>}</div>
    <Disclosure label="原位置与读取命令">
      <p>保存位置：<PathText>{address}</PathText></p>
      {metadata?.schema === 'feedback-annotation' && <><p>原状态：{metadata.status}</p><p>针对：<PathText>{metadata.target.ref}</PathText>（{metadata.target.kind}，{metadata.target.ref.startsWith('./') || metadata.target.ref.startsWith('../') ? '相对保存文件' : '相对路径基准'}）</p></>}
      <p>交给 Agent 读取原意见</p><pre>{createFileFeedbackReadRecipe({workspace, address}).command}</pre>
    </Disclosure>
  </header>;
}

function QueryForm({selection, onSelect}: {selection: FeedbackSelection; onSelect(value: FeedbackSelection): void}) {
  const [mode, setMode] = useState(selection.mode), [directory, setDirectory] = useState(selection.directory), [target, setTarget] = useState(selection.target ?? '');
  return <form className="gw-feedback-query" onSubmit={event => {event.preventDefault(); onSelect({directory: directory.trim() || '.', mode, ...(mode === 'target' ? {target: target.trim()} : {})});}}>
    <SelectField label="读取方式" value={mode} onChange={event => setMode(event.target.value as FeedbackSelection['mode'])}><option value="direct">目录直属</option><option value="subtree">目录及子树</option><option value="target">针对源文件</option></SelectField>
    <TextField label="目录（相对路径基准）" value={directory} onChange={event => setDirectory(event.target.value)} required/>
    {mode === 'target' && <TextField label="源文件（相对路径基准）" value={target} onChange={event => setTarget(event.target.value)} required/>}<Button type="submit">读取所选范围</Button>
  </form>;
}
