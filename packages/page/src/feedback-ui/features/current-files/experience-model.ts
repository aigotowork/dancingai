/** @aiPurpose Derive readable feedback labels and bounded queues from canonical current records without inferring workflow facts. */
import {classifyCurrentStatus} from '@dancingai/feedback/model';
import type {CurrentRecordSummary} from '@dancingai/feedback/service';
import type {FeedbackCollectionFilter, FeedbackQueue} from './experience-contracts.js';

/** @aiPurpose Explain selected current vocabulary while preserving unknown authored states. @aiUsage Labels describe the current field, not a recorded human decision or historical receipt. */
export const feedbackQueueLabels: Record<FeedbackQueue, string> = {all: '全部', open: '需处理', addressed: '待核对', resolved: '已解决', closed: '已关闭', unclassified: '未分类'};
/** @aiPurpose Show a current state without claiming who authored it. @aiUsage Missing or unfamiliar strings remain explicitly unclassified. */
export function feedbackStatusLabel(status?: string): string {
  const group = status === undefined ? 'unclassified' : classifyCurrentStatus(status);
  return group === 'unclassified' ? status ? `未分类 · ${status}` : '状态未提供' : feedbackQueueLabels[group];
}
/** @aiPurpose Prefer an authored title, then a bounded text excerpt. @aiUsage The full address remains a separate identity disclosure. */
export function feedbackTitle(value: {title?: string; description?: string; content?: string; address: string}): string {
  const title = value.title?.trim() || value.description?.trim() || value.content?.trim().split(/\r?\n/).find(line => line.trim()) || '';
  if (!title) return '未命名反馈';
  const points = Array.from(title);
  return points.length > 100 ? `${points.slice(0, 100).join('')}…` : title;
}
/** @aiPurpose Filter only the actually supplied Annotation summaries. @aiUsage Missing fields cannot match unseen text; counts never describe the whole workspace. */
export function selectFeedbackSummaries(items: CurrentRecordSummary[], filter: FeedbackCollectionFilter) {
  const annotations = items.filter(item => item.schema === 'feedback-annotation');
  const counts: Record<FeedbackQueue, number> = {all: annotations.length, open: 0, addressed: 0, resolved: 0, closed: 0, unclassified: 0};
  for (const item of annotations) counts[item.status === undefined ? 'unclassified' : classifyCurrentStatus(item.status)]++;
  const term = filter.search.trim().toLocaleLowerCase();
  const selected = annotations.filter(item => {
    const group = item.status === undefined ? 'unclassified' : classifyCurrentStatus(item.status);
    if (filter.queue !== 'all' && filter.queue !== group) return false;
    return !term || [item.title, item.description, item.preview?.text, item.address, item.target?.address, item.target?.ref, item.author, item.status].some(text => text?.toLocaleLowerCase().includes(term));
  });
  return {items: selected, counts};
}
