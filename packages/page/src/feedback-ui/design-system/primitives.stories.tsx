/** @aiPurpose Exercise canonical form and feedback primitives with explicit simulated outcomes. */
import { useId, useState, type FormEvent } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";
import { AlertTriangleIcon, CheckIcon, InboxIcon, SendIcon } from "lucide-react";
import { Alert, AlertDescription, AlertTitle, Badge, Button, Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle, Field, FieldDescription, FieldError, FieldGroup, FieldLabel, Skeleton, Spinner, Textarea } from "./index.js";

type DemoOutcome = 'unknown' | 'conflict' | 'confirmed';

function FormExample({ outcome = 'unknown' }: { outcome?: DemoOutcome }) {
  const id = useId();
  const [draft, setDraft] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [phase, setPhase] = useState<'editing' | 'pending' | DemoOutcome>('editing');
  const locked = phase === 'pending' || phase === 'unknown';
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!draft.trim()) { setInvalid(true); return; }
    setInvalid(false);
    setPhase('pending');
  };
  const reset = () => { setDraft(''); setInvalid(false); setPhase('editing'); };

  return (
    <section className="mx-auto flex max-w-2xl flex-col gap-6 p-6" aria-label="表单交互示例">
      <div>
        <h1 className="wb-page-title">回复输入与结果反馈</h1>
        <p className="wb-meta">组件演示 · 所有结果均为模拟，不会保存到项目。可重置并重复操作。</p>
      </div>
      <form onSubmit={submit} noValidate>
        <FieldGroup>
          <Field data-invalid={invalid} aria-busy={phase === 'pending'}>
            <FieldLabel htmlFor={id}>回复内容</FieldLabel>
            <Textarea id={id} value={draft} onChange={(event) => { setDraft(event.target.value); if (invalid) setInvalid(false); }} readOnly={locked} aria-invalid={invalid} aria-describedby={invalid ? id + '-error' : id + '-help'} placeholder="说明你检查过的内容，以及还需要补充的依据…" rows={4} />
            <FieldDescription id={id + '-help'}>输入会保留，直到操作结果得到确认。只读状态仍可选中复制。</FieldDescription>
            {invalid && <FieldError id={id + '-error'}>请先填写回复内容。</FieldError>}
          </Field>
          <Field orientation="horizontal">
            <Button type="submit" disabled={locked}>{phase === 'pending' ? <Spinner data-icon="inline-start" aria-hidden="true" /> : <SendIcon data-icon="inline-start" aria-hidden="true" />}{phase === 'pending' ? '正在发送' : '发送回复'}</Button>
            <span className="wb-meta" role="status">{phase === 'pending' ? '正在等待确认；请勿重复发送。' : ''}</span>
          </Field>
        </FieldGroup>
      </form>
      {phase === 'unknown' && <Alert variant="warning" role="status"><AlertTriangleIcon aria-hidden="true" /><AlertTitle>结果未知，输入已保留</AlertTitle><AlertDescription><p>回复可能已经保存。先核对原操作，再决定下一步。</p><Button variant="outline" onClick={() => setPhase('confirmed')}>模拟核对原操作</Button></AlertDescription></Alert>}
      {phase === 'conflict' && <Alert variant="destructive"><AlertTriangleIcon aria-hidden="true" /><AlertTitle>讨论已有新版本</AlertTitle><AlertDescription>本次回复没有覆盖新内容。输入仍在，请先重新阅读讨论。</AlertDescription></Alert>}
      {phase === 'confirmed' && <Alert variant="success" role="status"><CheckIcon aria-hidden="true" /><AlertTitle>模拟确认成功</AlertTitle><AlertDescription>示例输入保留供核对。生产业务组件应根据权威结果处理草稿。</AlertDescription></Alert>}
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" disabled={phase !== 'pending'} onClick={() => setPhase(outcome)}>返回模拟结果</Button>
        <Button variant="ghost" onClick={reset}>重置演示</Button>
      </div>
    </section>
  );
}

function FeedbackExample() {
  const [state, setState] = useState<'error' | 'loading' | 'empty'>('error');
  return (
    <section className="mx-auto flex max-w-2xl flex-col gap-6 p-6">
      <h1 className="wb-page-title">空数据、加载与失败</h1>
      <p className="wb-meta">模拟读取；失败不会呈现为「没有批注」。</p>
      {state === 'error' && <Alert variant="destructive"><AlertTriangleIcon aria-hidden="true" /><AlertTitle>暂时无法读取本轮批注</AlertTitle><AlertDescription><p>项目仍已选中；重试只重新读取这个范围。</p><Button variant="outline" onClick={() => setState('loading')}>重试读取</Button></AlertDescription></Alert>}
      {state === 'loading' && <div className="flex flex-col gap-3" role="status" aria-label="正在读取批注"><Skeleton className="h-5 w-3/4" /><Skeleton className="h-5 w-1/2" /><p>正在读取批注…</p><Button variant="outline" onClick={() => setState('empty')}>完成模拟读取</Button></div>}
      {state === 'empty' && <Empty><EmptyHeader><EmptyMedia variant="icon"><InboxIcon aria-hidden="true" /></EmptyMedia><EmptyTitle>本轮还没有批注</EmptyTitle><EmptyDescription>可以在已连接的 VSCode 或浏览器采集端添加意见，然后返回这里查看。</EmptyDescription></EmptyHeader><EmptyContent><Button variant="outline" onClick={() => setState('error')}>重置为读取失败</Button></EmptyContent></Empty>}
      <div className="flex flex-wrap gap-2" aria-label="相互独立的状态示例"><Badge variant="secondary">处理：待验收</Badge><Badge variant="warning">定位：需重新定位</Badge><Badge variant="outline">证据：部分可用</Badge></div>
    </section>
  );
}

const meta = { title: 'Design system/Interaction', parameters: { layout: 'fullscreen' } } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

/** @aiPurpose Reproduce validation, pending and unknown outcome. @aiUsage Continue with the simulated reconciliation button or reset. */
export const ValidationAndUnknown: Story = {
  render: () => <FormExample />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: '发送回复' }));
    await expect(canvas.getByText('请先填写回复内容。')).toBeVisible();
    await userEvent.type(canvas.getByRole('textbox', { name: '回复内容' }), '已核对捕获版本；仍需确认缺失截图。');
    await userEvent.click(canvas.getByRole('button', { name: '发送回复' }));
    await expect(canvas.getByRole('button', { name: '正在发送' })).toBeDisabled();
    await userEvent.click(canvas.getByRole('button', { name: '返回模拟结果' }));
    await expect(canvas.getByText('结果未知，输入已保留')).toBeVisible();
    await expect(canvas.getByRole('textbox')).toHaveValue('已核对捕获版本；仍需确认缺失截图。');
  },
};

/** @aiPurpose Show retained input when a version conflict rejects a command. @aiUsage Submit text and return the simulated result. */
export const VersionConflict: Story = { render: () => <FormExample outcome="conflict" /> };

/** @aiPurpose Exercise distinct failed, loading and confirmed-empty reading states. @aiUsage Retry then complete the simulated read. */
export const EmptyAndError: Story = {
  render: () => <FeedbackExample />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: '重试读取' }));
    await expect(canvas.getByRole('status', { name: '正在读取批注' })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: '完成模拟读取' }));
    await expect(canvas.getByText('本轮还没有批注')).toBeVisible();
  },
};
