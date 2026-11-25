/** @aiPurpose Project canonical Feedback observations into the prototype-derived product without replacing Annotation, Review, Response, permissions or request state. */
import {feedbackSchemas, type FeedbackRecord, type FeedbackSubject, type FeedbackListResult, type FeedbackClient, type FeedbackConversationList, type FeedbackContextLink, type FeedbackTarget, type FeedbackAttachmentLink} from '@dancingai/api/feedback';
import {readCurrentHandling, currentDecisionActions} from '@dancingai/feedback/model/decisions';
import type {CurrentRecord} from '@dancingai/feedback/model';
import {feedbackTitle, feedbackStatusLabel} from '@dancingai/inspection-page/feedback-ui/model';
import type {ViewTone} from './workspace';

export type FeedbackStatusView = {value?: string; label: string; tone: ViewTone};
/** @aiPurpose Preserve custom statuses and separate ordinary status from human verification. @aiUsage This color/label projection never supplies domain actions or evidence of review. */
export function feedbackStatusView(value?: string): FeedbackStatusView {
  return {value, label: value === 'closed' ? '已关闭' : value === 'open' ? '待处理' : value === 'addressed' ? '已处理' : feedbackStatusLabel(value), tone: value === 'resolved' ? 'success' : value === 'addressed' ? 'warning' : 'neutral'};
}
type ConversationList = Exclude<FeedbackConversationList, {error: unknown}>;
export type FeedbackSummary = FeedbackListResult['items'][number] | ConversationList['items'][number];
export type FeedbackQueueItemView = {
  address: string; title: string; preview?: string; author?: string; createdAt?: string;
  status: FeedbackStatusView; target?: string; incomplete: boolean; source: FeedbackSummary;
};
/** @aiPurpose Show newest created feedback first without inventing update times. @aiUsage Sort a copy; equal or missing dates retain source order and invalid dates follow dated records. */
export function newestFeedbackFirst(items:FeedbackQueueItemView[]):FeedbackQueueItemView[] {
  const timestamp=(value?:string)=>{const time=value?Date.parse(value):NaN;return Number.isFinite(time)?time:-Infinity;};
  return [...items].sort((a,b)=>{const left=timestamp(a.createdAt),right=timestamp(b.createdAt);return left===right?0:left>right?-1:1;});
}
/** @aiPurpose Supply literal queue identity and observed fields at their actual collection grain. @aiUsage Conversation summaries remain Reviews; missing target/author/time is absent, not a sample fallback. */
export function feedbackQueueItem(source: FeedbackSummary, conversation?: ConversationValue): FeedbackQueueItemView {
  const member = conversation && [...('items' in conversation.members ? conversation.members.items : [])].sort((a,b)=>a.position-b.position).find(item=>item.read.state==='valid'&&item.read.record.metadata.schema==='feedback-annotation');
  const record = member?.read.state==='valid' ? member.read.record : undefined;
  const memberPreview = 'memberPreview' in source ? source.memberPreview?.text : undefined;
  const content = source.preview?.text?.trim() || memberPreview || record?.content;
  const title = source.title?.trim() || source.description?.trim() || source.preview?.text?.trim() || (typeof record?.metadata.title==='string'&&record.metadata.title.trim()) || content;
  return {source, address: source.address, title: title ? feedbackTitle({address: source.address, content: title}) : source.schema === 'feedback-review' ? '未命名会话' : '无文字反馈',
    preview: source.preview?.text, author: source.author, createdAt: source.created_at, status: feedbackStatusView(source.status), target: source.target?.ref ?? source.target?.address,
    incomplete: source.model !== 'supported' || source.omittedFields.length > 0};
}
export type FeedbackMaterialsView = {
  target?: FeedbackTarget; contexts: FeedbackContextLink[];
  invalidReferences: {position: number; message: string}[]; targetInvalid: boolean;
};
const object = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value);
/** @aiPurpose Decode only native service-authored explicit Context relationships. @aiUsage A parsed reference is retained provenance, not read authority; read its exact resourceAddress via the admitted client. Annotation.resources and Response.outputs are read separately through readResources/readAttachment with the original owner. */
export function feedbackMaterialsView(record: CurrentRecord): FeedbackMaterialsView {
  const extension = record.metadata.feedbackService;
  const empty: FeedbackMaterialsView = {contexts: [], invalidReferences: [], targetInvalid: false};
  if (extension === undefined) return empty;
  if (!object(extension)) return {...empty, invalidReferences: [{position: -1, message: '原反馈服务材料声明无效。'}]};
  const target = feedbackSchemas.target.safeParse(extension.target);
  const result: FeedbackMaterialsView = {...empty, ...(target.success ? {target: target.data} : {}), targetInvalid: extension.target !== undefined && !target.success};
  if (extension.contextRefs === undefined) return result;
  if (!Array.isArray(extension.contextRefs)) return {...result, invalidReferences: [{position: -1, message: '原Context引用集合无效。'}]};
  const markers = new Set<number>();
  for (const [position, raw] of extension.contextRefs.entries()) {
    const parsed = feedbackSchemas.contextLink.safeParse(raw);
    if (!parsed.success) result.invalidReferences.push({position, message: parsed.error.message});
    else {result.contexts.push(parsed.data); if (markers.has(parsed.data.markerId)) result.invalidReferences.push({position, message: '原Context markerId重复；保留引用顺序，不猜测替代关系。'}); markers.add(parsed.data.markerId);}
  }
  return result;
}
export type FeedbackSubjectView = {
  source: FeedbackSubject; read: FeedbackSubject['record']; address: string; title: string;
  body?: string; author?: string; createdAt?: string; tags: string[]; status: FeedbackStatusView;
  materials?: FeedbackMaterialsView; attachments: FeedbackSubject['attachments'];
};
/** @aiPurpose Present the exact selected read, including invalid/unavailable carriers. @aiUsage Do not pick another Annotation when a read is unavailable; all coverage, errors, original metadata and material ownership remain in source. */
export function feedbackSubjectView(source: FeedbackSubject): FeedbackSubjectView {
  const record = source.record.state === 'valid' ? source.record.record : undefined;
  return {source, read: source.record, address: source.feedbackId,
    title: record ? feedbackTitle({address: record.address, title: typeof record.metadata.title === 'string' ? record.metadata.title : undefined, description: typeof record.metadata.description === 'string' ? record.metadata.description : undefined, content: record.content}) : source.feedbackId,
    body: record?.content, author: typeof record?.metadata.author === 'string' ? record.metadata.author : undefined,
    createdAt: typeof record?.metadata.created_at === 'string' ? record.metadata.created_at : undefined,
    tags: record?.metadata.tags ?? [], status: feedbackStatusView(typeof record?.metadata.status === 'string' ? record.metadata.status : undefined),
    materials: record ? feedbackMaterialsView(record) : undefined, attachments: source.attachments};
}
export type FeedbackResponses = FeedbackRecord['discussion']['responses'];
type ResponseQuery = Exclude<FeedbackResponses, {error: unknown}>;
export type FeedbackResponseView = {
  address: string; read: ResponseQuery['items'][number]['read']; body?: string; author?: string; createdAt?: string;
  handling?: ReturnType<typeof readCurrentHandling>; materials?: FeedbackMaterialsView; source: ResponseQuery['items'][number];
};
/** @aiPurpose Keep Response identity, own materials and explicit handling distinct from ordinary discussion. @aiUsage Returned rows retain original query order and invalid/unavailable records; source retains complete/truncated/relations/error evidence. */
export function feedbackDiscussionView(source: FeedbackResponses): {source: FeedbackResponses; items: FeedbackResponseView[]; incomplete: boolean} {
  if ('error' in source) return {source, items: [], incomplete: true};
  return {source, incomplete: !source.coverage.complete || source.coverage.truncated || source.relations.validity !== 'valid' || Boolean(source.observations?.some(item => item.stale)),
    items: source.items.map(item => {const record = item.read.state === 'valid' ? item.read.record : undefined;
      return {source: item, address: item.address, read: item.read, body: record?.content,
        author: typeof record?.metadata.author === 'string' ? record.metadata.author : undefined, createdAt: typeof record?.metadata.created_at === 'string' ? record.metadata.created_at : undefined,
        handling: record ? readCurrentHandling(record) : undefined, materials: record ? feedbackMaterialsView(record) : undefined};
    })};
}
export type ConversationValue = Extract<Awaited<ReturnType<FeedbackClient['readConversationMembers']>>, {ok:true}>['value'];
type MemberQuery = Exclude<ConversationValue['members'], {error: unknown}>;
export type ConversationMemberView = {position: number; ref: string; address?: string; title: string; selectable: boolean; selected: boolean; status: FeedbackStatusView; source: MemberQuery['items'][number]};
/** @aiPurpose Project original ordered member occurrences without selecting a replacement for an explicit unavailable address. @aiUsage Selection identity is an Annotation address; occurrence position/ref stays on every row. Progress comes directly from native Conversation read. */
export function conversationView(source: ConversationValue, selectedFeedbackId: string) {
  const members: ConversationMemberView[] = 'error' in source.members ? [] : [...source.members.items].sort((left, right) => left.position - right.position).map(item => {
    const record = item.read.state === 'valid' ? item.read.record : undefined, selectable = record?.metadata.schema === 'feedback-annotation';
    return {source: item, position: item.position, ref: item.ref, address: record?.address,
      title: record ? feedbackTitle({address: record.address, title: typeof record.metadata.title === 'string' ? record.metadata.title : undefined, content: record.content}) : item.ref,
      selectable, selected: Boolean(selectedFeedbackId) && (record?.address ?? item.ref) === selectedFeedbackId,
      status: feedbackStatusView(typeof record?.metadata.status === 'string' ? record.metadata.status : undefined)};
  });
  return {source, address: source.review.address,
    title: feedbackTitle({address: source.review.address, title: typeof source.review.metadata.title === 'string' ? source.review.metadata.title : undefined, content: source.review.content.trim() || members.find(member=>member.selectable)?.title || source.review.address}),
    selectedFeedbackId, selectionConfirmed: members.some(item => item.selected && item.selectable), members, progress: source.progress,
    incomplete: 'error' in source.members || !source.members.coverage.complete || source.members.coverage.truncated || source.members.relations.validity !== 'valid'};
}
/** @aiPurpose Supply the exact owner-bound attachment input from observed native links. @aiUsage An unresolved link stays unreadable; the returned input never substitutes the selected Annotation for a Response owner. */
export function feedbackAttachmentInput(spaceId: string, owner: string, link: FeedbackAttachmentLink) {
  return link.resourceId ? {spaceId, feedbackId: owner, resourceId: link.resourceId} : undefined;
}
/** @aiPurpose Expose supported native handling intents with write permission supplied separately by the controller. @aiUsage A visible intent is not authority and confirm still requires an explicitly observed processing basis and independent human intent. */
export const feedbackHandlingActions = currentDecisionActions;

/** @aiPurpose Match the exact requested Context on the selected feedback observation. @aiUsage No title, path, alternate owner or first available Context can satisfy a deep link. */
export function linkedFeedbackContext(item: FeedbackSubjectView | undefined, resourceAddress: string) {
  return resourceAddress ? item?.materials?.contexts.find(link => link.reference.resourceAddress === resourceAddress)?.reference : undefined;
}
