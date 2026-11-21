/** @aiPurpose Demonstrate dense and narrow review layouts using canonical Frame and primitives. */
import { useId, useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, within } from "storybook/test";
import { AlertTriangleIcon, CheckIcon, FileCodeIcon, InboxIcon, MessageSquareIcon } from "lucide-react";
import { Alert, AlertDescription, AlertTitle, Badge, Button, Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle, Field, FieldDescription, FieldGroup, FieldLabel, ReviewWorkspaceFrame, Separator, Textarea } from "./index.js";

const examples = [
  { id: 'annotation-demo-1', title: '快速切换批注时，旧请求可能覆盖新选择', path: 'modules/product/workbench/src/features/context/annotation-context.tsx', status: '待处理', line: 'L42–L57', partial: true },
  { id: 'annotation-demo-2', title: '缺失截图时保留捕获版本，不展示当前页面', path: 'modules/sources/browser/src/capture/long-resource-name-for-layout-check.ts', status: '待验收', line: 'L108–L126', partial: false },
  { id: 'annotation-demo-3', title: '长路径在窄屏下应可完整阅读并复制', path: 'docs/设计与验收/项目审阅/历史证据/原始内容与处理记录.md', status: '已解决', line: 'L8–L12', partial: false },
];

function WorkspaceExample({ initiallySelected = true }: { initiallySelected?: boolean }) {
  const [selection, setSelection] = useState(initiallySelected ? examples[0]!.id : '');
  const [activePane, setActivePane] = useState<'queue' | 'detail'>(initiallySelected ? 'detail' : 'queue');
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [checked, setChecked] = useState(false);
  const [nav, setNav] = useState('本轮审阅');
  const inputId = useId();
  const selected = examples.find((row) => row.id === selection);
  const select = (id: string) => { setSelection(id); setActivePane('detail'); setChecked(false); };

  const header = <div className="flex flex-wrap items-center justify-between gap-3"><div><div className="wb-meta">iComment / 本机项目</div><h1 className="wb-page-title">工作台交互审阅</h1></div><div className="flex flex-wrap items-center gap-2"><Badge variant="outline">第 3 轮 · 示例</Badge><Badge variant="secondary">模拟数据</Badge></div></div>;
  const navigation = <div className="flex gap-1 min-[60rem]:flex-col">{['本轮审阅', '按资源', '待验收', '审阅包'].map((label) => <Button key={label} variant={nav === label ? 'secondary' : 'ghost'} onClick={() => setNav(label)} aria-current={nav === label ? 'page' : undefined}>{label}</Button>)}</div>;
  const queue = <div>
    <div className="flex flex-col gap-2 p-4"><h2 className="wb-section-title">{nav}</h2><p className="wb-meta">已加载 3 条 · 固定示例范围</p><p className="wb-meta">选择一条意见阅读历史上下文。</p></div>
    <Separator />
    <ul aria-label="示例批注" className="m-0 list-none p-0">{examples.map((row) => <li key={row.id}><Button variant="row" size="row" aria-current={selection === row.id ? 'true' : undefined} onClick={() => select(row.id)}><span className="flex min-w-0 flex-1 flex-col gap-2"><span className="wb-section-title">{row.title}</span><span className="wb-path">{row.path}</span><span className="flex flex-wrap items-center gap-2"><Badge variant={row.status === '已解决' ? 'success' : 'outline'}>{row.status}</Badge><span className="wb-meta">{row.line} · 版本 2</span></span></span></Button><Separator /></li>)}</ul>
    <div className="p-4"><p className="wb-meta">此处已到达示例末尾。生产列表使用服务返回的分页状态。</p></div>
  </div>;
  const detail = selected ? <article className="flex flex-col gap-6">
    <div className="flex flex-col gap-3"><div className="flex flex-wrap gap-2"><Badge variant="outline">捕获时版本 · v2</Badge><Badge variant={selected.status === '已解决' ? 'success' : 'secondary'}>处理：{selected.status}</Badge></div><h2 className="wb-page-title">{selected.title}</h2><p className="wb-path">{selected.path} · {selected.line}</p><p className="wb-reading">用户在列表中连续打开不同意见时，屏幕应始终显示当前选中条目的历史内容。请保留捕获时的版本与证据引用，并检查较慢请求返回后是否会改变当前阅读对象。</p></div>
    <Separator />
    <section className="flex flex-col gap-3" aria-labelledby="demo-context-heading"><div className="flex flex-wrap items-center justify-between gap-2"><h3 id="demo-context-heading" className="wb-section-title">捕获时上下文</h3><Badge variant="outline"><FileCodeIcon aria-hidden="true" />历史文本</Badge></div><pre className="wb-code"><code>{'42  const requestedId = selection.annotationId;\n43  const context = await readContext(basis);\n44  // 仅显示仍属于当前选择的响应\n45  if (requestedId === currentId) {\n46    setContext(context);\n47  }'}</code></pre><p className="wb-meta">这是设计场景示例，不是从项目读取的代码证据。</p>{selected.partial && <Alert variant="warning" role="status"><AlertTriangleIcon aria-hidden="true" /><AlertTitle>历史截图不可用</AlertTitle><AlertDescription>文本片段仍可阅读；截图缺失不代表批注不存在，也不会替换为当前页面。</AlertDescription></Alert>}</section>
    <Separator />
    <section className="flex flex-col gap-3"><h3 className="wb-section-title">继续核对</h3><p className="wb-reading">先阅读当前意见和依据，再整理需要补充的内容。下方只演示草稿保留，不会发送回复。</p><FieldGroup><Field><FieldLabel htmlFor={inputId}>未发送的回复</FieldLabel><Textarea id={inputId} value={drafts[selection] ?? ''} onChange={(event) => setDrafts({ ...drafts, [selection]: event.target.value })} aria-describedby={inputId + '-help'} placeholder="在这里输入，再返回列表或调整窗口宽度…" rows={3} /><FieldDescription id={inputId + '-help'}>每条示例意见的输入独立保留，窄屏返回不会丢失。</FieldDescription></Field></FieldGroup><div className="flex flex-wrap items-center gap-3"><Button variant="outline" onClick={() => setChecked(!checked)}><MessageSquareIcon data-icon="inline-start" aria-hidden="true" />{checked ? '取消示例核对' : '标记示例已阅读'}</Button>{checked && <Badge variant="success"><CheckIcon aria-hidden="true" />已阅读 · 仅演示</Badge>}</div></section>
  </article> : <Empty><EmptyHeader><EmptyMedia variant="icon"><InboxIcon aria-hidden="true" /></EmptyMedia><EmptyTitle>选择一条意见开始阅读</EmptyTitle><EmptyDescription>批注正文、捕获时上下文和后续操作会显示在这里。</EmptyDescription></EmptyHeader></Empty>;

  return <ReviewWorkspaceFrame header={header} navigation={navigation} queue={queue} detail={detail} activePane={activePane} onBackToQueue={() => setActivePane('queue')} />;
}

const meta = { title: 'Workbench/Frame', parameters: { layout: 'fullscreen' } } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

/** @aiPurpose Show readable dense content with long paths and a precise evidence gap. @aiUsage Select rows, edit drafts and resize without clearing either panel. */
export const DenseReview: Story = {
  render: () => <WorkspaceExample />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const queue = canvas.getByRole('region', { name: '批注列表' });
    if (window.matchMedia('(max-width: 59.999rem)').matches) return;
    await userEvent.click(within(queue).getByRole('button', { name: /缺失截图时保留捕获版本/ }));
    await expect(within(queue).getByRole('button', { name: /缺失截图时保留捕获版本/ })).toHaveAttribute('aria-current', 'true');
    await userEvent.type(canvas.getByRole('textbox', { name: '未发送的回复' }), '请核对截图缺失原因。');
  },
};

/** @aiPurpose Start in the list for narrow keyboard selection and return testing. @aiUsage At 390px select a row, type, return, and reopen; the draft survives. */
export const NarrowListAndDetail: Story = { render: () => <WorkspaceExample initiallySelected={false} /> };
