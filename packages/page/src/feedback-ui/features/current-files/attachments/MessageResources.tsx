/** @aiPurpose Read canonical message resources and own finite append/detach interactions. */
import {createCompactId} from '@dancingai/ui/dom';
import type {CurrentFilesClient} from '../client-contract.js';
import {useEffect, useState} from 'react';
import type {LocalFeedbackRoot} from '@dancingai/api/local-feedback';
import {Button} from '../presentation.js';
import {ResourcePreview} from './ResourcePreview.js';
import {ResourceMessageComposer} from './ResourceMessageComposer.js';
import {AttachmentJournal} from './AttachmentJournal.js';
import {attachmentAttemptKey, type AttachmentAttempt} from './recovery.js';
import {useAttachmentJournal} from './use-journal.js';
type LinksResult = Awaited<ReturnType<CurrentFilesClient['resources']>>;
type Link = Extract<LinksResult, {ok: true}>['value']['items'][number];

/** @aiPurpose Discover Annotation.resources or Response.outputs, independently of page metadata. @aiUsage Mount per exact message and grant; refresh removes old previews and every byte read rechecks the current relation. */
export function MessageResources({client, root, address, refresh, onChanged, resourceOnly = false}: {client: CurrentFilesClient; root: LocalFeedbackRoot; address: string; refresh: number; onChanged: () => void; resourceOnly?: boolean}) {
  const [links, setLinks] = useState<LinksResult>(), [error, setError] = useState('');
  const journal = useAttachmentJournal(attachmentAttemptKey(root.workspace, address, 'detach'));
  useEffect(() => {
    let active = true; setLinks(undefined); setError('');
    void client.resources({address}).then(value => {if (active) setLinks(value);}).catch(cause => {if (active) setError(String(cause.message ?? cause));});
    return () => {active = false;};
  }, [client, address, refresh]);
  async function detach(resource: string) {
    if (!client.detachResource || !client.binding.writable || !root.writable || !journal.begin()) return;
    const input = {requestId: createCompactId(), address, resource};
    const attempt: AttachmentAttempt = {requestId: input.requestId, operation: 'detach', state: 'unknown', input, resource};
    try {
      journal.retain(attempt);
      const result = await client.detachResource(input);
      journal.retain({...attempt, state: result.state, ...(result.state === 'refused' ? {message: result.message} : {})});
      if (journal.alive.current && result.state === 'saved') onChanged();
    } catch (cause) {if (journal.alive.current) setError(String(cause instanceof Error ? cause.message : cause));}
    finally {journal.finish();}
  }
  const writable = root.writable && client.binding.writable;
  return <section className="message-resources" aria-label={`消息附件 ${address}`}>
    <h3>消息附件</h3>
    {resourceOnly && <p>这条消息没有文字，必须保留至少一份附件；最后一份引用不能解除。</p>}
    {error ? <p role="alert">资源读取失败：{error}</p> : !links ? <p role="status">正在读取消息的资源关系…</p> : !links.ok ? <p role="alert">资源关系不可读：{links.error.code} · {links.error.message}</p> : <>
      <p>{links.value.complete ? '本次资源描述已读取' : '部分资源描述不可读'} · {links.value.items.length} 处引用。文件字节需要单独读取核对。</p>
      <div className="message-resource-list">{links.value.items.map((link, index) => <ResourceCard key={`${refresh}/${index}/${link.address ?? link.ref}`} link={link} client={client} owner={address} canDetach={writable && !!client.detachResource && !journal.blocked} detach={detach}/>)}</div>
      {!links.value.items.length && <p>这条消息尚未关联资源。</p>}
    </>}
    {journal.error && <p role="alert">{journal.error}</p>}
    <AttachmentJournal attempts={journal.attempts} busy={journal.busy} onInspect={onChanged} onClear={journal.clear}/>
    {writable && <details><summary>给这条消息追加附件</summary><ResourceMessageComposer client={client} root={root} attachTo={address} onChanged={onChanged}/></details>}
  </section>;
}

function ResourceCard({client, owner, link, canDetach, detach}: {client: CurrentFilesClient; owner: string; link: Link; canDetach: boolean; detach: (resource: string) => void}) {
  const [content, setContent] = useState<Awaited<ReturnType<CurrentFilesClient['readResource']>>>(), [error, setError] = useState('');
  const [requested, setRequested] = useState(false), [confirming, setConfirming] = useState(false);
  const resource = link.resource, metadata = resource?.record.metadata;
  const name = metadata?.name ?? metadata?.description ?? link.address ?? link.ref;
  useEffect(() => {
    if (!requested || !link.address || !resource) return;
    let active = true; setContent(undefined); setError('');
    void client.readResource({address: owner, resource: link.address}).then(value => {if (active) setContent(value);}).catch(cause => {if (active) setError(String(cause.message ?? cause));});
    return () => {active = false;};
  }, [client, owner, link.address, resource, requested]);
  return <article className="message-resource-card" data-resource={link.address ?? link.ref}>
    <h4>{name}</h4>
    <p className="file-location">Resource：{link.address ?? link.ref}</p>
    {link.error && <p role="alert">资源描述不可用：{link.error.code} · {link.error.message}</p>}
    {metadata && <dl><dt>类型</dt><dd>{metadata.mediaType ?? '未声明'}</dd><dt>长度</dt><dd>{metadata.byteLength === undefined ? '未声明' : `${metadata.byteLength} 字节`}</dd><dt>摘要</dt><dd>{metadata.digest ?? '未声明'}</dd></dl>}
    {resource?.location.kind === 'file' && <p className="file-location">文件：{resource.location.file}</p>}
    {resource?.location.kind === 'blob' && <p>已保存附件：{resource.location.key}</p>}
    {resource?.location.kind === 'uri' && <p>外部引用（未下载）：{resource.location.uri}</p>}
    {resource && !requested && <Button type="button" variant="outline" onClick={() => setRequested(true)}>读取附件：{name}</Button>}
    {requested && !content && !error && <p role="status">正在读取附件字节…</p>}
    {error && <p role="alert">附件读取失败：{error}</p>}
    {content && (!content.ok ? <p role="alert">附件当前不可读：{content.error.code} · {content.error.message}</p> : content.value.state === 'external' ? <p>此资源保留外部地址，没有取得或下载其内容：{content.value.uri}</p> : <>
      <ResourcePreview name={name} mediaType={metadata?.mediaType ?? 'application/octet-stream'} base64={content.value.base64}/>
      <p>实际读取 {content.value.byteLength} 字节 · 长度{content.value.verification.byteLength ? '已核对' : '未声明'} · 摘要{content.value.verification.digest ? '已核对' : '未声明'}</p>
    </>)}
    {link.address && client.detachResource && <div className="file-actions">{!confirming ? <Button type="button" variant="outline" disabled={!canDetach} onClick={() => setConfirming(true)}>解除此处引用：{name}</Button> : <><p>仅移除此消息对该 Resource 的引用，其他引用和共享文件保留。</p><Button type="button" variant="outline" disabled={!canDetach} onClick={() => void detach(link.address!)}>确认解除引用</Button><Button type="button" variant="outline" onClick={() => setConfirming(false)}>取消解除</Button></>}</div>}
  </article>;
}
