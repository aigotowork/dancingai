/** @aiPurpose Exercise shared controls and modal lifetime without reimplementing their behavior. */
import {useState} from 'react';
import {AsyncResult, Badge, Button, Dialog, Field, Select, Surface, Textarea, type AsyncPhase} from '@dancingai/ui';
import '@dancingai/ui/styles.css';
import './preview.css';

/** @aiPurpose Preserve local input across modal close, theme and density changes. @aiUsage A demonstration draft stays in this mounted harness; no effect or persisted receipt is simulated. */
export function FoundationPreview() {
  const [open, setOpen] = useState(false), [draft, setDraft] = useState('');
  const [dark, setDark] = useState(false), [compact, setCompact] = useState(false), [phase, setPhase] = useState<AsyncPhase>('partial');
  return <Surface theme={dark ? 'dark' : 'light'} density={compact ? 'compact' : 'standard'} className="current-preview-foundation">
    <section aria-label="共享控件展示"><h2>共享控件 <Badge>展示样例</Badge></h2>
      <div className="current-preview-actions"><Button aria-pressed={dark} onClick={() => setDark(!dark)}>深色外观</Button><Button aria-pressed={compact} onClick={() => setCompact(!compact)}>紧凑间距</Button><Button onClick={() => setOpen(true)}>打开输入示例</Button></div>
      <Field label="模拟结果状态">{control => <Select {...control} value={phase} onChange={event => setPhase(event.target.value as AsyncPhase)}>
        <option value="pending">等待</option><option value="success">成功</option><option value="error">错误</option><option value="partial">部分结果</option><option value="unknown">结果未知</option>
      </Select>}</Field>
      <AsyncResult phase={phase} title="结果状态展示">仅演示控件呈现；未发生任何实际操作。</AsyncResult>
      <Dialog open={open} onOpenChange={setOpen} title="本地输入示例" description="关闭后再次打开，输入仍保留在本次页面内存中。">
        <Field label="展示输入">{control => <Textarea {...control} value={draft} onChange={event => setDraft(event.target.value)}/>}</Field>
      </Dialog>
    </section>
  </Surface>;
}
