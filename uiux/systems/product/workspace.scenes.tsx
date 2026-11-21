/** Deterministic presentation fixtures only. No services, business mutation or prototype imports. */
import { useState } from 'react';
import type { SceneProps } from '@longwork/uiux';
import { MessageSquare, Layers, FileCode2, History, RotateCcw, Boxes, Settings2, LayoutDashboard, ArrowUpRight, Paperclip, Search } from 'lucide-react';
import { Button, Badge, Empty, Notice, ObjectHeader, CollectionToolbar, AsyncResult, WorkbenchShell, NavigationItem, NavigationGroup, WorkspaceLayout, SubjectLayout, TaskPage, QueueItem, StatusIndicator, RelationLink, SearchField, Fact, ReplyComposer, type AsyncPhase } from './product.web';
const entries = [
  ['工作总览', LayoutDashboard], ['反馈处理', MessageSquare], ['现场材料', Layers], ['文件评审', FileCode2],
  ['历史记录', History], ['操作恢复', RotateCcw], ['资源与能力', Boxes], ['连接与权限', Settings2],
] as const;
const items = [
  { id: '示例-0248', title: '窄屏筛选面板遮挡列表，返回时丢失筛选条件', target: 'FilterToolbar · /library', label: '待处理' },
  { id: '示例-0247', title: '长标题下的收藏操作应保持可达', target: 'BookCard · /library', label: '处理中' },
  { id: '示例-0246', title: '空集合的返回入口不明确', target: 'CollectionView · /collections', label: '待核对' },
  { id: '示例-0245', title: '带有很长名称和来源路径的组件仍需完整阅读与定位', target: 'src/components/Library/CollectionActions.tsx', label: '待处理' },
];
function FeedbackBoard({ args, emit, updateArgs, inspect }: SceneProps) {
  const [selected, setSelected] = useState(items[0]!.id);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [query, setQuery] = useState('');
  const [evidenceOpen, setEvidenceOpen] = useState(false);
  const [intentCount, setIntentCount] = useState(0);
  const item = items.find(item => item.id === selected)!;
  const phase = String(args.phase ?? 'idle') as AsyncPhase | 'readonly';
  const readonly = phase === 'readonly';
  const frozen = phase === 'unknown' || phase === 'pending';
  const visible = items.filter(item => `${item.title} ${item.target}`.includes(query));
  const reset = () => { setDrafts({}); setSelected(items[0]!.id); setQuery(''); setEvidenceOpen(false); setIntentCount(0); updateArgs?.({ phase: 'idle' }); emit('reset'); };
  const evidence = <>
    <Notice tone="neutral" title="固定现场 · 展示夹具">本场景不提供伪造截图；正式画面由实际 Context / 附件 reader 提供。</Notice>
    <dl><Fact label="关联材料">示例-context-248</Fact><Fact label="目标组件">{item.target}</Fact><Fact label="现场身份">固定采集现场</Fact><Fact label="普通状态">{item.label}</Fact><Fact label="人工复核">尚未确认</Fact></dl>
    <RelationLink icon={<Layers />} title="现场材料" description="结构 · 状态 · 固定图像" onClick={() => emit('relation-intent', { relation: 'context', subject: selected })} />
    <RelationLink icon={<FileCode2 />} title="源文件" description="明确关联 · 只读参考" onClick={() => emit('relation-intent', { relation: 'source', subject: selected })} />
    <Notice tone="neutral" title="源码侧面不可用">没有采集源码文本。保留结构与状态，不推断当前页面能力。</Notice>
  </>;
  return <div className="product-board"><WorkbenchShell fit="container" navigationLabel="DancingAI" header={<div className="product-topbar"><span>Reading Room <span className="hui-muted">/ 反馈处理</span></span><Badge>场景夹具 · 无业务效果</Badge></div>}
    navigation={<><div className="product-brand"><strong>DancingAI</strong><small>WORKBENCH</small></div>{[["工作空间",0,3],["留存与交接",3,6],["管理",6,8]].map(([group,start,end]) => <NavigationGroup key={group} label={String(group)}>{entries.slice(Number(start),Number(end)).map(([label,Icon]) => <NavigationItem key={label} href="#" selected={label === "反馈处理"} icon={<Icon />} onClick={event => { event.preventDefault(); emit("navigate-intent", { area: label }); }}>{label}</NavigationItem>)}</NavigationGroup>)}</>}
    footer={<div className="product-topbar"><span>展示范围 · 只供观察</span><Button variant="quiet" onClick={reset}>重置场景</Button></div>}>
    <TaskPage heading={<ObjectHeader eyebrow="WORKSPACE / FEEDBACK" title="反馈处理" description="从问题到证据，保持同一主体与草稿。" actions={<Button variant="primary" disabled={readonly} onClick={() => emit('action-intent', { action: 'create' })}>新建反馈</Button>} />}>
      <WorkspaceLayout queueLabel="反馈队列" detailLabel="反馈主体" evidenceLabel="现场与关联" evidence={evidence} evidenceOpen={evidenceOpen}
        onEvidenceOpenChange={open => { setEvidenceOpen(open); emit('disclose', { open }); }}
        toolbar={<div className="product-topbar"><CollectionToolbar><strong>全部反馈</strong><span className="hui-muted">{visible.length} 条展示夹具</span></CollectionToolbar><SearchField label="搜索当前队列" placeholder="搜索反馈" value={query} onValueChange={setQuery} icon={<Search />} /></div>}
        queue={visible.length ? visible.map(entry => <QueueItem key={entry.id} selected={selected === entry.id} meta={entry.id} title={entry.title} status={<StatusIndicator label={entry.label} tone={entry.label === '待核对' ? 'warning' : 'info'} />} description={entry.target}
          onClick={() => { setSelected(entry.id); emit('select', { subject: entry.id }); }} />) : <Empty title="没有匹配的反馈" actions={<Button onClick={() => setQuery('')}>清除筛选</Button>} />}>
        <SubjectLayout header={<ObjectHeader eyebrow={item.id} title={item.title} status={<StatusIndicator label={item.label} tone="info" />} description={<span>{item.target} · 普通状态与人工确认分别呈现</span>}
          actions={<><Button onClick={() => { setEvidenceOpen(true); emit('disclose', { open: true }); }}>现场材料</Button><Button variant="primary" disabled={readonly || frozen} onClick={() => emit('action-intent', { action: 'report', subject: selected })}>报告处理</Button></>} />}
          editor={<ReplyComposer label="回复内容" value={drafts[selected] ?? ''} onValueChange={value => { setDrafts(previous => ({ ...previous, [selected]: value })); emit('draft', { subject: selected, length: value.length }); }}
            onSubmit={() => { setIntentCount(count => count + 1); emit('submit-intent', { subject: selected }); }} submitLabel={phase === 'pending' ? '提交中' : '发送回复'} pending={phase === 'pending'} readOnly={readonly || frozen}
            hint={phase === 'unknown' ? '原输入已冻结 · 只查询原回执' : readonly ? '当前范围只读' : '受控草稿 · 不自动清空'} actions={<Button variant="quiet" onClick={() => emit('action-intent', { action: 'attachment' })}><Paperclip />附件</Button>} />}>
          <div className="product-discussion" onClick={() => inspect?.('subject')}>
            {readonly && <Notice title="当前范围只读" tone="neutral">内容与材料可读；写入由准入能力决定。</Notice>}
            {phase !== 'readonly' && phase !== 'idle' && <AsyncResult phase={phase} title={phase === 'unknown' ? '操作结果未知' : phase === 'error' ? '提交失败，草稿保留' : phase === 'partial' ? '部分步骤已完成' : phase === 'pending' ? '正在提交原输入' : '结果展示'} actions={phase === 'unknown' ? <Button onClick={() => emit('receipt-intent', { subject: selected })}>查询原回执</Button> : undefined}>展示夹具状态；不代表真实服务结果。</AsyncResult>}
            <section className="product-reading"><h3>问题描述</h3><p>在 390px 宽的资料库中打开筛选，操作面板会挡住列表。阅读现场后返回反馈时，希望保留当前主体、选择与输入。</p><h3>预期行为</h3><p>让筛选在局部层中打开，关闭后回到原操作；队列、问题正文和回复保持在一个工作区内。</p><h3>采集依据</h3><p>关联固定 Context，目标组件为 FilterToolbar。固定材料与当前在线文档的身份和能力分别呈现。</p></section>
            <div className="product-thread"><strong>讨论与处理依据</strong><p><Badge>展示记录</Badge> 已对照窄屏布局，仍需由人工独立核对结果。</p><RelationLink title="关联的现场材料" description="显式引用 · 未赋予在线操作权限" icon={<ArrowUpRight />} onClick={() => { setEvidenceOpen(true); emit('disclose', { open: true }); }} /></div>
            {intentCount > 0 && <Notice title={`已记录 ${intentCount} 次本地提交意图`} tone="info">没有调用服务，草稿仍由场景持有。</Notice>}
          </div>
        </SubjectLayout>
      </WorkspaceLayout>
    </TaskPage>
  </WorkbenchShell></div>;
}
/** One isolated real Workbench runtime, rather than another in-scene router or duplicate service provider. */
function FeedbackFlow({args, emit}: SceneProps) {
  const [epoch, setEpoch] = useState(0);
  const scenario = String(args.scenario ?? 'default');
  const target = new URL('/candidate', `${window.location.protocol}//${window.location.hostname}:6212`);
  target.searchParams.set('scenario', scenario);
  target.hash = '/feedback?space=reading-room-prototype&conversation=reviews%2Freading-experience.yaml&feedback=comments%2FFB-0248.yaml';
  return <div className="product-feedback-flow"><div className="product-topbar"><Badge>实际全工作台 · native-v2受控供给</Badge><Button variant="quiet" onClick={() => {setEpoch(value => value + 1); emit('reset', {scenario});}}>重置本场景</Button><a href={target.href} target="_blank" rel="noreferrer">独立打开</a></div>
    <iframe key={`${scenario}:${epoch}`} className="product-feedback-flow-frame" title="实际Feedback与Context完整流程" src={target.href}/>
  </div>;
}
export const scenes = { feedback: FeedbackBoard, 'feedback-flow': FeedbackFlow };
