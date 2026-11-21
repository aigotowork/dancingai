/** @aiPurpose Project the original page selection into shared target presentation without manufacturing current authority. */
import { TargetSummary, type InspectionTargetAvailability } from '../inspection-ui/presentation/experience/index.js';
import { Notice } from '@dancingai/ui';
import type { PageInspectionSnapshot } from '../inspection-ui/control/index.js';
import type { PageV2Scope } from './contracts.js';
import type { SavedDraft } from './preferences.js';

/** @aiPurpose Keep selected identity separate from current Runtime availability. @aiUsage Read-only projection; the caller retains selection, Document and component revalidation. */
export function PageTargetSummary({snapshot, scope, document, recovered, componentStatus}: {
  snapshot: PageInspectionSnapshot; scope: PageV2Scope | null; document: Document;
  recovered: SavedDraft | null; componentStatus: "checking" | "ready" | "unavailable";
}) {
  // Persisted scratch has a label, not a complete original target or fresh grant.
  // Do not attach the replacement Document's URL/session to that historical label.
  if (recovered) return <Notice tone="warning" title={recovered.targetLabel ?? '上次页面的文字草稿'}>
    上次页面留下的文字；原目标尚未重新核实。提交结果以原目录核对为准。
  </Notice>;
  const selection = snapshot.selection;
  const component = snapshot.component;
  const availability: InspectionTargetAvailability = !scope?.isCurrent() || (component && componentStatus === "unavailable")
      ? {status: 'unavailable', message: '原目标当前不可检查；正文保留，重新关联后再确认。'}
      : !selection || (component && componentStatus !== 'ready')
        ? {status: 'unverified', message: '正在确认当前对象；可先保留文字。'}
        : {status: 'current', message: '已就绪'};
  const identity = [
    {label: '页面地址', value: document.location.href},
    ...(scope ? [{label: 'Runtime 会话', value: scope.session.id}] : []),
    ...(selection ? [{label: '原选择', value: selection.selectionId}] : []),
    ...(component ? [{label: '组件', value: component.id}] : []),
    ...(component?.source ? [{label: '源码', value: `${component.source.file}:${component.source.line}`}] : []),
  ];
  return <TargetSummary target={{
    key: selection?.selectionId ?? 'draft:page',
    kind: selection?.target.type ?? 'page',
    label: component?.meta?.name ?? component?.displayName ?? snapshot.targetLabel ?? document.title,
    identity,
  }} availability={availability} />;
}
