/** @aiPurpose Make the ordinary public controls operable without any domain provider or duplicate mock. */
import { useState } from 'react';
import { Button, Disclosure, Link, Notice, Section, SelectField, StatusBadge, TextArea, TextField, WorkbenchRoot } from '../../src/design-system/index.js';

/** @aiPurpose Show native field behavior, action states and explicit status text in one compact ordinary scene.
 * @aiUsage Display-only controls; changing values or the pending switch has no external effect. */
export default function ControlsScene() {
  const [pending, setPending] = useState(false);
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [choice, setChoice] = useState('current');
  const [validate, setValidate] = useState(false);
  return <WorkbenchRoot><main style={{ maxWidth: 820, margin: '0 auto', padding: 24 }}>
    <h1 className="gw-object-title">基础控件</h1><p className="gw-description">同一生产实现 · 仅展示输入</p>
    <Section title="动作与状态"><div className="gw-actions">
      <Button variant="primary" pending={pending} pendingLabel="正在等待" onClick={() => setPending(true)}>展示等待状态</Button>
      <Button onClick={() => setPending(false)}>结束等待展示</Button><Button disabled>当前不可用</Button>
      <Link href="#control-fields">跳到输入区域</Link>
    </div></Section>
    <section id="control-fields" tabIndex={-1}><Section title="字段与原生选择">
      <div style={{ display: 'grid', gap: 16 }}>
        <TextField label="对象名称" value={name} onChange={event => setName(event.target.value)} error={validate && name.trim().length < 2 ? '请输入至少两个字符，原输入会保留。' : undefined} hint="标签、帮助与错误都关联原生输入。" />
        <SelectField label="阅读范围" value={choice} onChange={event => setChoice(event.target.value)}><option value="current">当前目录</option><option value="subtree">目录及子树</option></SelectField>
        <TextArea label="保留的本地文字" value={note} onChange={event => setNote(event.target.value)} />
        <TextField label="不可更改的来源" value="原始资料/中文与长路径/来源记录.yaml" readOnly />
        <TextField label="当前不可用的字段" value="尚未准入" disabled />
        <div className="gw-actions"><Button onClick={() => setValidate(true)}>展示字段校验</Button><Button variant="quiet" onClick={() => setValidate(false)}>收起字段提示</Button></div>
      </div>
    </Section></section>
    <Section title="状态文字与渐进信息"><div className="gw-actions"><StatusBadge>当前讨论</StatusBadge><StatusBadge tone="info">已选择</StatusBadge><StatusBadge tone="success">原检查通过</StatusBadge><StatusBadge tone="warning">部分可读</StatusBadge><StatusBadge tone="danger">来源不可访问</StatusBadge></div>
      <Disclosure label="展开来源说明"><Notice title="展开不会启动请求">这些控件只表达当前输入。效果与恢复属于消费它们的领域。</Notice></Disclosure>
    </Section>
  </main></WorkbenchRoot>;
}
