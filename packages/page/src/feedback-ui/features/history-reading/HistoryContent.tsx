/** @aiPurpose Present original historical records with fixed item selection and separately requested evidence. */
import type {FeedbackHistoryClient, FeedbackHistorySource} from '@dancingai/api/feedback-history';
import type {HistoryRecord} from '@dancingai/feedback/history-reading';
import type {EvidenceRef} from '@dancingai/feedback/history-model';
import {Button, Notice} from '@dancingai/ui';
/** @aiPurpose Preserve fixed bodies, replies and decision descriptions without inferring current state. @aiUsage Annotation evidence first resolves its immutable original evidence revision; auxiliary evidence never borrows the annotation target revision. */
export function HistoryContent({record, client, source, evidence, selectedItem}: {record: HistoryRecord; client: FeedbackHistoryClient; source: FeedbackHistorySource; evidence(ref: EvidenceRef): void; selectedItem?: string}) {
  const value = record.value;
  if ('packet' in value && selectedItem && !value.packet.itemIds.some(id => id === selectedItem)) return <Notice title="原固定条目不在此资料中" tone="warning"><p>{selectedItem}</p></Notice>;
  if ('packet' in value) return <><h4>固定条目</h4>{value.packet.itemIds.filter(itemId => !selectedItem || selectedItem === itemId).map(itemId => {const item = value.items.find(item => item.itemId === itemId); return <section key={itemId}><h5>{itemId}</h5>{item ? <><p>{item.annotation.body.text}</p><p>原正文版本 {item.annotation.version} · 原目标 {item.target.resourceId}</p>{item.thread.map(message => <blockquote key={message.messageId}>{message.text}</blockquote>)}{item.evidence.map(ref => <Button key={ref.evidenceId} onClick={() => evidence(ref)}>读取原证据 {ref.evidenceId}</Button>)}</> : <p role="status">原固定槽缺少条目</p>}{value.packet.gaps?.filter(gap => gap.itemId === itemId).map((gap, index) => <p key={index}>{gap.description}</p>)}</section>;})}</>;
  if ('body' in value) return <><p>{value.body.text}</p><p>原目标版本：{value.target.revisionId}</p>{value.evidenceIds.map(evidenceId => <OriginalEvidence key={evidenceId} client={client} source={source} evidenceId={evidenceId} evidence={evidence}/>)}</>;
  if ('messages' in value) return <>{value.messages.map(message => <blockquote key={message.messageId}><p>{message.text}</p><p>{message.author.actorId} · {message.createdAt}</p></blockquote>)}</>;
  if ('outcome' in value) return <><p>{value.outcome === 'verified' ? '已由原决定者确认' : '原决定重新打开问题'}</p><p>{value.summary}</p><p>{value.actor.actorId} · {value.createdAt}</p>{value.evidenceIds.map(evidenceId => <OriginalEvidence key={evidenceId} client={client} source={source} evidenceId={evidenceId} evidence={evidence}/>)}</>;
  if ('title' in value) return <><p>{value.title}</p><p>{value.status} · 原成员 {value.annotationIds.length}</p></>;
  return <p>原身份与记录内容可在下方展开阅读。</p>;
}
import {useState} from 'react';
function OriginalEvidence({client, source, evidenceId, evidence}: {client: FeedbackHistoryClient; source: FeedbackHistorySource; evidenceId: EvidenceRef['evidenceId']; evidence(ref: EvidenceRef): void}) {
  const [error, setError] = useState('');
  async function open() {try {const read = await client.read(source, {kind: 'evidence', id: evidenceId, version: 1}); if (read.status !== 'available') {setError(read.description); return;} evidence({evidenceId, revisionId: read.value.value.revisionId});} catch (error) {setError(String(error));}}
  return <><Button onClick={() => {void open();}}>读取原证据 {evidenceId}</Button>{error && <p role="alert">{error}</p>}</>;
}
