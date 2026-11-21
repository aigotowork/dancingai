/** @aiPurpose Exercise production components with explicit presentation-only inputs and no Feedback service imitation. */
import { useEffect, useState, type ReactNode } from 'react';
import {
  AppFrame, Button, Disclosure, MaterialList, Notice, ObjectHeader, ObjectList, ObjectRow,
  PathText, Reading, RelationList, Section, SelectField, StatusBadge, TextArea, TextField,
  WorkspaceFrame, type WorkspacePane,
} from '../../src/design-system/index.js';
import './scenes.css';

type SceneState = 'ready' | 'partial' | 'pending' | 'unknown' | 'conflict' | 'denied' | 'error' | 'empty';
const paths = {
  comment: '设计资料/移动端结算与优惠说明/包含中文、空格和较长文件名的评审依据/评论记录.yaml#comments/c104',
};
function ScenarioState({ state }: { state: SceneState }) {
  const messages = {
    partial: { tone: 'warning', title: '部分资料可读', text: '已保留当前可读条目；另一来源尚未返回，不能据此判断没有关联。' },
    pending: { tone: 'info', title: '正在等待原结果', text: '展示输入：等待状态不会清空正文，也不允许重复激活动作。' },
    unknown: { tone: 'warning', title: '提交结果未知', text: '展示输入：保留原尝试和未发送内容；先核对原结果，不自动重试。' },
    conflict: { tone: 'warning', title: '原版本已变化', text: '展示输入：保留本地内容与原目标，交由领域提供者决定可用恢复操作。' },
    denied: { tone: 'danger', title: '当前范围不可访问', text: '展示输入：原对象未转移到其他范围，关联入口不可用。' },
    error: { tone: 'danger', title: '资料读取失败', text: '展示输入：已读正文仍可使用，缺失资料不改变原对象状态。' },
  } as const;
  if (state === 'ready' || state === 'empty') return null;
  const message = messages[state];
  return <Notice tone={message.tone} title={message.title} announcement="polite">{message.text}</Notice>;
}

function StateChoice({ state, onChange }: { state: SceneState; onChange: (state: SceneState) => void }) {
  return <SelectField label="展示状态" value={state} onChange={event => onChange(event.target.value as SceneState)}>
    <option value="ready">正常阅读</option><option value="partial">部分可读</option><option value="pending">等待原结果</option>
    <option value="unknown">结果未知</option><option value="conflict">版本冲突</option><option value="denied">范围不可访问</option><option value="error">读取失败</option><option value="empty">空列表</option>
  </SelectField>;
}

function LocalInput({ label = '本地输入演示' }: { label?: string }) {
  const [text, setText] = useState('');
  const [mounts, setMounts] = useState(0);
  useEffect(() => { setMounts(value => value + 1); }, []);
  return <div className="gw-scene-input" data-scene-mounts={mounts}>
    <TextArea label={label} value={text} onChange={event => setText(event.target.value)} hint="仅在本组件内保留，用于验证收起与返回；没有发送或持久化操作。" />
  </div>;
}

function SceneShell({ kind, children, state, onStateChange }: { kind: 'comment'; children: ReactNode; state: SceneState; onStateChange: (state: SceneState) => void }) {
  return <div className="gw-scene-viewport"><AppFrame brand="治理工作台" scope={<span>结算体验 / <strong>组件展示输入</strong></span>}
    navigation={<><span className="gw-scene-nav-label">当前工作</span><span className="gw-scene-current">文件评论</span><span className="gw-scene-nav-foot">独立组件场景<br />未连接领域服务</span></>}
    actions={<StateChoice state={state} onChange={onStateChange} />}>
    {children}
  </AppFrame></div>;
}

/** @aiPurpose Verify a standalone comment-shaped reading layout without a duplicate Feedback model or mock API.
 * @aiUsage All text is fixed presentation input; draft and waiting controls affect this scene only. */
export function CommentWorkspaceScene() {
  const [pane, setPane] = useState<WorkspacePane>('main');
  const [relatedOpen, setRelatedOpen] = useState(true);
  const [state, setState] = useState<SceneState>('ready');
  const [filter, setFilter] = useState('');
  const [selected, setSelected] = useState('c104');
  const titles = [{ id: 'c104', title: '订单金额说明在窄屏被遮挡' }, { id: 'c105', title: '优惠说明需要完整显示适用条件与不参与活动的商品范围' }];
  const visible = state === 'empty' ? [] : titles.filter(item => item.title.includes(filter));
  const title = titles.find(item => item.id === selected)!.title;
  const list = <ObjectList label="文件评论" count={visible.length} filter={<TextField label="筛选评论" placeholder="查找正文标题" value={filter} onChange={event => setFilter(event.target.value)} />} empty={!visible.length && <Notice tone="neutral" title="当前展示列表为空" />}>
    {visible.map(item => <ObjectRow key={item.id} title={item.title} description="移动端结算 / 普通文件" metadata={`${item.id} · 尚未处理`} selected={selected === item.id} onClick={() => { setSelected(item.id); setPane('main'); }} />)}
  </ObjectList>;
  const main = <>
    <ObjectHeader eyebrow="普通文件评论 / 展示输入" title={title} status={<StatusBadge tone="info">尚未处理</StatusBadge>}
      metadata={<PathText>{paths.comment.replace('c104', selected)}</PathText>} description="评论可独立阅读，不要求先创建或关联运行。" />
    <Section title="正文"><Reading>在390px宽度查看确认订单页时，较长的优惠说明与底部操作区域重叠。希望保留完整文字，并让最终金额和下一步操作更清楚。</Reading></Section>
    <Section title="附件"><MaterialList items={[{ key: 'readable', name: '移动端订单说明与金额核对.txt', kind: 'TXT', state: 'available', detail: '场景只展示附件状态，没有读取服务。' }, { key: 'missing', name: '用户补充的原始截图-390px.png', kind: 'PNG', state: 'missing', reason: '原文件不可读取；引用与正文仍保留。' }]} /></Section>
    <Section title="当前操作状态"><ScenarioState state={state} />{titles.map(item => <div key={item.id} hidden={selected !== item.id} data-scene-input-for={item.id}><LocalInput label={selected === item.id ? '本地输入演示' : `${item.id}的本地输入`} /></div>)}
      <div className="gw-actions"><Button variant="primary" pending={state === 'pending'} pendingLabel="等待态展示" disabled={state === 'unknown' || state === 'denied'} onClick={() => setState('pending')}>演示等待态</Button>
        <Button onClick={() => setState('ready')}>恢复展示状态</Button><Button disabled>不可用操作</Button></div>
    </Section>
    <Disclosure label="更多来源信息"><PathText>{paths.comment}</PathText><p>组件场景没有创建、回复、关联或修改任何原评论。</p></Disclosure>
  </>;
  const related = <>
    <Section title="设计背景"><RelationList items={[{ key: 'document', label: '移动端结算 / 信息优先级', description: '普通资料关系展示输入，不连接领域服务。' }]} /></Section>
    <Section title="运行关联"><RelationList items={[]} empty="当前展示输入没有运行关联；评论仍可独立阅读。" /></Section>
    <Section title="阅读范围"><Notice tone="neutral" title="仅展示输入">真实评论读写在宿主使用原Feedback API；此处验证组件行为。</Notice></Section>
  </>;
  return <SceneShell kind="comment" state={state} onStateChange={setState}><WorkspaceFrame list={list} listLabel="评论列表" main={main} mainLabel="评论详情" related={related} relatedLabel="相关资料" activePane={pane} onActivePaneChange={setPane} relatedOpen={relatedOpen} onRelatedOpenChange={setRelatedOpen} /></SceneShell>;
}
