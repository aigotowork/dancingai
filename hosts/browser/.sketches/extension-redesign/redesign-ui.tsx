import React, { useState } from 'react';
import {
  Folder, Plug, MessageSquare, List, Search, ChevronRight, ChevronDown, Image as ImageIcon, X, Plus,
  Check, AlertTriangle, Info, Clock, MapPin, Copy, ArrowLeft, Send, Loader2, Crosshair, Zap,
  Play, Lock, RefreshCw, Inbox, Layers, GitCompare, MousePointer2, Wrench, ShieldCheck, Bug,
  Lightbulb, HelpCircle, Camera, FileText, CircleDot, Circle, ChevronUp
} from 'lucide-react';

const cx = (...a: any[]) => a.filter(Boolean).join(' ');

/* ---------- 常量 ---------- */
const STAGES: any = {
  submitted: { label: '已提交', tone: 'slate', step: 1 },
  processing: { label: '处理中', tone: 'blue', step: 2 },
  verify: { label: '待验证', tone: 'amber', step: 3 },
  resolved: { label: '已解决', tone: 'green', step: 4 },
  reopened: { label: '重新打开', tone: 'red', step: 1 },
  archived: { label: '已归档', tone: 'slate', step: 4 },
};
const ACTIONS: any = {
  submitted: [['开始处理', 'processing'], ['归档', 'archived']],
  processing: [['提交待验证', 'verify'], ['归档', 'archived']],
  verify: [['归档', 'archived']],
  resolved: [['归档', 'archived']],
  reopened: [['开始处理', 'processing']],
  archived: [],
};
const KINDS: any = {
  bug: { label: 'Bug', icon: Bug, cls: 'text-red-600' },
  suggestion: { label: '建议', icon: Lightbulb, cls: 'text-blue-600' },
  question: { label: '疑问', icon: HelpCircle, cls: 'text-violet-600' },
};
const TONES: any = {
  slate: 'bg-slate-100 text-slate-700 border-slate-200',
  blue: 'bg-blue-50 text-blue-700 border-blue-200',
  amber: 'bg-amber-50 text-amber-800 border-amber-200',
  green: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  red: 'bg-red-50 text-red-700 border-red-200',
};
const LOCATE: any = {
  ok: ['可定位', 'text-emerald-600'],
  offline: ['原页面离线', 'text-slate-500'],
  gone: ['目标已移除', 'text-amber-600'],
};

const INITIAL_ISSUES = [
  {
    id: 1, title: '金额不够醒目', kind: 'bug', target: 'PriceTag', url: '/checkout', stage: 'verify', version: 4,
    time: '2 小时前', locate: 'ok', issueStatus: 'open', evidenceAt: '10-06 09:20', partial: true, hasThread: true,
    thread: [
      { who: '张三', at: '09:21', text: '金额字号偏小,在促销背景下几乎看不见。' },
      { who: 'Agent', at: '09:40', text: '已将字号调整为 24px 并加粗,请验证。' },
    ],
  },
  {
    id: 2, title: '按钮颜色建议', kind: 'suggestion', target: 'PayButton', url: '/cart', stage: 'submitted', version: 1,
    time: '昨天', locate: 'offline', issueStatus: 'open', evidenceAt: '10-05 16:02', partial: false, hasThread: false, thread: [],
  },
  {
    id: 3, title: '标题文案是否需要改?', kind: 'question', target: 'Header', url: '/checkout', stage: 'processing', version: 2,
    time: '3 天前', locate: 'gone', issueStatus: 'resolved', evidenceAt: '10-03 11:30', partial: false, hasThread: true,
    thread: [{ who: '李四', at: '10-03', text: '"确认订单"和"结算"哪个更合适?' }],
  },
];

const TREE = [
  { id: 'app', name: 'App', depth: 0, kids: true },
  { id: 'page', name: 'CheckoutPage', depth: 1, kids: true },
  { id: 'header', name: 'Header', depth: 2, kids: false },
  { id: 'price', name: 'PriceTag', depth: 2, kids: false, state: true, err: true },
  { id: 'pay', name: 'PayButton', depth: 2, kids: false, ops: true },
];

/* ---------- 小组件 ---------- */
const Pill = ({ tone = 'slate', children, icon: Icon }: any) => (
  <span className={cx('inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium', TONES[tone])}>
    {Icon && <Icon size={12} />}{children}
  </span>
);

const Banner = ({ tone, icon: Icon, title, children, actions }: any) => (
  <div className={cx('rounded-lg border p-3 text-sm', TONES[tone])}>
    <div className="flex items-start gap-2">
      <Icon size={16} className="mt-0.5 shrink-0" />
      <div className="flex-1">
        <div className="font-medium">{title}</div>
        {children && <div className="mt-0.5 text-xs opacity-90">{children}</div>}
        {actions && <div className="mt-2 flex gap-2">{actions}</div>}
      </div>
    </div>
  </div>
);

const Btn = ({ variant = 'ghost', className, disabled, ...p }: any) => (
  <button
    disabled={disabled}
    className={cx(
      'inline-flex items-center justify-center gap-1 rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
      variant === 'primary' && 'bg-indigo-600 text-white hover:bg-indigo-700',
      variant === 'outline' && 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50',
      variant === 'ghost' && 'text-slate-600 hover:bg-slate-100',
      variant === 'danger' && 'bg-red-600 text-white hover:bg-red-700',
      disabled && 'cursor-not-allowed opacity-50',
      className
    )}
    {...p}
  />
);

const Section = ({ title, hint, children }: any) => (
  <div className="space-y-2">
    <div className="flex items-center justify-between">
      <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</div>
      {hint && <div className="text-xs text-slate-400">{hint}</div>}
    </div>
    {children}
  </div>
);

/* ---------- 主应用 ---------- */
export default function App() {
  // 演示控制
  const [runtime, setRuntime] = useState(true);
  const [outcome, setOutcome] = useState('confirmed');
  const [conflictNext, setConflictNext] = useState(false);

  // 全局
  const [tab, setTab] = useState('feedback');
  const [project, setProject] = useState('storefront-web');
  const [trayOpen, setTrayOpen] = useState(false);

  // 选择
  const [selecting, setSelecting] = useState(false);
  const [mode, setMode] = useState('component');
  const [hover, setHover] = useState<string | null>(null);
  const [target, setTarget] = useState<any>(null);
  const [stale, setStale] = useState(false);

  // 编辑器
  const [kind, setKind] = useState('bug');
  const [text, setText] = useState('');
  const [refs, setRefs] = useState<string[]>([]);
  const [accepted, setAccepted] = useState(false);
  const [submit, setSubmit] = useState('idle');

  // 意见
  const [issues, setIssues] = useState<any[]>(INITIAL_ISSUES);
  const [scope, setScope] = useState('page');
  const [openId, setOpenId] = useState<number | null>(null);
  const [reply, setReply] = useState('');
  const [conflict, setConflict] = useState(false);
  const [copied, setCopied] = useState(false);
  const [creating, setCreating] = useState(false);

  // 检查
  const [sub, setSub] = useState('component');
  const [selComp, setSelComp] = useState<any>(TREE[3]);
  const [compTab, setCompTab] = useState('overview');
  const [sampled, setSampled] = useState<string | null>(null);

  const modes = runtime
    ? [['component', '组件'], ['region', '区域'], ['page', '整页'], ['text', '文字']]
    : [['text', '文字'], ['region', '区域'], ['page', '整页']];

  const pick = (name: string, isComp: boolean) => {
    if (!selecting) return;
    let t: any = null;
    if (mode === 'page') t = { type: 'page', name: '整个页面' };
    else if (mode === 'region') t = { type: 'region', name: '框选区域 320×120' };
    else if (mode === 'component' && isComp) t = { type: 'component', name };
    else if (mode === 'text' && !isComp) t = { type: 'text', name: `“${name}”` };
    if (!t) return;
    setTarget({ ...t, url: '/checkout', at: '刚刚' });
    setStale(false);
    setSelecting(false);
    setTab('feedback');
    setSubmit('idle');
  };

  const gaps = !target
    ? []
    : runtime
    ? [
        ['ok', '现场截图', target.type === 'component' ? '组件区域' : '可见区域'],
        ['part', '组件状态', '部分可用:仅具名状态'],
        ['miss', '网络事件', '页面未提供采集器'],
      ]
    : [
        ['ok', '文字与页面上下文', '已取得'],
        ['part', '页面截图', '仅当前可见区域'],
        ['miss', '组件状态', '页面未接入 Runtime'],
      ];
  const hasGap = gaps.some((g) => g[0] !== 'ok');

  const doSubmit = () => {
    setSubmit('submitting');
    setTimeout(() => {
      setSubmit(outcome);
      if (outcome === 'confirmed') {
        setIssues((l) => [
          {
            id: Date.now(), title: text.slice(0, 14) || '新意见', kind, target: target.name, url: '/checkout',
            stage: 'submitted', version: 1, time: '刚刚', locate: 'ok', issueStatus: 'open',
            evidenceAt: '刚刚', partial: true, hasThread: false, thread: [],
          },
          ...l,
        ]);
      }
    }, 800);
  };

  const resolveUnknown = () => {
    setSubmit('submitting');
    setTimeout(() => setSubmit('confirmed'), 700);
  };

  const resetEditor = () => {
    setText(''); setRefs([]); setTarget(null); setAccepted(false); setSubmit('idle');
  };

  const issue = issues.find((i) => i.id === openId);
  const updateIssue = (patch: any) => setIssues((l) => l.map((i) => (i.id === openId ? { ...i, ...patch } : i)));

  const sendReply = () => {
    if (!reply.trim()) return;
    if (conflictNext) {
      setConflict(true);
      setConflictNext(false);
      return;
    }
    updateIssue({ thread: [...issue.thread, { who: '我', at: '刚刚', text: reply }], version: issue.version + 1 });
    setReply('');
  };
  const loadLatest = () => {
    updateIssue({
      version: issue.version + 1,
      thread: [...issue.thread, { who: '王五', at: '刚刚', text: '我已补充了新的设计稿,请参考。' }],
    });
    setConflict(false);
  };

  const visible = issues.filter((i) => scope === 'all' || (scope === 'page' ? i.url === '/checkout' : true));

  const trayItems: any[] = [];
  if (text && submit !== 'confirmed') trayItems.push({ k: 'draft', label: `草稿:${text.slice(0, 12)}…`, act: '继续编辑', go: () => setTab('feedback') });
  if (submit === 'unknown') trayItems.push({ k: 'unknown', label: '一条提交结果未知', act: '核对结果', go: () => setTab('feedback') });
  if (stale) trayItems.push({ k: 'stale', label: '草稿目标已失效', act: '重新选择', go: () => setTab('feedback') });
  if (reply && conflict) trayItems.push({ k: 'conf', label: '回复草稿遇到版本冲突', act: '读取最新', go: () => { setTab('issues'); } });

  return (
    <div className="flex h-screen flex-col bg-slate-100 text-slate-800">
      {/* 演示控制条 */}
      <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 bg-slate-900 px-4 py-2 text-xs text-slate-200">
        <span className="font-semibold text-white">演示控制</span>
        <label className="flex items-center gap-1">
          页面类型
          <select className="rounded bg-slate-700 px-1 py-0.5" value={runtime ? 'rt' : 'plain'} onChange={(e) => { setRuntime(e.target.value === 'rt'); setMode(e.target.value === 'rt' ? 'component' : 'text'); setSub('component'); }}>
            <option value="rt">Runtime 在线</option>
            <option value="plain">普通网页</option>
          </select>
        </label>
        <label className="flex items-center gap-1">
          提交结果
          <select className="rounded bg-slate-700 px-1 py-0.5" value={outcome} onChange={(e) => setOutcome(e.target.value)}>
            <option value="confirmed">已确认</option>
            <option value="rejected">明确拒绝</option>
            <option value="unknown">结果未知</option>
          </select>
        </label>
        <label className="flex items-center gap-1">
          <input type="checkbox" checked={conflictNext} onChange={(e) => setConflictNext(e.target.checked)} />
          下次回复触发版本冲突
        </label>
        <button className="rounded bg-slate-700 px-2 py-0.5 hover:bg-slate-600" onClick={() => target && setStale(true)}>
          模拟页面刷新(目标消失)
        </button>
      </div>

      <div className="flex min-h-0 flex-1">
        {/* ---------- 模拟网页 ---------- */}
        <div className="relative flex-1 overflow-auto p-6">
          {selecting && (
            <div className="absolute left-1/2 top-3 z-10 flex -translate-x-1/2 items-center gap-1 rounded-full border border-indigo-200 bg-white px-2 py-1 shadow-lg">
              <MousePointer2 size={14} className="text-indigo-600" />
              {modes.map(([k, l]) => (
                <button key={k} onClick={() => setMode(k)} className={cx('rounded-full px-3 py-1 text-xs font-medium', mode === k ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-100')}>
                  {l}
                </button>
              ))}
              <button onClick={() => setSelecting(false)} className="ml-1 rounded-full px-2 py-1 text-xs text-slate-500 hover:bg-slate-100">Esc 取消</button>
            </div>
          )}
          <div className={cx('mx-auto max-w-xl rounded-xl bg-white p-6 shadow-sm', selecting && 'cursor-crosshair')}>
            <div
              onMouseEnter={() => setHover('Header')} onMouseLeave={() => setHover(null)}
              onClick={() => pick('Header', true)}
              className={cx('relative rounded p-2', selecting && hover === 'Header' && 'outline outline-2 outline-indigo-500')}
            >
              {selecting && hover === 'Header' && <Tag text="Header · 组件" />}
              <h1 className="text-xl font-bold" onClick={(e) => { if (mode === 'text') { e.stopPropagation(); pick('确认订单', false); } }}>确认订单</h1>
            </div>
            <p className="mt-3 px-2 text-sm text-slate-500" onClick={() => pick('请核对商品与金额', false)}>请核对商品与金额</p>

            <div className="mt-6 flex items-center justify-between rounded-lg bg-orange-50 p-4">
              <span className="text-sm">应付金额</span>
              <div
                onMouseEnter={() => setHover('PriceTag')} onMouseLeave={() => setHover(null)}
                onClick={() => pick('PriceTag', true)}
                className={cx('relative rounded px-2 py-1', selecting && hover === 'PriceTag' && 'outline outline-2 outline-indigo-500')}
              >
                {selecting && hover === 'PriceTag' && <Tag text="PriceTag · 组件" />}
                <span className="text-sm text-slate-600">¥128.00</span>
                {!stale && issues.some((i) => i.locate === 'ok') && (
                  <span className="absolute -right-3 -top-3 flex h-5 w-5 items-center justify-center rounded-full bg-indigo-600 text-xs text-white">1</span>
                )}
              </div>
            </div>

            <div className="mt-6 flex justify-end">
              <div
                onMouseEnter={() => setHover('PayButton')} onMouseLeave={() => setHover(null)}
                onClick={() => pick('PayButton', true)}
                className={cx('relative rounded', selecting && hover === 'PayButton' && 'outline outline-2 outline-indigo-500')}
              >
                {selecting && hover === 'PayButton' && <Tag text="PayButton · 组件" />}
                <div className="rounded-md bg-orange-500 px-6 py-2 text-sm font-medium text-white">立即支付</div>
              </div>
            </div>
          </div>
          <p className="mt-4 text-center text-xs text-slate-400">↑ 模拟业务网页(/checkout)。点右侧“选择对象”后可在此处点选。</p>
        </div>

        {/* ---------- 侧边栏 ---------- */}
        <aside className="flex w-96 shrink-0 flex-col border-l border-slate-200 bg-white">
          {/* 顶栏 */}
          <div className="flex items-center gap-2 border-b border-slate-200 px-3 py-2">
            <Folder size={16} className="text-slate-500" />
            <select value={project} onChange={(e) => setProject(e.target.value)} className="flex-1 rounded border-0 bg-transparent text-sm font-semibold focus:outline-none">
              <option value="storefront-web">storefront-web</option>
              <option value="admin-console">admin-console</option>
            </select>
            <span className="flex items-center gap-1 text-xs text-slate-500" title={runtime ? '服务与 Runtime 均在线' : '仅服务在线'}>
              <span className={cx('h-2 w-2 rounded-full', runtime ? 'bg-emerald-500' : 'bg-amber-400')} />
              {runtime ? '已连接' : '仅服务'}
            </span>
          </div>
          {/* 上下文条 */}
          <div className="flex items-center justify-between bg-slate-50 px-3 py-1.5 text-xs text-slate-500">
            <span className="truncate">localhost:3000/checkout</span>
            <Pill tone={runtime ? 'green' : 'slate'}>{runtime ? 'Runtime 在线' : '普通网页'}</Pill>
          </div>

          {/* 主标签 */}
          <div className="flex border-b border-slate-200">
            {[['feedback', '反馈', MessageSquare], ['issues', '意见', List], ['inspect', '检查', Search]].map(([k, l, I]: any) => (
              <button key={k} onClick={() => { setTab(k); setOpenId(null); }}
                className={cx('flex flex-1 items-center justify-center gap-1 border-b-2 py-2.5 text-sm font-medium',
                  tab === k ? 'border-indigo-600 text-indigo-600' : 'border-transparent text-slate-500 hover:text-slate-700')}>
                <I size={15} />{l}
              </button>
            ))}
          </div>

          {/* 内容 */}
          <div className="flex-1 space-y-4 overflow-y-auto p-4">
            {/* ===== 反馈 ===== */}
            {tab === 'feedback' && (
              <>
                {submit === 'confirmed' ? (
                  <div className="space-y-3">
                    <Banner tone="green" icon={Check} title="意见已保存" actions={
                      <>
                        <Btn variant="outline" onClick={() => { setTab('issues'); setScope('page'); resetEditor(); }}>查看记录</Btn>
                        <Btn variant="outline" onClick={resetEditor}>再提一条</Btn>
                      </>
                    }>
                      现场记录已保存。如有资料缺口,可在记录详情中查看。
                    </Banner>
                    {hasGap && <Banner tone="amber" icon={AlertTriangle} title="部分资料未保存">{gaps.filter((g) => g[0] !== 'ok').map((g) => g[1]).join('、')} 未取得,不影响意见本身。</Banner>}
                  </div>
                ) : (
                  <>
                    {submit === 'rejected' && <Banner tone="red" icon={X} title="提交被拒绝,未保存">服务端认为“意见正文”过短,请补充后重试。内容已保留。</Banner>}
                    {submit === 'unknown' && (
                      <Banner tone="amber" icon={AlertTriangle} title="不确定是否已保存"
                        actions={<Btn variant="primary" onClick={resolveUnknown}>核对结果</Btn>}>
                        网络中断,结果未知。表单已锁定,不会重新提交,避免重复。
                      </Banner>
                    )}
                    {stale && <Banner tone="amber" icon={AlertTriangle} title="原目标已不在页面上"
                      actions={<><Btn variant="outline" onClick={() => { setStale(false); setSelecting(true); }}>重新选择</Btn><Btn variant="outline" onClick={() => { setTarget({ type: 'page', name: '整个页面', url: '/checkout', at: '刚刚' }); setStale(false); }}>改为页面级意见</Btn></>}>
                      页面已刷新。草稿保留,不会自动转移到新对象。
                    </Banner>}

                    <fieldset disabled={submit === 'unknown' || submit === 'submitting'} className="space-y-4">
                      <Section title="① 目标">
                        {target ? (
                          <div className={cx('flex items-center justify-between rounded-lg border p-3', stale ? 'border-amber-300 bg-amber-50' : 'border-slate-200')}>
                            <div>
                              <div className="flex items-center gap-1 text-sm font-medium"><Crosshair size={14} className="text-indigo-600" />{target.name}
                                <span className="text-xs font-normal text-slate-400">{{ component: '组件', text: '文字', region: '区域', page: '页面' }[target.type as string]}</span></div>
                              <div className="mt-0.5 text-xs text-slate-500">{target.url} · {target.at}选择</div>
                            </div>
                            <Btn variant="outline" onClick={() => setSelecting(true)}>重选</Btn>
                          </div>
                        ) : (
                          <button onClick={() => setSelecting(true)} className="flex w-full items-center justify-center gap-2 rounded-lg border-2 border-dashed border-slate-300 py-5 text-sm text-slate-500 hover:border-indigo-400 hover:text-indigo-600">
                            <MousePointer2 size={16} />选择对象(文字 / 组件 / 区域 / 整页)
                          </button>
                        )}
                      </Section>

                      <Section title="② 意见">
                        <div className="flex gap-2">
                          {Object.entries(KINDS).map(([k, v]: any) => (
                            <button key={k} onClick={() => setKind(k)} className={cx('flex flex-1 items-center justify-center gap-1 rounded-md border py-1.5 text-sm', kind === k ? 'border-indigo-500 bg-indigo-50 font-medium text-indigo-700' : 'border-slate-200 text-slate-600')}>
                              <v.icon size={14} className={v.cls} />{v.label}
                            </button>
                          ))}
                        </div>
                        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} placeholder="例如:这个金额不够醒目…"
                          className="w-full resize-none rounded-md border border-slate-300 p-2 text-sm focus:border-indigo-500 focus:outline-none" />
                      </Section>

                      <Section title="③ 参考图" hint={`${refs.length}/4 · PNG/JPEG/WebP`}>
                        <div className="flex flex-wrap gap-2">
                          {refs.map((r, i) => (
                            <div key={i} className="relative flex h-16 w-16 flex-col items-center justify-center rounded-md border border-violet-200 bg-violet-50">
                              <ImageIcon size={18} className="text-violet-400" />
                              <span className="mt-1 text-xs text-violet-600">参考图</span>
                              <button onClick={() => setRefs(refs.filter((_, j) => j !== i))} className="absolute -right-1.5 -top-1.5 rounded-full bg-slate-700 p-0.5 text-white"><X size={10} /></button>
                            </div>
                          ))}
                          {refs.length < 4 && (
                            <button onClick={() => setRefs([...refs, `ref-${refs.length + 1}.png`])} className="flex h-16 w-16 flex-col items-center justify-center rounded-md border border-dashed border-slate-300 text-slate-400 hover:text-indigo-600">
                              <Plus size={18} /><span className="text-xs">粘贴/选择</span>
                            </button>
                          )}
                        </div>
                        <p className="text-xs text-slate-400">参考图表示期望效果,与现场截图分开保存。</p>
                      </Section>

                      <Section title="④ 将保存的资料">
                        {gaps.length === 0 ? <p className="text-xs text-slate-400">选择目标后显示将取得的资料。</p> : (
                          <div className="space-y-1.5 rounded-lg border border-slate-200 p-2">
                            {gaps.map(([s, n, d]: any) => (
                              <div key={n} className="flex items-center gap-2 text-sm">
                                {s === 'ok' && <Check size={14} className="text-emerald-600" />}
                                {s === 'part' && <CircleDot size={14} className="text-amber-500" />}
                                {s === 'miss' && <X size={14} className="text-slate-400" />}
                                <span className={s === 'miss' ? 'text-slate-400' : ''}>{n}</span>
                                <span className="ml-auto text-xs text-slate-400">{d}</span>
                              </div>
                            ))}
                          </div>
                        )}
                        {hasGap && (
                          <label className="flex items-center gap-2 text-xs text-slate-600">
                            <input type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} />
                            我了解以上资料缺口
                          </label>
                        )}
                      </Section>
                    </fieldset>

                    <div className="flex gap-2">
                      <Btn variant="outline" className="flex-1" onClick={resetEditor} disabled={submit === 'unknown'}>清空</Btn>
                      <Btn variant="primary" className="flex-1"
                        disabled={!target || stale || !text.trim() || (hasGap && !accepted) || submit === 'unknown' || submit === 'submitting'}
                        onClick={doSubmit}>
                        {submit === 'submitting' ? <><Loader2 size={14} className="animate-spin" />处理中</> : '提交意见'}
                      </Btn>
                    </div>
                  </>
                )}
              </>
            )}

            {/* ===== 意见 列表 ===== */}
            {tab === 'issues' && !issue && (
              <>
                <div className="flex rounded-md bg-slate-100 p-0.5 text-sm">
                  {[['page', '本页'], ['session', '本会话'], ['all', '全项目']].map(([k, l]) => (
                    <button key={k} onClick={() => setScope(k)} className={cx('flex-1 rounded py-1', scope === k ? 'bg-white font-medium shadow-sm' : 'text-slate-500')}>{l}</button>
                  ))}
                </div>
                <div className="flex gap-2 text-xs">
                  <select className="flex-1 rounded border border-slate-300 px-2 py-1"><option>状态:全部</option><option>待验证</option><option>处理中</option></select>
                  <select className="flex-1 rounded border border-slate-300 px-2 py-1"><option>类型:全部</option><option>Bug</option><option>建议</option><option>疑问</option></select>
                </div>
                {visible.length === 0 ? (
                  <div className="py-10 text-center text-sm text-slate-400"><Inbox className="mx-auto mb-2" />该范围暂无已保存意见</div>
                ) : visible.map((i) => {
                  const K = KINDS[i.kind];
                  return (
                    <button key={i.id} onClick={() => { setOpenId(i.id); setConflict(false); }} className="w-full rounded-lg border border-slate-200 p-3 text-left hover:border-indigo-300 hover:bg-slate-50">
                      <div className="flex items-start justify-between gap-2">
                        <div className="text-sm font-medium">{i.title}</div>
                        <Pill tone={STAGES[i.stage].tone}>{STAGES[i.stage].label}</Pill>
                      </div>
                      <div className="mt-1 flex items-center gap-1 text-xs text-slate-500">
                        <K.icon size={12} className={K.cls} />{K.label} · {i.target} · {i.url}
                      </div>
                      <div className="mt-1.5 flex items-center justify-between text-xs">
                        <span className={cx('flex items-center gap-1', LOCATE[i.locate][1])}><MapPin size={12} />{LOCATE[i.locate][0]}</span>
                        <span className="text-slate-400">{i.thread.length} 条回复 · {i.time}</span>
                      </div>
                    </button>
                  );
                })}
                <p className="text-center text-xs text-slate-400">已加载 {visible.length} 条 · <button className="text-indigo-600">加载更多</button></p>
              </>
            )}

            {/* ===== 意见 详情 ===== */}
            {tab === 'issues' && issue && (
              <>
                <button onClick={() => setOpenId(null)} className="flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft size={14} />返回列表</button>
                <div>
                  <h2 className="text-base font-semibold">{issue.title}</h2>
                  <div className="mt-1 flex items-center gap-2">
                    <Pill tone={STAGES[issue.stage].tone}>{STAGES[issue.stage].label}</Pill>
                    <span className="text-xs text-slate-400">版本 v{issue.version}</span>
                  </div>
                  {/* 阶段进度 */}
                  <div className="mt-2 flex gap-1">
                    {[1, 2, 3, 4].map((n) => <div key={n} className={cx('h-1 flex-1 rounded', n <= STAGES[issue.stage].step ? 'bg-indigo-500' : 'bg-slate-200')} />)}
                  </div>
                  <div className="mt-1 flex justify-between text-xs text-slate-400"><span>提交</span><span>处理</span><span>待验证</span><span>解决</span></div>
                </div>

                <Section title="现场(当时保存,不随讨论改变)" hint={<span className="flex items-center gap-1"><Camera size={11} />{issue.evidenceAt}</span>}>
                  <div className="rounded-lg border border-slate-200 p-3 text-sm">
                    <div className="font-medium">{issue.target} <span className="text-xs font-normal text-slate-400">{issue.url}</span></div>
                    <div className="mt-2 flex gap-2">
                      <div className="flex h-14 w-20 items-center justify-center rounded border border-slate-200 bg-slate-50 text-xs text-slate-400"><Camera size={14} className="mr-1" />现场截图</div>
                      <div className="flex h-14 w-14 items-center justify-center rounded border border-violet-200 bg-violet-50 text-xs text-violet-600">参考图</div>
                    </div>
                    {issue.partial && <p className="mt-2 flex items-center gap-1 text-xs text-amber-700"><AlertTriangle size={12} />截图仅覆盖组件上半部分,并非完整截图</p>}
                    <div className="mt-2 flex items-center justify-between">
                      <Btn variant="outline" disabled={issue.locate !== 'ok'} className="text-xs"><MapPin size={12} />在页面中定位</Btn>
                      {issue.locate !== 'ok' && <span className="text-xs text-slate-400">{issue.locate === 'offline' ? '原页面不在线' : '目标已从页面移除'}</span>}
                    </div>
                    <div className="mt-3 flex items-center gap-2 border-t border-slate-100 pt-2 text-xs text-slate-500">
                      记录状态:
                      <button onClick={() => updateIssue({ issueStatus: issue.issueStatus === 'open' ? 'resolved' : 'open' })} className="flex items-center gap-1 rounded border border-slate-300 px-1.5 py-0.5 hover:bg-slate-50">
                        {issue.issueStatus === 'open' ? <><Circle size={10} className="text-red-500" />待处理</> : <><Check size={10} className="text-emerald-600" />已处理 · 点击重开</>}
                      </button>
                    </div>
                  </div>
                </Section>

                <Section title="讨论(最新)">
                  {!issue.hasThread && !creating ? (
                    <div className="rounded-lg border border-dashed border-slate-300 p-3 text-center text-sm text-slate-500">
                      尚未建立协作讨论
                      <div className="mt-2"><Btn variant="outline" onClick={() => setCreating(true)}>建立讨论</Btn></div>
                    </div>
                  ) : creating ? (
                    <Banner tone="blue" icon={Info} title="确认建立讨论" actions={
                      <><Btn variant="primary" onClick={() => { updateIssue({ hasThread: true }); setCreating(false); }}>确认建立</Btn><Btn variant="outline" onClick={() => setCreating(false)}>取消</Btn></>}>
                      将把该现场记录关联到新的协作讨论。{issue.partial ? '截图仅部分覆盖,缺口将一并带入。' : ''}
                    </Banner>
                  ) : (
                    <>
                      <div className="space-y-2">
                        {issue.thread.map((m: any, i: number) => (
                          <div key={i} className={cx('rounded-lg p-2 text-sm', m.who === 'Agent' ? 'bg-indigo-50' : 'bg-slate-50')}>
                            <div className="flex items-center justify-between text-xs text-slate-500">
                              <span className="font-medium">{m.who === 'Agent' ? '🤖 Agent' : m.who}</span><span><Clock size={10} className="mr-0.5 inline" />{m.at}</span>
                            </div>
                            <div className="mt-0.5">{m.text}</div>
                          </div>
                        ))}
                        {issue.thread.length === 0 && <p className="text-xs text-slate-400">暂无回复</p>}
                      </div>
                      {conflict && (
                        <Banner tone="red" icon={AlertTriangle} title={`他人已更新到 v${issue.version + 1}`}
                          actions={<Btn variant="outline" onClick={loadLatest}><RefreshCw size={12} />查看最新</Btn>}>
                          你的回复草稿已保留,读完新版本后再决定是否发送。
                        </Banner>
                      )}
                      <textarea value={reply} onChange={(e) => setReply(e.target.value)} rows={2} placeholder="回复…" className="w-full resize-none rounded-md border border-slate-300 p-2 text-sm focus:border-indigo-500 focus:outline-none" />
                      <Btn variant="primary" onClick={sendReply} disabled={!reply.trim() || conflict}><Send size={13} />发送</Btn>
                    </>
                  )}
                </Section>

                <Section title="处理">
                  <div className="flex flex-wrap gap-2">
                    {ACTIONS[issue.stage].map(([l, to]: any) => (
                      <Btn key={l} variant="outline" onClick={() => updateIssue({ stage: to, version: issue.version + 1 })}>{l}</Btn>
                    ))}
                    <Btn variant="outline" disabled title="需要人工验证接口"><ShieldCheck size={13} />标记为已验证</Btn>
                  </div>
                  <p className="text-xs text-slate-400">“提交待验证”不等于已验证通过。人工验证需接口支持。</p>
                  <div className="flex items-center gap-2">
                    <Btn variant="ghost" onClick={() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }}><Copy size={13} />{copied ? '已复制' : '复制引用'}</Btn>
                    <span className="text-xs text-slate-400">复制不等于已交给 Agent</span>
                  </div>
                </Section>
              </>
            )}

            {/* ===== 检查 ===== */}
            {tab === 'inspect' && !runtime && (
              <div className="py-12 text-center text-sm text-slate-500">
                <Plug className="mx-auto mb-2 text-slate-300" size={32} />
                此页面未接入检查运行时
                <div className="mt-1 text-xs text-slate-400">反馈与历史意见仍可正常使用。</div>
              </div>
            )}
            {tab === 'inspect' && runtime && (
              <>
                <div className="flex rounded-md bg-slate-100 p-0.5 text-sm">
                  {[['component', '组件', Layers], ['audit', '检查', ShieldCheck], ['compare', '比较', GitCompare], ['ops', '操作', Wrench]].map(([k, l, I]: any) => (
                      <button key={k} onClick={() => setSub(k)} className={cx('flex flex-1 items-center justify-center gap-1 rounded py-1', sub === k ? 'bg-white font-medium shadow-sm' : 'text-slate-500')}>
                        <I size={13} />{l}
                      </button>
                    ))}
                  </div>

                  {/* --- 组件 --- */}
                  {sub === 'component' && (
                    <>
                      <div className="relative">
                        <Search size={14} className="absolute left-2 top-2.5 text-slate-400" />
                        <input placeholder="搜索组件" className="w-full rounded-md border border-slate-300 py-2 pl-7 pr-2 text-sm focus:border-indigo-500 focus:outline-none" />
                      </div>
                      <div className="flex gap-2 text-xs">
                        <span className="rounded-full border border-slate-300 px-2 py-0.5">有状态</span>
                        <span className="rounded-full border border-slate-300 px-2 py-0.5">有操作</span>
                        <button onClick={() => setSelecting(true)} className="ml-auto flex items-center gap-1 text-indigo-600"><Crosshair size={12} />在页面上点选</button>
                      </div>
                      <div className="rounded-lg border border-slate-200 py-1">
                        {TREE.map((n) => (
                          <button key={n.id} onClick={() => { setSelComp(n); setSampled(null); }}
                            style={{ paddingLeft: 8 + n.depth * 16 }}
                            className={cx('flex w-full items-center gap-1 py-1.5 pr-2 text-left text-sm hover:bg-slate-50', selComp.id === n.id && 'bg-indigo-50 text-indigo-700')}>
                            {n.kids ? <ChevronDown size={13} /> : <span className="w-3" />}
                            <span className="font-medium">{n.name}</span>
                            <span className="ml-auto flex gap-1">
                              {n.state && <Zap size={12} className="text-amber-500" />}
                              {n.err && <AlertTriangle size={12} className="text-red-500" />}
                              {n.ops && <Wrench size={12} className="text-slate-400" />}
                            </span>
                          </button>
                        ))}
                      </div>
                      <p className="text-center text-xs text-slate-400">已显示 {TREE.length} 个 · 完整 · <button className="text-indigo-600">续读</button></p>

                      <div className="rounded-lg border border-slate-200 p-3">
                        <div className="flex items-center justify-between">
                          <div className="font-semibold">{selComp.name}</div>
                          <span className="text-xs text-slate-400">App › CheckoutPage › {selComp.name}</span>
                        </div>
                        <div className="mt-2 flex gap-1 border-b border-slate-100 text-xs">
                          {[['overview', '概览'], ['state', '状态'], ['source', '源码'], ['style', '样式']].map(([k, l]) => (
                            <button key={k} onClick={() => { setCompTab(k); setSampled(null); }} className={cx('px-2 py-1', compTab === k ? 'border-b-2 border-indigo-600 font-medium text-indigo-600' : 'text-slate-500')}>{l}</button>
                          ))}
                        </div>
                        <div className="mt-3 text-sm">
                          {compTab === 'overview' && (
                            <ul className="space-y-1 text-xs text-slate-600">
                              <li>子组件:{selComp.kids ? '有' : '无'}</li>
                              <li>具名状态:{selComp.state ? '有' : '无'}</li>
                              <li>声明操作:{selComp.ops ? '有' : '无'}</li>
                              <li>相关异常:{selComp.err ? '1 条' : '无'}</li>
                            </ul>
                          )}
                          {compTab !== 'overview' && !sampled && (
                            <div className="text-center">
                              <p className="mb-2 text-xs text-slate-500">点击后才会读取,不会自动采集。</p>
                              <Btn variant="outline" onClick={() => setSampled('09:51')}>读取{{ state: '状态', source: '源码位置', style: '样式' }[compTab as string]}</Btn>
                            </div>
                          )}
                          {compTab === 'state' && sampled && (
                            selComp.state ? (
                              <div>
                                <div className="mb-1 flex items-center justify-between text-xs text-slate-400"><span>采样于 {sampled}</span><button onClick={() => setSampled('09:52')} className="flex items-center gap-1 text-indigo-600"><RefreshCw size={11} />刷新</button></div>
                                <pre className="rounded bg-slate-50 p-2 text-xs">{`price: 128\ncurrency: "CNY"\nhighlight: false`}</pre>
                              </div>
                            ) : <p className="text-xs text-slate-400">该组件未提供具名状态(能力缺失,并非读取失败)。</p>
                          )}
                          {compTab === 'source' && sampled && <p className="rounded bg-slate-50 p-2 font-mono text-xs">src/components/{selComp.name}.tsx:24</p>}
                          {compTab === 'style' && sampled && <pre className="rounded bg-slate-50 p-2 text-xs">{`font-size: 14px\ncolor: #475569\n来源: .price-tag (global.css:88)`}</pre>}
                        </div>
                        <div className="mt-3 flex gap-2">
                          <Btn variant="primary" className="flex-1" onClick={() => { setTarget({ type: 'component', name: selComp.name, url: '/checkout', at: '刚刚' }); setStale(false); setSubmit('idle'); setTab('feedback'); }}>对此组件评论</Btn>
                          <Btn variant="outline" className="flex-1" onClick={() => setSub('audit')}>运行检查</Btn>
                        </div>
                      </div>
                    </>
                  )}

                  {/* --- 检查 --- */}
                  {sub === 'audit' && <AuditPanel comp={selComp.name} />}

                  {/* --- 比较 --- */}
                  {sub === 'compare' && <ComparePanel />}

                  {/* --- 操作 --- */}
                  {sub === 'ops' && <OpsPanel comp={selComp} />}
                </>
              )}
            </div>

            {/* 待处理托盘 */}
            <div className="border-t border-slate-200 bg-slate-50">
              <button onClick={() => setTrayOpen(!trayOpen)} className="flex w-full items-center justify-between px-3 py-2 text-xs text-slate-600">
                <span className="flex items-center gap-1">
                  {trayOpen ? <ChevronDown size={13} /> : <ChevronUp size={13} />}待处理托盘
                </span>
                <span className={cx(trayItems.length ? 'font-medium text-amber-700' : 'text-slate-400')}>
                  {trayItems.length ? `${trayItems.length} 项待处理` : '暂无'}
                </span>
              </button>
              {trayOpen && (
                <div className="space-y-1 px-3 pb-3">
                  {trayItems.length === 0 && <p className="text-xs text-slate-400">没有草稿或待核对项。</p>}
                  {trayItems.map((t) => (
                    <div key={t.k} className="flex items-center justify-between rounded border border-slate-200 bg-white px-2 py-1.5 text-xs">
                      <span className="truncate">{t.label}</span>
                      <button onClick={t.go} className="ml-2 shrink-0 text-indigo-600">{t.act}</button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </aside>
        </div>
      </div>
    );
  }

  /* ---------- 辅助组件 ---------- */
  function Tag({ text }: { text: string }) {
    return <span className="absolute -top-5 left-0 z-10 whitespace-nowrap rounded bg-indigo-600 px-1.5 py-0.5 text-xs text-white">{text}</span>;
  }

  function AuditPanel({ comp }: { comp: string }) {
    const [scope, setScope] = useState('component');
    const [state, setState] = useState('idle');
    const [promoted, setPromoted] = useState<number[]>([]);
    const run = () => {
      setState('running');
      setTimeout(() => setState('done'), 900);
    };
    const findings = [
      { id: 1, title: '文字与背景对比度不足', sev: '高', basis: 'WCAG AA 要求 4.5:1,实测 2.9:1' },
      { id: 2, title: '金额字号小于周边文字', sev: '中', basis: '14px < 同级 16px' },
    ];
    return (
      <div className="space-y-3">
        <div className="flex gap-2 text-sm">
          {[['component', `组件 ${comp}`], ['page', '整页']].map(([k, l]) => (
            <button key={k} onClick={() => setScope(k)} className={cx('flex-1 rounded-md border py-1.5', scope === k ? 'border-indigo-500 bg-indigo-50 text-indigo-700' : 'border-slate-200 text-slate-600')}>{l}</button>
          ))}
        </div>
        <Btn variant="primary" className="w-full" onClick={run} disabled={state === 'running'}>
          {state === 'running' ? <><Loader2 size={14} className="animate-spin" />检查中</> : <><Play size={13} />运行检查</>}
        </Btn>
        <p className="text-xs text-slate-400">只有点击才会发起检查;读取旧结果不会重新执行。</p>
        {state === 'done' && (
          <>
            <div className="flex items-center justify-between text-xs text-slate-500">
              <Pill tone="slate" icon={Clock}>本次检查 · 刚刚</Pill><span>{findings.length} 项发现</span>
            </div>
            {findings.map((f) => (
              <div key={f.id} className="rounded-lg border border-slate-200 p-3 text-sm">
                <div className="flex items-start justify-between gap-2">
                  <span className="font-medium">{f.title}</span>
                  <Pill tone={f.sev === '高' ? 'red' : 'amber'}>{f.sev}</Pill>
                </div>
                <p className="mt-1 text-xs text-slate-500">依据:{f.basis}</p>
                <div className="mt-2">
                  {promoted.includes(f.id)
                    ? <span className="flex items-center gap-1 text-xs text-emerald-600"><Check size={12} />已转为意见</span>
                    : <Btn variant="outline" className="text-xs" onClick={() => setPromoted([...promoted, f.id])}>转为意见</Btn>}
                </div>
              </div>
            ))}
            <Banner tone="slate" icon={Info} title="限制说明">未检查动态交互状态;规则集覆盖有限。</Banner>
          </>
        )}
      </div>
    );
  }

  function ComparePanel() {
    const [before, setBefore] = useState<string | null>(null);
    const [after, setAfter] = useState<string | null>(null);
    const [done, setDone] = useState(false);
    const Slot = ({ label, v, set }: any) => (
      <div className="flex-1 rounded-lg border border-slate-200 p-2 text-center">
        <div className="text-xs font-semibold text-slate-500">{label}</div>
        {v ? <div className="my-2 text-xs text-emerald-600"><Check size={12} className="mr-1 inline" />快照 {v}</div> : <div className="my-2 text-xs text-slate-400">未取得</div>}
        <Btn variant="outline" className="text-xs" onClick={() => { set(label === 'Before' ? '09:40' : '09:55'); setDone(false); }}>取当前快照</Btn>
      </div>
    );
    return (
      <div className="space-y-3">
        <div className="flex gap-2"><Slot label="Before" v={before} set={setBefore} /><Slot label="After" v={after} set={setAfter} /></div>
        <Btn variant="primary" className="w-full" disabled={!before || !after} onClick={() => setDone(true)}><GitCompare size={13} />比较</Btn>
        {done && (
          <div className="space-y-2">
            <Section title="确定的变化">
              <ul className="space-y-1 rounded-lg border border-emerald-200 bg-emerald-50 p-2 text-xs text-emerald-800">
                <li>font-size:14px → 24px</li>
                <li>font-weight:400 → 700</li>
              </ul>
            </Section>
            <Section title="无法判断的部分">
              <p className="rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs text-amber-800">位图差异:Before 未取得截图,无法比较像素。</p>
            </Section>
          </div>
        )}
      </div>
    );
  }

  function OpsPanel({ comp }: { comp: any }) {
    const [open, setOpen] = useState(false);
    const [confirm, setConfirm] = useState(false);
    const [status, setStatus] = useState('idle');
    if (!comp.ops) {
      return <p className="py-8 text-center text-sm text-slate-400">{comp.name} 未声明任何操作。</p>;
    }
    const exec = () => {
      setStatus('running');
      setTimeout(() => setStatus('timeout'), 1000);
    };
    return (
      <div className="space-y-3">
        <div className="rounded-lg border border-slate-200 p-3">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">submitPayment</span>
            <Pill tone="red" icon={AlertTriangle}>影响业务数据</Pill>
          </div>
          <p className="mt-1 text-xs text-slate-500">发起一次支付请求。</p>
          <Btn variant="outline" className="mt-2 text-xs" onClick={() => setOpen(!open)}>{open ? '收起参数' : '填写参数'}</Btn>
          {open && (
            <div className="mt-2 space-y-2">
              <label className="block text-xs text-slate-500">amount (number)<input defaultValue={128} className="mt-0.5 w-full rounded border border-slate-300 px-2 py-1 text-sm" /></label>
              <label className="flex items-center gap-2 text-xs text-red-700"><input type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} />我已了解该操作会影响真实业务数据</label>
              <Btn variant="danger" className="w-full" disabled={!confirm || status === 'running'} onClick={exec}>
                {status === 'running' ? <><Loader2 size={14} className="animate-spin" />执行中</> : '确认执行'}
              </Btn>
            </div>
          )}
        </div>
        {status === 'timeout' && (
          <Banner tone="amber" icon={AlertTriangle} title="等待已停止" actions={<Btn variant="outline" className="text-xs">查看轨迹</Btn>}>
            等待超时不代表操作未执行,请查看轨迹核对结果。
          </Banner>
        )}
      </div>
    );
  }
