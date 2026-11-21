import { useState } from 'react';
import type { SceneProps } from '@longwork/uiux';
import { ChoiceGroup, QueueItem, ObjectHeader, Button, Tooltip, TooltipSurface, Panel, Badge, StatusIndicator, AsyncResult, Field, FieldGroup, FieldFrame, FieldLabel, FieldDescription, Input, ReplyComposer, RelationLink } from './product.web';
function States({ emit }: SceneProps) {
  const [filter, setFilter] = useState('all');
  const [draft, setDraft] = useState('展示用受控草稿');
  return <div className="product-controls"><Panel title="紧凑控件" meta="canonical public imports"><div className="product-controls"><div className="hui-actions"><Button variant="primary" onClick={() => emit('press')}>主操作</Button><Button>次操作</Button><Button variant="quiet">局部动作</Button><Button pending>进行中</Button><Button disabled>不可写</Button></div><div className="hui-actions" aria-label="短提示表面样本"><Tooltip content="选择组件"><Button variant="quiet">悬停或聚焦查看提示</Button></Tooltip><TooltipSurface>选择组件</TooltipSurface><TooltipSurface>重新读取当前对象的数据</TooltipSurface></div><div className="hui-actions"><StatusIndicator label="普通状态" tone="info" /><StatusIndicator label="待独立复核" tone="warning" /><StatusIndicator label="人工已确认" tone="success" /><Badge>只读</Badge></div><Field label="带错误的输入" error="请提供当前范围内的名称">{props => <Input {...props} defaultValue="" />}</Field><RelationLink href="#" title="显式关系" description="长标识/源文件/关联Context保持可读" onClick={event => { event.preventDefault(); emit('press'); }} /></div></Panel>
    <Panel title="反馈结构 · 同源组件">
      <ChoiceGroup variant="filters" label="反馈状态筛选" value={filter} onValueChange={setFilter} choices={[{value:'all',label:'全部反馈',count:8},{value:'open',label:'待处理',count:0}]} />
      <QueueItem responsive selected title="长标题与独立操作空间需要同时保持可读" meta={<><span>FB-0248</span><time>刚刚</time></>} description="Library / FilterPanel" footer={<><span>林悦</span><Badge>窄屏</Badge><span>2 条回复</span></>} />
      <ObjectHeader variant="subject" title="长标题与独立操作空间需要同时保持可读" eyebrow="FB-0248" status={<StatusIndicator label="待处理" tone="info" />} metadata="林悦 · 刚刚" actions={<Button>现场材料</Button>} />
    </Panel>
    <FieldGroup><FieldFrame orientation="responsive"><FieldLabel htmlFor="material-name">材料名称</FieldLabel><div className="hui-field-content"><Input id="material-name" aria-describedby="material-hint" defaultValue="当前材料"/><FieldDescription id="material-hint">原材料的可读名称</FieldDescription></div></FieldFrame></FieldGroup>
    <ReplyComposer label="组件草稿" value={draft} onValueChange={setDraft} submitLabel="提交意图" onSubmit={() => emit('submit-intent')} hint="提交不会清空或伪造保存" />
    <AsyncResult phase="error" title="失败，保留原草稿" /><AsyncResult phase="partial" title="部分效果，按步骤核对" /><AsyncResult phase="unknown" title="结果未知，只查询原回执" actions={<Button onClick={() => emit('receipt-intent')}>查询原回执</Button>} /></div>;
}
export const scenes = { states: States };
