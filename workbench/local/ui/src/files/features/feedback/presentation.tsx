/** @aiPurpose Project canonical Feedback summaries into readable local labels without changing their identity or state. */
import type {CurrentRecordSummary} from '@dancingai/feedback/service';
import {StatusBadge} from '../../design-system/index.js';

const statusLabels = new Map([['open', '待处理'], ['addressed', 'Agent 已处理'], ['resolved', '已解决']]);

/** @aiPurpose Translate known Feedback states while preserving unknown domain values. @aiUsage Presentation only; the original status remains the write and recovery value. */
export function feedbackStatusLabel(value: string) {return statusLabels.get(value) ?? value;}

/** @aiPurpose Keep the original status available alongside its readable label. @aiUsage Pass only an observed status; absence never means open. */
export function FeedbackStatus({value}: {value?: string}) {
  return value ? <span title={`原状态：${value}`}><StatusBadge tone={value === 'resolved' ? 'success' : value === 'addressed' ? 'info' : 'neutral'}>{feedbackStatusLabel(value)}</StatusBadge></span> : null;
}

/** @aiPurpose Make a finite plain-text excerpt without promoting a preview into a full body. @aiUsage The caller retains the original text and exact object navigation. */
export function feedbackExcerpt(value: string, limit: number) {
  const text = value.replace(/\s+/g, ' ').trim();
  const characters = Array.from(text);
  return characters.length > limit ? `${characters.slice(0, limit).join('').trimEnd()}…` : text;
}

/** @aiPurpose Choose a readable summary from the fields the provider actually supplied. @aiUsage This performs no extra read and never uses a storage address as the main title. */
export function feedbackSummary(value: CurrentRecordSummary) {
  const text = value.description?.trim() || value.preview?.text.trim() || '';
  const firstLine = text.split(/\r?\n/).find(line => line.trim()) ?? '';
  const title = firstLine ? feedbackExcerpt(firstLine, 40) : value.resourceCount ? '含附件的意见' : '未提供文字摘要的意见';
  const previewText = value.preview?.text.trim() || text;
  const preview = previewText && previewText !== title ? feedbackExcerpt(previewText, 72) : '';
  return {title, preview: preview && value.preview?.truncated && !preview.endsWith('…') ? `${preview}…` : preview, text};
}
