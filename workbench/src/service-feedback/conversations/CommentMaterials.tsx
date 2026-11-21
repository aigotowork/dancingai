/** @aiPurpose Keep attachment bytes and selected retained Context references with one independent comment draft. */
import {useState} from 'react';
import type {FeedbackContextLink} from '@dancingai/api/feedback';
import {Button, Field, Input, Select} from '@dancingai/ui';
import type {ServiceAdmission} from '../admission';
import {useServiceRead} from '../use-service-read';
import type {CommentDraft} from './drafts';
import {filesToDrafts} from './attachment-drafts';

type Props = {admission: ServiceAdmission; spaceId: string; comment: CommentDraft; blocked: boolean; canUpload: boolean; update(change: Partial<CommentDraft>): void};

/** @aiPurpose Select original materials without inferring associations from names. @aiUsage update targets the captured comment identity even when selection changes during a file read. */
export function CommentMaterials({admission, spaceId, comment, blocked, canUpload, update}: Props) {
  const [error, setError] = useState('');
  const {value: contexts, error: contextError} = useServiceRead(`${admission.generation}:${spaceId}`, () => admission.client.listContexts({spaceId, limit:100}));
  function files(files: File[]) {
    if (blocked || !canUpload || !files.length) return;
    setError('');
    if (comment.attachments.length + files.length > 16 || files.some(file => file.size > 8 * 1024 * 1024)) {setError('每条评论最多16个附件，每个附件最多8 MiB。'); return;}
    try {
      update({attachments:[...comment.attachments, ...filesToDrafts(files)]});
    } catch (error) {setError(String(error));}
  }
  function addContext(resource: string) {
    const reference = contexts?.items.find(item => item.resourceAddress === resource);
    if (!reference || comment.contextRefs.some(item => item.reference.resourceAddress === resource)) return;
    const markerId = Math.max(0, ...comment.contextRefs.map(item => item.markerId)) + 1;
    const link: FeedbackContextLink = {markerId, reference};
    update({contextRefs:[...comment.contextRefs, link]});
  }
  return <details className="conversation-comment-materials"><summary>目标与材料 · {comment.attachments.length + comment.contextRefs.length}</summary>
    <Field label="此评论的页面地址（可选）">{props => <Input {...props} type="url" value={comment.target} disabled={blocked} onChange={event => update({target:event.target.value})}/>}</Field>
    <Field label="此评论的附件">{props => <Input {...props} type="file" multiple disabled={blocked || !canUpload} onChange={event => {files(Array.from(event.target.files ?? [])); event.target.value='';}}/>}</Field>
    <ul>{comment.attachments.map(item => <li key={item.requestId}><span>{item.name}</span><Button variant="quiet" disabled={blocked} aria-label={`移除附件 ${item.name}`} onClick={() => update({attachments:comment.attachments.filter(file => file.requestId !== item.requestId)})}>移除</Button></li>)}</ul>
    <Field label="添加已保存的 Context">{props => <Select {...props} value="" disabled={blocked} onChange={event => addContext(event.target.value)}><option value="">选择材料</option>{contexts?.items.map(item => <option key={item.resourceAddress} value={item.resourceAddress} disabled={comment.contextRefs.some(link => link.reference.resourceAddress === item.resourceAddress)}>{item.summary.label ?? item.resourceAddress}</option>)}</Select>}</Field>
    <ul>{comment.contextRefs.map(item => <li key={item.markerId}><span>#{item.markerId} · {item.reference.summary.label ?? item.reference.resourceAddress}</span><Button variant="quiet" disabled={blocked} aria-label={`移除 Context ${item.markerId}`} onClick={() => update({contextRefs:comment.contextRefs.filter(link => link.markerId !== item.markerId)})}>移除</Button></li>)}</ul>
    {(contextError || contexts && !contexts.complete) && <p className="service-read-note">{contextError ?? 'Context 目录未完整载入。'}</p>}
    {error && <p role="alert">{error}</p>}
  </details>;
}
