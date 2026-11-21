import { useRef, useState, type ReactNode } from 'react';
import {
  Surface, Button, IconButton, Field, Input, Textarea, Select, Badge, Notice, Disclosure,
  Empty, Skeleton, Tabs, TabsList, TabsTrigger, TabsContent, Dialog,
  ObjectHeader, CollectionToolbar, ListDetail, EvidenceLayout, AsyncResult,
  type Theme, type Density, type AsyncPhase,
} from '../src/index.js';

const body = '结算按钮在窄屏下被资料面板遮住，希望保留清晰的提交入口。';

export function FoundationScene({ layout = 'workbench' }: { layout?: 'workbench' | 'extension' | 'runtime' }) {
  const [theme, setTheme] = useState<Theme>('light');
  const [density, setDensity] = useState<Density>(layout === 'workbench' ? 'standard' : 'compact');
  const [draft, setDraft] = useState(body);
  const [phase, setPhase] = useState<AsyncPhase>('idle');
  const [tab, setTab] = useState('feedback');
  const [pane, setPane] = useState<'list' | 'detail'>('detail');
  const [open, setOpen] = useState(false);
  const [nestedOpen, setNestedOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const [portal, setPortal] = useState<HTMLDivElement | null>(null);
  const [attempts, setAttempts] = useState(0);
  const [validating, setValidating] = useState(false);
  const width = layout === 'workbench' ? undefined : 384;

  const editor = <div className="preview-stack">
    <ObjectHeader title="提出反馈" eyebrow="当前对象 · Checkout / SubmitButton" status={<Badge tone="info">已选中目标</Badge>}
      description="目标来源和写入结果由宿主提供；此处是界面状态样本。" />
    <Notice tone="neutral" title="结算页 · 提交按钮">src/checkout/SubmitButton.tsx:24</Notice>
    <Field label="反馈内容" hint="描述你看到的情况，以及希望发生什么。" error={validating && !draft.trim() ? '请输入反馈内容' : undefined}>
      {props => <Textarea {...props} value={draft} onChange={event => setDraft(event.target.value)} />}
    </Field>
    <EvidenceLayout evidenceLabel="现场材料" evidence={<div className="preview-stack">
      <div className="preview-material">截图未提供</div><span className="hui-muted">资料缺失保持可见，不用示意图冒充采集结果。</span>
      <Disclosure summary="原现场与当前对象"><p>原现场属于采集时刻；当前对象需重新核实。</p></Disclosure>
    </div>}><p>{body}</p></EvidenceLayout>
    <div className="hui-actions">
      <Button variant="primary" pending={phase === 'pending'} onClick={() => {
        setValidating(true);
        if (!draft.trim()) return;
        setAttempts(value => value + 1); setPhase('pending');
      }}>{phase === 'pending' ? '保存中…' : '演示保存'}</Button>
      <Button ref={opener} onClick={() => setOpen(true)}>查看保存范围</Button>
    </div>
    <AsyncResult phase={phase} title={phase === 'pending' ? '正在等待结果' : phase === 'unknown' ? '结果待核对' : phase === 'error' ? '保存失败' : phase === 'partial' ? '部分完成' : '样本结果已保存'}>
      {phase === 'unknown' ? '保留正文与原尝试，请通过原结果核对；这里没有自动重试。' : '状态由预览控制，不访问后端。'}
    </AsyncResult>
    <Disclosure summary="预览状态控制（不产生业务效果）">
      <div className="hui-actions">
        <Button onClick={() => setPhase('unknown')}>注入未知结果</Button>
        <Button onClick={() => setPhase('error')}>注入失败</Button>
        <Button onClick={() => setPhase('partial')}>注入部分完成</Button>
        <Button onClick={() => setPhase('success')}>注入成功</Button>
      </div>
      <output aria-label="预览尝试数">{attempts}</output>
    </Disclosure>
  </div>;
  const inspection = <div className="preview-stack"><ObjectHeader title="检查当前对象" status={<Badge tone="warning">目标已失效</Badge>} />
    <Notice tone="warning" title="当前连接不可用于操作">已保留的材料仍可阅读。选择新的目标后，宿主重新确认权限。</Notice>
    <Field label="调查笔记">{props => <Input {...props} defaultValue="返回后保留这段输入" />}</Field>
    <Empty title="未读取具名状态">当前状态不能由历史截图推断。</Empty>
    <Skeleton label="载入状态样本" />
  </div>;
  const details = <><div className="hui-actions" style={{ marginBottom: 12 }}>
    {layout === 'workbench' && <Button onClick={() => setPane('list')}>返回反馈列表</Button>}
    <Badge>组件状态样本</Badge>
  </div><Tabs value={tab} onValueChange={setTab}>
    <TabsList aria-label="对象任务"><TabsTrigger value="feedback">反馈</TabsTrigger><TabsTrigger value="inspection">检查</TabsTrigger></TabsList>
    <TabsContent value="feedback">{editor}</TabsContent><TabsContent value="inspection">{inspection}</TabsContent>
  </Tabs></>;

  return <Surface theme={theme} density={density} className={`preview-scene preview-${layout}`} style={{ maxWidth: width }} data-layout={layout}>
    <CollectionToolbar aria-label="预览呈现设置">
      <Field label="主题">{props => <Select {...props} value={theme} onChange={event => setTheme(event.target.value as Theme)}>
        <option value="light">浅色</option><option value="dark">深色</option><option value="system">跟随系统</option>
      </Select>}</Field>
      <Field label="密度">{props => <Select {...props} value={density} onChange={event => setDensity(event.target.value as Density)}>
        <option value="standard">标准</option><option value="compact">紧凑</option>
      </Select>}</Field>
      <IconButton label="切换深浅色" onClick={() => setTheme(value => value === 'dark' ? 'light' : 'dark')}><span>◐</span></IconButton>
    </CollectionToolbar>
    {layout === 'workbench' ? <ListDetail activePane={pane} listLabel="反馈列表" detailLabel="反馈详情" list={<div className="preview-stack preview-list">
      <ObjectHeader title="反馈" eyebrow="结算体验" />
      <Field label="筛选反馈">{props => <Input {...props} placeholder="在当前范围查找" />}</Field>
      <Button aria-current="true" onClick={() => setPane('detail')}>结算按钮在窄屏被遮住</Button>
      <Badge tone="warning">需处理</Badge><p className="hui-muted">当前显示一条明确样本。</p>
    </div>} detail={details} /> : <div className="preview-content">{details}</div>}
    <div ref={setPortal} data-preview-portal="" />
    <Dialog open={open} onOpenChange={setOpen} returnFocus={opener.current} portalTarget={portal} title="保存范围" description="宿主保留此范围的访问授权。">
      <Field label="范围备注">{props => <Input {...props} defaultValue="仅用于界面演示" />}</Field>
      <p>关闭后返回原按钮；正文仍留在原编辑区。</p>
      <Button onClick={() => setNestedOpen(true)}>查看内层材料</Button>
      <Dialog open={nestedOpen} onOpenChange={setNestedOpen} title="内层材料">
        <Field label="内层备注">{props => <Input {...props} defaultValue="保留内层阅读状态" />}</Field>
      </Dialog>
    </Dialog>
  </Surface>;
}

export function StateMatrix() {
  return <Surface className="preview-content"><ObjectHeader title="首批控件状态" description="展示与操作来自生产组件，不提供业务服务。" />
    <div className="preview-stack"><div className="hui-actions"><Button variant="primary">主要动作</Button><Button>次要动作</Button><Button variant="quiet">轻量动作</Button><Button variant="danger">危险动作</Button><Button disabled>不可用</Button><Button pending>等待结果…</Button></div>
      <Field label="必填标题" error="请填写标题">{props => <Input {...props} value="" readOnly />}</Field>
      <div className="hui-actions">{(['neutral', 'info', 'success', 'warning', 'danger'] as const).map(tone => <Badge key={tone} tone={tone}>{tone}</Badge>)}</div>
      <Empty title="筛选范围内没有结果" actions={<Button>调整筛选</Button>}>空集合不代表读取失败。</Empty>
    </div>
  </Surface>;
}
