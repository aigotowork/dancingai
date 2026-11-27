/** Retained Feedback supplies the reader; no browser history store or write operation. */
import type {FeedbackClient} from '@dancingai/api/feedback';
import type {CompositionHistory} from '../feedback-ui/context-composer/contracts.js';

export type FeedbackMessage = Awaited<ReturnType<ReturnType<typeof createMessageHistory>['readDetail']>>;

export function createMessageHistory(client: FeedbackClient, spaceId: string, isCurrent: () => boolean, managementUrl?: string) {
  const {endpoint} = client.discovery, serverId = client.discovery.server.id, actorId = client.discovery.actor.id;
  function admitted(signal: AbortSignal) {
    signal.throwIfAborted();
    if (!isCurrent() || client.discovery.server.id !== serverId || client.discovery.actor.id !== actorId || client.discovery.endpoint !== endpoint) throw Error('反馈服务已变化，请在原服务查看已发送反馈。');
  }
  function readUrl(operation: string, feedbackId: string, resourceId?: string) {
    if (!endpoint) return undefined;
    const url = new URL(`api/v1/feedback-service/${operation}`, endpoint);
    url.search = new URLSearchParams({spaceId, feedbackId, ...(resourceId ? {resourceId} : {})}).toString();
    return url.href;
  }
  async function readDetail(id: string, signal: AbortSignal) {
    admitted(signal);
    const result = await client.readFeedback({spaceId, feedbackId: id}, {signal});
    admitted(signal);
    if (result.record.state !== 'valid' || result.record.record.metadata.schema !== 'feedback-annotation') throw Error('原消息无法读取，已有草稿保留。');
    const {record} = result.record, {title, created_at: createdAt, feedbackService} = record.metadata;
    const original = feedbackService && typeof feedbackService === 'object' && !Array.isArray(feedbackService) ? feedbackService.target : undefined;
    const sourceUrl = original && typeof original === 'object' && !Array.isArray(original) && original.kind === 'url' && typeof original.ref === 'string' ? original.ref : undefined;
    const management = managementUrl ? new URL(managementUrl) : undefined;
    if (management) management.hash = '/feedback?' + new URLSearchParams({space: spaceId, feedback: id});
    return {title: typeof title === 'string' ? title : undefined, body: record.content,
      createdAt: typeof createdAt === 'string' ? createdAt : undefined, sourceUrl, href: management?.href, apiUrl: readUrl('feedback', id),
      attachments: result.attachments.items.map(item => ({name: item.name ?? item.ref, error: item.error,
        href: item.resourceId ? readUrl('attachments', id, item.resourceId) : undefined})),
      attachmentNotice: result.attachments.complete ? undefined : result.attachments.message ?? '部分材料目录暂不可用'};
  }
  return {
    readDetail,
    async list(signal: AbortSignal) {
      admitted(signal);
      const result = await client.listFeedback({spaceId, filter: {limit: 500}}, {signal});
      admitted(signal);
      return {complete: result.complete, items: [...result.items].sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? '')).map(item => {
        const lines = (item.preview?.text ?? '').split('\n');
        return {id: item.address, title: item.title || lines[0]?.slice(0, 80) || '附材料的反馈', preview: item.title ? lines.join(' ') : lines.slice(1).join(' ').trim(), ...(item.created_at ? {createdAt: item.created_at} : {})};
      })};
    },
    async read(id: string, signal: AbortSignal) {
      const {title, body, sourceUrl, href, apiUrl, attachments, attachmentNotice} = await readDetail(id, signal);
      const lines = [title, body, sourceUrl && `Original page: ${sourceUrl}`, apiUrl && `Feedback details: ${apiUrl}`,
        ...attachments.map(item => `${item.name}: ${item.href ?? item.error ?? 'read URL unavailable'}`),
        attachmentNotice === '部分材料目录暂不可用' ? 'Part of the material list is unavailable' : attachmentNotice];
      return {text: lines.filter(value => typeof value === 'string' && value.length).join('\n\n'), ...(href ? {href} : {})};
    },
  } satisfies CompositionHistory & {readDetail: typeof readDetail};
}
