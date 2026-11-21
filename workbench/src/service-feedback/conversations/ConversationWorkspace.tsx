/** @aiPurpose Bind authoritative ordered membership and progress to the existing per-Annotation reader and handling workflow. */
import {useEffect, useRef, type ReactNode} from 'react';
import {Button, Field, Select, Notice} from '@dancingai/ui';
import {RefreshCw} from 'lucide-react';
import type {ServiceAdmission} from '../admission';
import {serviceHref, type ServiceLocation} from '../navigation';
import {useServiceRead} from '../use-service-read';
import {FeedbackDetail} from '../FeedbackDetail';
import type {ConversationHeaderViewProps} from '../feedback/feedback-view.contract';
import {FeedbackCreate} from '../FeedbackCreate';
import {FeedbackFilters} from '../FeedbackList';
import {ResourceLayout} from '../layouts/ResourceLayout';
import {feedbackTitle, feedbackStatusLabel} from '@dancingai/inspection-page/feedback-ui';

type Props = {admission: ServiceAdmission; location: ServiceLocation; collection: ReactNode; revision: number; onChanged(): void};

/** @aiPurpose Keep group navigation distinct from comment identity and drafts. @aiUsage Key by admission, space and conversation; each selected Annotation is still read through readFeedback. */
export function ConversationWorkspace({admission, location, collection, revision, onChanged}: Props) {
  const {value, error, refresh} = useServiceRead(`${admission.generation}:${location.spaceId}:${location.conversationId}`, () => admission.client.readConversation({spaceId:location.spaceId,conversationId:location.conversationId}), true);
  const previous = useRef(revision);
  useEffect(() => {if (previous.current !== revision) {previous.current = revision; refresh();}}, [revision]);
  const conversation = value?.ok ? value.value : undefined;
  const members = conversation && !('error' in conversation.members) ? [...conversation.members.items].sort((a,b) => a.position - b.position) : [];
  const valid = members.filter(item => item.read.state === 'valid' && item.read.record.metadata.schema === 'feedback-annotation');
  const first = valid[0]?.read, selectedId = location.feedbackId || (first?.state === 'valid' ? first.record.address : '');
  const selected = valid.some(item => item.read.state === 'valid' && item.read.record.address === selectedId);
  const header = conversation && <ConversationHeader value={conversation} selectedFeedbackId={selectedId} refresh={refresh} select={feedbackId=>{window.location.hash=serviceHref(location,{feedbackId});}} append={<FeedbackCreate location={{...location,feedbackId:selectedId}} conversationId={location.conversationId} onChanged={onChanged}/>}/>;
  if (!conversation || !selected) return <ResourceLayout collection={collection} toolbar={<FeedbackFilters location={location} onChanged={onChanged}/>} detail={<div className="conversation-unavailable">{header}{error || value && !value.ok ? <Notice title="会话读取失败" tone="warning">{error ?? (value && !value.ok ? value.error.message : '')}</Notice> : !conversation ? <p role="status">正在读取会话…</p> : <Notice title={location.feedbackId ? '所选评论未在本次成员读取中确认' : '暂无可读取的评论'}>已保留原评论地址；可以从成员中选择已确认的评论。</Notice>}</div>}/>;
  return <FeedbackDetail key={`${admission.generation}:${location.spaceId}:${selectedId}`} admission={admission} location={{...location,feedbackId:selectedId}} collection={collection} conversation={header} onChanged={onChanged}/>;
}

export function ConversationHeader({value,selectedFeedbackId,select,refresh,append}:ConversationHeaderViewProps) {
  const members = !('error' in value.members) ? [...value.members.items].sort((a,b) => a.position - b.position) : [];
  const title = feedbackTitle({address:value.review.address,title:typeof value.review.metadata.title === 'string' ? value.review.metadata.title : undefined,content:value.review.content});
  const progress = value.progress;
  return <section data-ui-block="feedback-conversation" className="conversation-subject-header" aria-label="当前会话">
    <div className="conversation-heading"><h3>{title}</h3>{append}<Button variant="quiet" onClick={refresh} aria-label="刷新当前会话" title="刷新当前会话"><RefreshCw size={14} aria-hidden="true"/></Button></div>
    <div className="conversation-progress" aria-label="会话成员处理进度"><span>待处理 {progress.open}</span><span>待审查 {progress.addressed}</span><span>已解决 {progress.resolved}</span><span>已关闭 {progress.closed}</span>{progress.unclassified > 0 && <span>自定义状态 {progress.unclassified}</span>}{progress.unavailable > 0 && <span>不可用 {progress.unavailable}</span>}</div>
    <Field label="会话内评论">{props => <Select {...props} value={selectedFeedbackId} onChange={event=>select(event.target.value)}><option value="" disabled>选择独立评论</option>{members.map(item => {
      const record = item.read.state === 'valid' ? item.read.record : undefined, annotation = record?.metadata.schema === 'feedback-annotation';
      const title = record ? feedbackTitle({address:record.address,title:typeof record.metadata.title === 'string' ? record.metadata.title : undefined,content:record.content}) : item.ref;
      return <option key={`${item.position}:${item.ref}`} value={annotation ? record!.address : item.ref} disabled={!annotation}>{item.position + 1}. {title} · {annotation ? feedbackStatusLabel(typeof record!.metadata.status === 'string' ? record!.metadata.status : undefined) : item.read.state}</option>;
    })}</Select>}</Field>
    {'error' in value.members ? <p role="alert">{value.members.error.message}</p> : !value.members.coverage.complete && <p className="service-read-note">会话成员未完整载入。</p>}
  </section>;
}
