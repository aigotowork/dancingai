/** @aiPurpose Project the shared Review snapshot into an honest, stable native navigation tree. */
import type {DisplayAnnotation, DisplayQuery} from '../reading-presentation.js';
import type {EvidenceReference} from '@dancingai/feedback/service';
import type { ReviewReadState, ReviewSnapshot } from '../experience/contracts.js';

/** @aiPurpose Describe a native tree row without holding domain or resource authority. @aiUsage IDs remain stable within a scope; only address rows can open a discussion. */
export type ReviewNode = {
  id: string; label: string; description?: string; tooltip?: string; icon?: string;
  context?: string; address?: string; resource?: string; command?: string; children?: ReviewNode[];
  expanded?: boolean;
  inputReferences?: EvidenceReference[];
};

const statusLabels = new Map([['open', '待处理'], ['addressed', '已处理'], ['resolved', '已确认']]);

function note(id: string, label: string, icon = 'info', command?: string): ReviewNode {
  return { id, label, icon, command };
}

function sourceNote(id: string, result?: DisplayQuery<unknown>): ReviewNode[] {
  if (!result || 'error' in result) return [];
  const references = [...new Map((result.observations ?? []).flatMap(item => item.inputReference ? [[JSON.stringify(item.inputReference), item.inputReference] as const] : [])).values()];
  if (!references.length) return [];
  const total = result.evidence.sources.total;
  return [{...note(`${id}/sources`, `读取来源 · ${total === null ? '数量未知' : `${total} 项`} · 查看详情`, 'info', 'icomment.files.showSources'),
    inputReferences: references, tooltip: '按需读取原观察的有限来源页；可以继续下一页。观察过期后会说明原因，不自动刷新。来源是查询输入，不代表逐条意见的对应关系。'}];
}

function opinion(id: string, item: DisplayAnnotation, target?: string): ReviewNode {
  const {address, status, preview, description, model} = item;
  const text = preview?.text.trim() || description?.trim() || address;
  const short = [...text.replace(/\s+/gu, ' ')];
  const excerpt = short.slice(0, 64).join('') + (short.length > 64 || preview?.truncated ? '…' : '');
  const warning = model !== 'supported';
  const details = [address, target, preview ? preview.text : '正文未载入；选择后读取原记录。',
    ...(item.resourceCount === undefined ? [] : [`声明的资源引用：${item.resourceCount}（未验证可读性）`]),
    ...(item.omittedFields.length ? [`未提供字段：${item.omittedFields.join(', ')}`] : []),
    ...(model === 'supported' ? [] : [`来源模型：${model}`])].filter(Boolean);
  return {id, address, label: `${warning ? '需检查 · ' : ''}${status ? `${statusLabels.get(status) ?? status}  ` : ''}${excerpt}`,
    description: target ?? address, tooltip: details.join('\n'), icon: warning ? 'warning' : status === 'resolved' ? 'pass' : status === 'addressed' ? 'check' : 'comment',
    context: 'review.opinion', command: 'icomment.files.openOpinion'};
}

function readNotes<T>(id: string, read: ReviewReadState<T>, retry: string): ReviewNode[] {
  const nodes: ReviewNode[] = [];
  if (read.state === 'loading') nodes.push(note(`${id}/loading`, '正在读取…', 'loading~spin'));
  if (read.stale && read.result) nodes.push(note(`${id}/stale`, '内容可能已变化 · 刷新意见', 'history', 'icomment.files.refresh'));
  const result = read.result;
  if (read.state === 'error' || (result && 'error' in result)) {
    const message = read.message ?? (result && 'error' in result ? result.error.message : '读取未完成');
    const reconcile = result && 'error' in result && result.error.code === 'context_reconcile_required';
    nodes.push({ ...note(`${id}/error`, reconcile ? '扫描规则已变化 · 刷新意见' : '读取未完成 · 重试', 'warning', reconcile ? 'icomment.files.refresh' : retry), tooltip: message });
  }
  if (result && !('error' in result)) {
    const observations = result.observations ?? [];
    const requiredComplete = observations.length > 0 && observations.every(item => item.evidence.discovery === 'complete' && item.evidence.requirements === 'complete');
    const contentNotRequested = observations.some(item => item.evidence.capabilities.text.notRequested > 0);
    if (observations.length) nodes.push({
      ...note(`${id}/requirements`, requiredComplete ? '本次查询所需资料已读取' : '本次查询所需资料尚不齐全', requiredComplete ? 'info' : 'warning'),
      tooltip: observations.map(({evidence, stale}) => [
        `发现：${evidence.discovery}；所需资料：${evidence.requirements}；全文：${evidence.content}；待获取：${evidence.pending}${stale ? '；内容可能已变化' : ''}`,
        ...(evidence.population ? [`保留来源选择：${evidence.population.text}`] : []),
        ...(evidence.discoveryWork ? [`最近接纳的发现工作（不代表本次重新执行）：遍历 ${evidence.discoveryWork.traversed}；候选 ${evidence.discoveryWork.candidates}；保留 ${evidence.discoveryWork.retained}；关系端点 ${evidence.discoveryWork.endpoints}；输入 ${evidence.discoveryWork.inputBytes} 字节`] : []),
      ].join('\n')).join('\n'),
    });
    if (!result.coverage.complete || result.coverage.truncated || read.state === 'partial') {
      const nearby = result.coverage.nearby;
      nodes.push({
        ...note(`${id}/partial`, result.coverage.truncated ? '仅显示部分结果' : nearby ? '已读取附近评论 · 查看全部' : requiredComplete && contentNotRequested ? '未请求无关文件正文' : '有未读取内容', nearby || requiredComplete && contentNotRequested ? 'info' : 'warning', nearby ? 'icomment.files.showAll' : undefined),
        tooltip: nearby ? '当前文件及附近保存目录已读取；点击按配置扫描整个评审范围。' : requiredComplete && contentNotRequested
          ? '本次查询的必要来源资料已观察；未请求的普通文件正文不影响目标存在与定位。全文覆盖、评论正文读取和关系检查仍保留各自结果，读取提示可能另有问题。'
          : '结果受当前扫描范围、读取限制或文件错误影响；当前列表不能代表全部意见。',
      });
    }
    if (result.evidence.diagnostics.total) nodes.push({
      ...note(`${id}/diagnostics`, `${result.evidence.diagnostics.total} 项读取提示`, 'warning'),
      tooltip: result.diagnostics.map(item => item.message).join('\n'),
    });
    if (result.presentation.itemsOmitted) nodes.push({...note(`${id}/display-items`, `另有 ${result.presentation.itemsOmitted} 条未显示`, 'warning'), tooltip: '显示预算已满；请缩小评审范围后读取。原文件未改变。'});
    const evidence = result.evidence;
    nodes.push(...sourceNote(id, result));
    if (evidence.policy?.omitted) nodes.push({...note(`${id}/policy-evidence`, `忽略规则依据 ${evidence.policy.sources} 项 · 省略 ${evidence.policy.omitted} 项`, 'info'),
      tooltip: '忽略规则证明单独保留有界摘要，不属于查询来源详情页；省略展示不会隐藏规则读取失败。'});
    if (observations.some(({evidence}) => evidence.scope.kind === 'preview' || evidence.demand.kind === 'preview' || evidence.population?.kind === 'preview' || evidence.reasons.omitted || evidence.reasons.shortened)) nodes.push({
      ...note(`${id}/query-evidence`, '查询依据仅显示摘要', 'info'), tooltip: observations.map(({evidence}) => `${evidence.scope.text}\n${evidence.demand.text}\n${evidence.population?.text ?? ''}\n${evidence.reasons.samples.join('\n')}\n省略 ${evidence.reasons.omitted} 类原因`).join('\n'),
    });
    if ([evidence.diagnostics, evidence.omissions, evidence.sources].some(item => item.omitted || item.shortened) || evidence.context.kind === 'preview') nodes.push({
      ...note(`${id}/display-evidence`, '读取依据仅显示摘要', 'info'),
      tooltip: `提示 ${evidence.diagnostics.total} 项（省略 ${evidence.diagnostics.omitted} 项）；未覆盖事项 ${evidence.omissions.total} 项（省略 ${evidence.omissions.omitted} 项）；来源 ${evidence.sources.total ?? '未知'} 项（未显示 ${evidence.sources.omitted ?? '未知'} 项）。\n${evidence.omissions.samples.join('\n')}\n${evidence.sources.samples.join('\n')}\n${evidence.context.text}`,
    });
    if (read.state === 'loading') nodes[0]!.tooltip = '读取期间保留上次结果。';
  }
  return nodes;
}

/** @aiPurpose Keep all-list count and truncation tied to the actual returned result. @aiUsage An error or pending first read has no inferred count or load-more permission. */
export function allReadSummary(snapshot: ReviewSnapshot): { loaded?: number; more: boolean } {
  const result = snapshot.all.result;
  return result && !('error' in result)
    ? { loaded: result.items.length, more: result.presentation.moreAvailable }
    : { more: false };
}

/** @aiPurpose Render readiness, local opinions, ancestor scope and explicit all-feedback discovery. @aiUsage This pure projection never reads files, parses refs, starts a query or changes selection. */
export function reviewNodes(snapshot: ReviewSnapshot): ReviewNode[] {
  const inline = snapshot.inline;
  const rows: ReviewNode[] = inline ? [{id: 'inline/current', label: '文件内评论', description: inline.document.uri.fsPath.split('/').at(-1), icon: 'comment', expanded: true, children: [
    ...inline.parsed.records.filter(record => !record.reply && inline.parsed.records.filter(item => item.id === record.id).length === 1).map(record => ({id: `inline/${record.id}`, address: record.id, label: `${statusLabels.get(record.status) ?? record.status}  ${record.body.replace(/\s+/g, ' ').slice(0, 64)}`, description: inline.dirty ? '未保存' : '已保存', command: 'icomment.inline.open', icon: 'comment'})),
    ...inline.parsed.diagnostics.map((item, i) => note(`inline/diagnostic/${i}`, item.message, 'warning')),
    note('inline/create', '添加文件内评论', 'add', 'icomment.inline.createWhole'),
  ]}] : [];
  return [...rows, ...(inline && snapshot.readiness === 'idle' ? [note('external/start', '读取外部评论记录', 'folder', 'icomment.files.start')] : externalNodes(snapshot))];
}
function externalNodes(snapshot: ReviewSnapshot): ReviewNode[] {
  if (snapshot.readiness === 'idle' && !snapshot.message) return snapshot.root ? [
    {id: 'scope/selected', label: `当前范围：${snapshot.root.split(/[\\/]/u).filter(Boolean).at(-1)}`, tooltip: snapshot.root, icon: 'root-folder', command: 'icomment.files.selectWorkspace'},
    note('start', '开始阅读与评论', 'comment', 'icomment.files.start'),
  ] : [];
  if (snapshot.readiness === 'idle' || snapshot.readiness === 'needsSetup') return [
    note('readiness', snapshot.message ?? '使用当前目录开始评论', 'info'),
    note('setup', '打开 Settings', 'gear', 'icomment.files.settings'),
    note('start', '开始阅读与评论', 'comment', 'icomment.files.start'),
  ];
  if (snapshot.readiness === 'opening' || snapshot.readiness === 'closing') return [
    note('readiness', snapshot.readiness === 'opening' ? '正在打开评审范围…' : '正在关闭评审…', 'loading~spin'),
  ];
  if (snapshot.readiness === 'closed') return [];

  const prefix = snapshot.root ?? '';
  const current = snapshot.current.result;
  const matches = current && !('error' in current) ? current.items : [];
  const loadedCurrent = current && !('error' in current);
  const direct = matches.filter(item => item.applicability === 'direct');
  const scopes = matches.filter(item => item.applicability === 'scope');
  const currentNotes = readNotes('current', snapshot.current, 'icomment.files.refresh');
  const currentRows = direct.map(item => opinion(`${prefix}/current/${item.address}`, item));
  if (!snapshot.source) currentRows.push(note('current/source', '打开一个本地文件，继续阅读与评论', 'file'));
  else if (loadedCurrent && !direct.length && snapshot.current.state !== 'error') {
    const complete = current.coverage.complete && !current.coverage.truncated && !current.presentation.itemsOmitted;
    currentRows.push(note('current/empty', complete ? '还没有文件意见 · 评论整个文件' : '已读取内容中没有文件意见 · 评论整个文件', 'add', 'icomment.files.createWhole'));
  }
  const scopeRows = scopes.map(item => opinion(`${prefix}/scope/${item.address}`, item,
    item.target.resolution === 'resolved' ? item.target.address ?? '范围引用不可定位' : '范围引用不可定位'));
  if (loadedCurrent && !scopes.length && snapshot.current.state !== 'error') {
    scopeRows.push(note('scope/empty', '已读取内容中没有范围意见'));
  }

  const all = snapshot.all.result;
  const allItems = all && !('error' in all) ? all.items : [];
  const allSummary = allReadSummary(snapshot);
  const allRows = allItems.map(item => opinion(`${prefix}/all/${item.address}`, item, item.targetLabel));
  if (snapshot.discussion) currentRows.push({id: `${prefix}/discussion/sources`, label: '当前讨论读取说明', icon: 'info', children: [
    ...(!('error' in snapshot.discussion.record) && snapshot.discussion.record.direct ? [note(`${prefix}/discussion/direct`, '正文与本文件内回复已直接读取', 'info')] : []),
    ...(!snapshot.discussion.responses ? [note(`${prefix}/discussion/pending`, '正在查询其他文件中的回复', 'loading~spin')] : 'error' in snapshot.discussion.responses ? [note(`${prefix}/discussion/error`, '外部回复读取失败，正文仍可查看', 'warning')] : []),
    ...sourceNote('discussion/responses', snapshot.discussion.responses).map(node => ({...node, description: '外部回复查询'})),
  ]});
  allRows.push(...readNotes('all', snapshot.all, 'icomment.files.showAll'));
  if (snapshot.all.state === 'idle') allRows.push(note('all/start', '查看全部意见', 'search', 'icomment.files.showAll'));
  else if (all && !('error' in all) && !allItems.length && snapshot.all.state !== 'error' && snapshot.all.state !== 'loading') {
    allRows.push(note('all/empty', all.coverage.complete && !all.presentation.itemsOmitted ? '当前扫描范围内没有意见' : '当前显示中没有意见'));
  }
  if (allSummary.more && snapshot.all.state !== 'loading') allRows.push(note('all/more', '加载更多', 'add', 'icomment.files.loadMore'));
  return [
    {
      id: `${prefix}/scope`, label: `当前范围：${prefix.split(/[\\/]/u).filter(Boolean).at(-1) ?? prefix}`,
      description: snapshot.provider?.kind === 'http' ? `HTTP · ${snapshot.provider.projectId}` : '本地文件 · 已就绪',
      tooltip: snapshot.provider?.kind === 'http' ? `${snapshot.provider.endpoint}\n项目：${snapshot.provider.projectId}\n本地源码：${prefix}` : prefix,
      resource: prefix, icon: 'root-folder', context: 'review.scope',
      command: 'icomment.files.scopeSettings',
    },
    { id: `${prefix}/current`, label: '当前文件', description: snapshot.source?.label, icon: 'file', expanded: true, children: [...currentNotes, ...currentRows] },
    { id: `${prefix}/ancestors`, label: '范围意见', icon: 'folder', expanded: true, children: scopeRows },
    { id: `${prefix}/all`, label: '全部意见', description: allSummary.loaded === undefined ? '按需加载' : `已加载 ${allSummary.loaded} 条 · ${snapshot.all.stale ? '待刷新' : '刷新可更新'}`, icon: 'list-unordered', context: 'review.all', children: allRows },
  ];
}
