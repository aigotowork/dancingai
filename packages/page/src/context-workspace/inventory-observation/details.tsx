/** @aiPurpose Explain accepted temporal evidence and gaps beside the existing component explorer. */
import {useState} from 'react';
import type {InventoryGeometryObservationV1, InventoryGeometryOutcome, InventoryObservationGroup} from '@dancingai/inspection-contracts/protocol';

/** @aiPurpose Read the original accepted envelope in compact local disclosure. @aiUsage Supply only the active surface's accepted value; no row here grants selection, highlight or capture. */
export function InventoryObservationDetails({observation}: {observation: InventoryGeometryObservationV1}) {
  const [expanded, setExpanded] = useState(false);
  const {inventory, geometry, coverage} = observation;
  const candidates = geometry.outcomes.filter(target => target.status === 'mounted-candidate').length;
  const gaps = geometry.outcomes.length - candidates;
  const at = new Date(observation.observation.startedAt);
  const validDate = Number.isFinite(at.getTime());
  const clock = validDate ? at.toLocaleTimeString('zh-CN', {hour12: false}) : `${observation.observation.startedAt} ms`;
  const names = new Map(inventory.components.map(component => [component.id, component.displayName]));
  return <section className="dv-inventory-observation" aria-label="本轮位置观察">
    <style>{detailStyles}</style>
    <p className="dv-inventory-observation-summary">
      <time dateTime={validDate ? at.toISOString() : undefined}>本页时刻 {clock}</time>
      <span>{observation.observation.durationMs} ms</span>
      <span>候选 {candidates}/{geometry.outcomes.length} · 目标缺口 {gaps}</span>
    </p>
    <details onToggle={event => setExpanded(event.currentTarget.open)}>
      <summary aria-label="本轮位置观察详情">观察详情{inventory.truncated ? ' · 覆盖有界' : ''}</summary>
      {expanded && <div className="dv-inventory-observation-body">
        <p>关联先复制，随后读取候选几何；当前归属未知。区间为本次读取的单调毫秒偏移，不是呈现帧或服务时钟。每行覆盖整个读取单元，可含多个根组，不表示同一时刻。</p>
        <dl className="dv-inventory-observation-coverage">
          <div><dt>原请求</dt><dd>{observation.observationId}</dd></div>
          <div><dt>页面起点（Unix ms）</dt><dd>{observation.observation.startedAt}</dd></div>
          <div><dt>语义</dt><dd>{observation.semantics}</dd></div>
          <div><dt>初始图 / 最终图</dt><dd>{coverage.initialComponentCount} / {inventory.components.length}</dd></div>
          <div><dt>图读取截断 / 目标上限</dt><dd>{yes(coverage.graphTruncated)} / {yes(coverage.targetLimitReached)}</dd></div>
          <div><dt>最终图未被原目标覆盖</dt><dd>{coverage.unobservedComponents}</dd></div>
          <div><dt>未进入几何的单元</dt><dd>{coverage.incompleteGroups}</dd></div>
          <div><dt>返回候选范围</dt><dd>{inventory.boxes.length}；可包含最终图后代合并位置</dd></div>
        </dl>
        <table aria-label="观察单元读取区间">
          <thead><tr><th>单元</th><th>根组数</th><th>关联（ms）</th><th>几何（ms）</th></tr></thead>
          <tbody>{observation.observation.groups.map(group => <tr key={group.unitIndex}>
            <td>{group.unitIndex}</td><td>{group.rootGroups}</td>
            <td>{interval(group.association)}</td><td>{interval(group.geometry)}</td>
          </tr>)}</tbody>
        </table>
        {!observation.observation.groups.length && <p>本轮没有进入采样单元。</p>}
        <table aria-label="观察目标结果">
          <thead><tr><th>原目标</th><th>结果 / 原因</th><th>单元</th><th>候选根</th></tr></thead>
          <tbody>{geometry.outcomes.map(target => <tr key={target.componentId}>
            <td>{names.get(target.componentId) ?? '最终图未保留此目标'}<small>{target.componentId}</small><small>{target.useSiteId}</small></td>
            <td>{statusLabels[target.status]}{target.reason && <small>{reasonLabels[target.reason]}</small>}
              {target.rect && <small>候选 x {target.rect.x} · y {target.rect.y} · {target.rect.width} × {target.rect.height}</small>}</td>
            <td>{target.groupIndex ?? '未进入单元'}</td>
            <td>采样 {target.roots.sampled} / 有效 {target.roots.measured}{target.roots.truncated && <small>根读取已截断</small>}</td>
          </tr>)}</tbody>
        </table>
        {!geometry.outcomes.length && <p>本轮没有原目标结果。</p>}
      </div>}
    </details>
  </section>;
}

function yes(value: boolean) {return value ? '是' : '否';}
function interval(value: InventoryObservationGroup['geometry']) {return value ? `${value.startMs} → ${value.endMs}` : '未进入采样';}
const statusLabels: Record<InventoryGeometryOutcome['status'], string> = {
  'mounted-candidate': '已测候选', 'not-found': '关联未找到', unsupported: '不支持', stale: '读取已失效',
  unmeasurable: '没有可测候选', 'not-observed': '未观察', discarded: '最终图不再保留',
};
const reasonLabels: Record<NonNullable<InventoryGeometryOutcome['reason']>, string> = {
  'component-not-found': '未找到原组件', unmounted: '关联读取时未挂载', 'association-unsupported': '关联读取不支持',
  'invalid-layout': '组件布局不可解释', 'membership-mismatch': '挂载关联不一致', 'traversal-limit': '关联遍历达到上限',
  'provider-unavailable': '原提供方不可用', 'association-invalidated': '原关联已撤回', 'index-changed': '索引已变化',
  'index-not-ready': '索引尚未就绪', 'index-unavailable': '索引不可用', 'no-eligible-root': '没有获准的候选根',
  'no-valid-rect': '没有有效矩形', 'not-in-final-graph': '原 ID 不在最终图', 'use-site-changed': '原 use-site 已变化',
};
const detailStyles = `
.dv-inventory-observation{--dv-observation-gap:4px;--dv-observation-inset:8px;--dv-observation-caption:var(--hui-font-caption);--dv-observation-limit:220px;--dv-observation-rule:1px;--dv-observation-zero:0;--dv-observation-column:40%;flex:none;min-width:var(--dv-observation-zero);padding:var(--dv-observation-gap) var(--dv-observation-inset);border-bottom:var(--dv-observation-rule) solid var(--hui-border);font-size:var(--dv-observation-caption);color:var(--hui-muted)}
.dv-inventory-observation-summary{display:flex;flex-wrap:wrap;gap:var(--dv-observation-gap) var(--dv-observation-inset);margin:var(--dv-observation-zero);font-variant-numeric:tabular-nums}
.dv-inventory-observation-body{max-height:var(--dv-observation-limit);overflow:auto;overscroll-behavior:contain;overflow-wrap:anywhere}
.dv-inventory-observation-coverage{margin:var(--dv-observation-gap) var(--dv-observation-zero)}
.dv-inventory-observation-coverage>div{display:grid;grid-template-columns:minmax(0,var(--dv-observation-column)) minmax(0,1fr);gap:var(--dv-observation-inset)}
.dv-inventory-observation-coverage dd{margin:var(--dv-observation-zero)}
.dv-inventory-observation small{display:block;color:var(--hui-muted)}
.dv-inventory-observation table{font-size:inherit}
.dv-inventory-observation th,.dv-inventory-observation td{padding:var(--dv-observation-gap);vertical-align:top}
`;
