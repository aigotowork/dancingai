/** @aiPurpose Supply bounded operational prototype screens for overview, online investigation, local reviews, retained history and exact-request recovery. */
import { useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  ChevronRight,
  Code2,
  ExternalLink,
  FileText,
  Folder,
  GitBranch,
  Globe,
  History,
  Layers,
  Monitor,
  MoreHorizontal,
  Play,
  Plus,
  Radio,
  RotateCcw,
  Search,
  ShieldCheck,
  Unplug,
  Wifi,
  Clock3,
  AlertCircle,
  Check,
  Copy,
  Download,
  MessageSquare,
  BookOpen,
} from "lucide-react";
import { Dialog } from "@dancingai/ui";
import {
  PageHeading,
  Panel,
  Button,
  IconButton,
  Status,
  Fact,
  EvidencePreview,
  RelationLink,
  SearchField,
  EmptyResult,
} from "./ui";
import { navigate, type Feedback } from "./model";
import { StructureTree, CodeReading } from "./resources";
import type { Attempt } from "./feedback";
/** @aiPurpose Offer actionable entry points derived from actual fixture queues. @aiUsage Every count shares the visible sample population. */
export function Overview({
  items,
  attempts,
}: {
  items: Feedback[];
  attempts: Attempt[];
}) {
  return (
    <div className="area-page">
      <PageHeading
        eyebrow="WORKSPACE / OVERVIEW"
        title="每一条反馈，都有下一步。"
        description="Reading Room · 今天的工作，从需要关注的地方继续。"
        actions={
          <Button variant="primary" onClick={() => navigate("feedback")}>
            <MessageSquare />
            进入反馈工作区
          </Button>
        }
      />
      <div className="overview-stats">
        {[
          {
            label: "待处理反馈",
            value: items.filter((x) => x.status === "open").length,
            hint: "定位问题，开始处理",
            area: "feedback",
            icon: MessageSquare,
          },
          {
            label: "等待人工复核",
            value: items.filter((x) => x.status === "addressed").length,
            hint: "对照依据，确认结果",
            area: "feedback",
            icon: ShieldCheck,
          },
          {
            label: "已保存现场",
            value: items.length,
            hint: "结构、状态与图像",
            area: "contexts",
            icon: Layers,
          },
          {
            label: "结果待核对",
            value: attempts.filter((x) => x.state === "unknown").length,
            hint: "保留原输入，查询回执",
            area: "recovery",
            icon: RotateCcw,
          },
        ].map((x) => (
          <button
            className="stat-panel"
            key={x.label}
            onClick={() => navigate(x.area as "feedback")}
          >
            <span>
              <x.icon />
              {x.label}
              <ArrowUpRight />
            </span>
            <strong>{x.value.toString().padStart(2, "0")}</strong>
            <small>{x.hint}</small>
          </button>
        ))}
      </div>
      <div className="overview-grid">
        <Panel
          title="需要关注"
          meta="反馈队列"
          action={
            <Button variant="quiet" onClick={() => navigate("feedback")}>
              查看全部
              <ArrowUpRight />
            </Button>
          }
        >
          <div className="attention-table">
            {items
              .filter((x) => x.status !== "resolved")
              .slice(0, 5)
              .map((x) => (
                <button
                  className="attention-row"
                  key={x.id}
                  onClick={() => navigate("feedback", x.id)}
                >
                  <span className="mono muted">{x.id}</span>
                  <strong>
                    {x.title}
                    <small>
                      <Code2 />
                      {x.target}
                    </small>
                  </strong>
                  <Status status={x.status} />
                  <ChevronRight />
                </button>
              ))}
          </div>
        </Panel>
        <Panel title="连接状态" meta="模拟环境">
          <div className="connection-summary">
            <span className="connection-mark">
              <Globe />
            </span>
            <div>
              <strong>Reading Room</strong>
              <small>显式绑定 · 产品体验范围</small>
            </div>
            <span className="live-label">在线</span>
          </div>
          <dl className="padded-facts">
            <Fact label="反馈服务">同源 API · 可读写</Fact>
            <Fact label="Native 项目">reading-room</Fact>
            <Fact label="在线页面">1 个文档 · 能力已声明</Fact>
            <Fact label="本地来源">评审文件（可写） / 参考（只读）</Fact>
          </dl>
          <div className="panel-action">
            <Button onClick={() => navigate("settings")}>
              查看连接与权限
              <ArrowUpRight />
            </Button>
          </div>
        </Panel>
        <Panel title="工作路径" meta="围绕同一对象">
          <div className="workflow-strip">
            {[
              ["定位反馈", "问题与目标", "feedback"],
              ["查看现场", "结构、状态、图像", "contexts"],
              ["报告处理", "说明与原依据", "feedback"],
              ["人工复核", "独立核对结果", "feedback"],
            ].map(([title, desc, area], i) => (
              <button onClick={() => navigate(area as "feedback")} key={title}>
                <span className="step-number">0{i + 1}</span>
                <strong>{title}</strong>
                <small>{desc}</small>
                {i < 3 && <ChevronRight />}
              </button>
            ))}
          </div>
        </Panel>
        <Panel title="最近留存">
          <RelationLink
            icon={History}
            label="筛选工具栏的交互检查"
            meta="Review-031 · 今天 11:02 · 原始依据可读"
            onClick={() => navigate("history")}
          />
          <RelationLink
            icon={FileText}
            label="Reading Room 交互评审"
            meta="review-notes.md · 当前草稿可继续"
            onClick={() => navigate("files")}
          />
        </Panel>
      </div>
      <div className="footnote">
        当前统计仅覆盖本原型样本 · 2026年11月16日 · 不连接真实服务
      </div>
    </div>
  );
}
/** @aiPurpose Show live-document capability context separately from saved evidence. @aiUsage Connect, capture and inspect are local simulations. */
export function Inspection({ notify }: { notify: (v: string) => void }) {
  const [connected, setConnected] = useState(true),
    [tab, setTab] = useState("props"),
    [captured, setCaptured] = useState(false),
    [inspected, setInspected] = useState(false);
  return (
    <div className="area-page">
      <PageHeading
        eyebrow="WORKSPACE / LIVE INSPECTION"
        title="在线检查"
        description="在明确的项目、文档和能力范围内检查当前页面。"
        actions={
          <Button
            onClick={() => {
              setConnected(!connected);
              notify(
                connected
                  ? "已断开模拟 Runtime；保存的现场仍可阅读。"
                  : "已重新连接模拟 Runtime；能力已重新读取。",
              );
            }}
          >
            {connected ? <Unplug /> : <Wifi />}
            {connected ? "断开连接" : "连接文档"}
          </Button>
        }
      />
      <div className="runtime-bar">
        <span className={`connection-dot ${connected ? "" : "offline"}`} />
        <strong>Reading Room</strong>
        <span className="mono">/library</span>
        <span className="tag">Chrome · 390 × 844</span>
        <span className="tag">项目 reading-room</span>
        <span className="runtime-bar-end">
          {connected ? "Runtime 在线 · 模拟" : "文档已断开"}
        </span>
      </div>
      <div className="inspection-grid">
        <Panel title="组件结构" meta="8 个节点">
          <StructureTree target="FilterToolbar" />
          <div className="panel-action">
            <Button
              disabled={!connected}
              onClick={() => {
                setInspected(true);
                notify("已读取 FilterToolbar 当前检查结果 · 模拟");
              }}
            >
              <Search />
              检查选中组件
            </Button>
          </div>
        </Panel>
        <Panel title="页面与选中目标" meta="FilterToolbar">
          <div className="inspection-preview">
            <EvidencePreview />
          </div>
          <div className="inspection-action">
            <span>
              {captured
                ? "已保存 CTX-0086 · 模拟结果"
                : "采集会生成固定材料；不会替代当前文档身份。"}
            </span>
            <Button
              variant="primary"
              disabled={!connected}
              onClick={() => {
                setCaptured(true);
                notify("现场已采集 · 模拟结果，可进入固定材料阅读");
              }}
            >
              <Layers />
              {captured ? "再次采集" : "采集当前现场"}
            </Button>
            {captured && (
              <Button onClick={() => navigate("contexts", "CTX-0086")}>
                查看材料
                <ArrowUpRight />
              </Button>
            )}
          </div>
        </Panel>
        <Panel title="组件检查器" meta={connected ? "在线能力" : "只读留存"}>
          <div className="inspector-component">
            <span className="type-glyph">
              <Code2 />
            </span>
            <div>
              <strong>FilterToolbar</strong>
              <small>src/components/FilterToolbar.tsx:42</small>
            </div>
          </div>
          <div className="detail-tabs" role="group" aria-label="组件检查侧面">
            {["props", "state", "capabilities"].map((x) => (
              <button
                aria-pressed={tab === x}
                className={tab === x ? "active" : ""}
                key={x}
                onClick={() => setTab(x)}
              >
                {x === "props" ? "Props" : x === "state" ? "State" : "能力"}
              </button>
            ))}
          </div>
          {tab === "capabilities" ? (
            <div className="capability-list">
              {["读取组件结构", "读取 Props / 状态", "采集固定现场"].map(
                (x) => (
                  <div key={x}>
                    <CheckCircle2 />
                    {x}
                    <span>{connected ? "可用" : "离线"}</span>
                  </div>
                ),
              )}
              <div>
                <AlertCircle />
                修改组件状态<span>未授予</span>
              </div>
            </div>
          ) : (
            <CodeReading
              title={tab === "props" ? "Component props" : "Hook state"}
              value={
                tab === "props"
                  ? '{\n  category: "all",\n  totalBooks: 12,\n  isCompact: false,\n  onSearch: [Function]\n}'
                  : '{\n  search: "",\n  isFilterOpen: true,\n  selectedCount: 0\n}'
              }
            />
          )}
          <dl className="padded-facts">
            <Fact label="文档身份">
              <code>doc-library-01</code>
            </Fact>
            <Fact label="连接实例">11:04:12 · 本次模拟</Fact>
            <Fact label="当前选择">FilterToolbar</Fact>
          </dl>
          {inspected && (
            <div className="inspection-result">
              <CheckCircle2 />
              <div>
                <strong>检查结果已读取</strong>
                <p>目标可定位；筛选纵向展开，建议在窄屏收起低频控制。</p>
                <button onClick={() => navigate("feedback", "FB-0248")}>
                  查看原反馈
                  <ArrowUpRight />
                </button>
              </div>
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}
const fileNames = [
  "review-notes.md",
  "FilterToolbar.tsx",
  "BookCard.tsx",
  "interaction-spec.md",
];
const fileContent: Record<string, string> = {
  "review-notes.md":
    "# Reading Room · 交互评审\n\n## 本轮关注\n\n1. 窄屏下的筛选与正文应共同可用。\n2. 返回页面时，保留搜索条件与滚动位置。\n3. 处理声明与人工确认需要独立记录。\n\n## 验收依据\n\n- 390px 宽度下，主要操作可直接到达。\n- 关闭筛选后，焦点回到原触发器。\n- 长标题不会遮挡收藏按钮。\n\n## 下一步\n\n对照 FB-0248 的固定现场完成复核。",
  "interaction-spec.md":
    "# 筛选工具栏\n\n搜索直接可见。低频筛选使用就地弹层。\n关闭后恢复焦点，保留搜索词及选中条件。",
};
/** @aiPurpose Demonstrate file-source boundaries, local draft continuity and a fixed handoff artifact. @aiUsage This page never reads or writes user directories. */
export function FilesWorkspace({
  selected,
  notify,
  drafts,
  setDraft,
}: {
  selected?: string;
  notify: (v: string) => void;
  drafts: Record<string, string>;
  setDraft: (id: string, v: string) => void;
}) {
  const [source, setSource] = useState("review"),
    [search, setSearch] = useState(""),
    [tab, setTab] = useState("content"),
    [handoff, setHandoff] = useState(false);
  const filename = fileNames.includes(selected || "")
    ? selected!
    : "review-notes.md";
  const writable = source === "review";
  const value =
    drafts[`file:${filename}`] ??
    fileContent[filename] ??
    `/** Read-only reference fixture */\nexport function ${filename.replace(".tsx", "")}() {\n  return <Toolbar aria-label="筛选书籍" />;\n}`;
  const [saved, setSaved] = useState<Record<string, string>>({});
  const files = fileNames.filter((x) =>
    x.toLowerCase().includes(search.toLowerCase()),
  );
  function download() {
    const url = URL.createObjectURL(
      new Blob(
        [
          `# 固定交接 · 原型样本\n\n来源: ${source}\n文件: ${filename}\n固定时间: 2026-11-16T11:20:00\n\n${value}`,
        ],
        { type: "text/markdown;charset=utf-8" },
      ),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "reading-room-handoff.md";
    a.click();
    URL.revokeObjectURL(url);
    notify("固定交接样本已导出；不代表远程投递。");
  }
  return (
    <div className="area-page">
      <PageHeading
        eyebrow="RETAIN / FILE REVIEW"
        title="文件评审"
        description="在明确来源内阅读、评审，并固定需要交接的依据。"
        actions={
          <Button onClick={() => setHandoff(true)}>
            <Download />
            固定交接
          </Button>
        }
      />
      <div className="files-layout">
        <Panel title="文件来源" meta="2 个">
          <label className="source-select">
            <Folder />
            <select
              aria-label="文件来源"
              value={source}
              onChange={(e) => setSource(e.target.value)}
            >
              <option value="review">评审文件 · 可写样本</option>
              <option value="reference">项目参考 · 只读样本</option>
            </select>
          </label>
          <div className="panel-search">
            <SearchField
              value={search}
              onChange={setSearch}
              placeholder="查找文件"
            />
          </div>
          <div className="directory-caption">
            <Folder /> reading-room / review
          </div>
          {files.map((file) => (
            <button
              key={file}
              className={`file-row ${filename === file ? "active" : ""}`}
              onClick={() => navigate("files", file)}
            >
              <FileText />
              <span>{file}</span>
              {drafts[`file:${file}`] !== undefined &&
                drafts[`file:${file}`] !== saved[file] && (
                  <span className="unsaved-dot" aria-label="有未保存草稿" />
                )}
            </button>
          ))}
          {!files.length && <EmptyResult clear={() => setSearch("")} />}
          <div className="source-boundary">
            <ShieldCheck />
            <p>来源、路径与权限显式配置。此处仅使用内存样本。</p>
          </div>
        </Panel>
        <Panel
          title={filename}
          meta={writable ? "可写样本" : "只读来源"}
          action={
            <Button
              disabled={!writable}
              variant="primary"
              onClick={() => {
                setSaved({ ...saved, [filename]: value });
                notify("文件已保存到原型内存 · 未写入真实目录");
              }}
            >
              <Check />
              保存草稿
            </Button>
          }
        >
          <div className="detail-tabs" role="group" aria-label="文件工作模式">
            <button
              className={tab === "content" ? "active" : ""}
              aria-pressed={tab === "content"}
              onClick={() => setTab("content")}
            >
              文件内容
            </button>
            <button
              className={tab === "review" ? "active" : ""}
              aria-pressed={tab === "review"}
              onClick={() => setTab("review")}
            >
              评审讨论
            </button>
          </div>
          {tab === "content" ? (
            <textarea
              className="file-editor"
              aria-label="文件内容"
              readOnly={!writable}
              value={value}
              onChange={(e) => setDraft(`file:${filename}`, e.target.value)}
            />
          ) : (
            <div className="file-review">
              <div className="comment">
                <span className="avatar avatar-purple">悦</span>
                <div>
                  <strong>
                    林悦 <span className="tag">第 5 行</span>
                  </strong>
                  <p>
                    请把“主要操作可达”与“返回状态保留”一起检查，避免筛选关闭时重新加载页面。
                  </p>
                </div>
              </div>
              <label className="form-field">
                评审回复
                <textarea
                  value={drafts[`review:${filename}`] || ""}
                  onChange={(e) =>
                    setDraft(`review:${filename}`, e.target.value)
                  }
                  placeholder="补充当前文件的评审意见…"
                  readOnly={!writable}
                />
              </label>
              <Button
                disabled={!writable || !drafts[`review:${filename}`]?.trim()}
                onClick={() => notify("评审意见已记录在本原型草稿中")}
              >
                记录评审意见
              </Button>
            </div>
          )}
          <footer className="context-footer">
            <span>
              {writable ? "草稿在当前原型会话内保留" : "只读 · 不提供写入能力"}
            </span>
            <span>
              {value === saved[filename] ? "已保存到内存" : "内存样本"}
            </span>
          </footer>
        </Panel>
        <Panel title="评审上下文">
          <dl className="padded-facts">
            <Fact label="来源">{writable ? "review" : "reference"}</Fact>
            <Fact label="权限">{writable ? "可读 / 可写" : "只读"}</Fact>
            <Fact label="固定版本">2026-11-16 · 样本</Fact>
          </dl>
          <RelationLink
            icon={MessageSquare}
            label="窄屏筛选的原反馈"
            meta="FB-0248 · 打开原讨论"
            onClick={() => navigate("feedback", "FB-0248")}
          />
          <RelationLink
            label="FilterToolbar 采集现场"
            meta="CTX-0086 · 固定材料"
            onClick={() => navigate("contexts", "CTX-0086")}
          />
          <div className="rail-note">
            交接会固定当前内容，不会更新原始依据。
          </div>
        </Panel>
      </div>
      <Dialog
        open={handoff}
        onOpenChange={setHandoff}
        title="固定交接"
        description="导出当前选中文件的固定样本，不发送到外部服务。"
        footer={
          <>
            <Button onClick={() => setHandoff(false)}>关闭</Button>
            <Button variant="primary" onClick={download}>
              <Download />
              导出 Markdown
            </Button>
          </>
        }
      >
        <dl>
          <Fact label="文件">{filename}</Fact>
          <Fact label="来源">{source}</Fact>
          <Fact label="包含">当前文件内容、来源标识、固定时间</Fact>
          <Fact label="不包含">真实目录、凭据、远程投递</Fact>
        </dl>
      </Dialog>
    </div>
  );
}
/** @aiPurpose Read retained review evidence independently of live connections. @aiUsage History selection never re-executes an operation. */
export function HistoryWorkspace() {
  const [selected, setSelected] = useState("REV-0031"),
    [query, setQuery] = useState("");
  const rows = [
    {
      id: "REV-0031",
      title: "筛选工具栏的交互检查",
      target: "FilterToolbar",
      date: "今天 11:02",
      result: "待核对",
      issue: "ISS-0018",
      detail:
        "窄屏筛选区域影响正文可用空间。已留存原组件结构和图像，需要人工对照处理后的页面。",
    },
    {
      id: "REV-0030",
      title: "长标题与收藏按钮的布局检查",
      target: "BookCard",
      date: "今天 09:48",
      result: "已留存",
      issue: "ISS-0017",
      detail:
        "原检查发现长标题与收藏区域重叠。当前处理声明已提交，留存依据保持不变。",
    },
    {
      id: "REV-0029",
      title: "章节导航与阅读位置保留",
      target: "ChapterNavigation",
      date: "昨天 16:20",
      result: "已留存",
      issue: "ISS-0016",
      detail: "原章节导航检查记录。在线文档断开后仍可阅读当时的结论和依据。",
    },
  ];
  const item = rows.find((x) => x.id === selected)!;
  const filtered = rows.filter((x) => `${x.title} ${x.id}`.includes(query));
  return (
    <div className="area-page">
      <PageHeading
        eyebrow="RETAIN / REVIEW HISTORY"
        title="历史记录"
        description="读取当时的检查、Issue 与依据，无需原页面保持在线。"
      />
      <div className="history-layout">
        <Panel title="检查记录" meta="3 条">
          <div className="panel-search">
            <SearchField
              value={query}
              onChange={setQuery}
              placeholder="搜索留存记录"
            />
          </div>
          {filtered.map((x) => (
            <button
              className={`history-row ${x.id === selected ? "active" : ""}`}
              key={x.id}
              onClick={() => setSelected(x.id)}
            >
              <div>
                <span className="mono muted">{x.id}</span>
                <time>{x.date}</time>
              </div>
              <strong>{x.title}</strong>
              <span>
                <Code2 />
                {x.target}
                <span className="tag">{x.result}</span>
              </span>
            </button>
          ))}
          {!filtered.length && <EmptyResult clear={() => setQuery("")} />}
        </Panel>
        <Panel title={item.title} meta={item.id}>
          <div className="history-detail">
            <div className="history-banner">
              <History />
              <span>历史只读 · 原检查依据保持固定</span>
              <span>2026.11.16</span>
            </div>
            <dl>
              <Fact label="原项目">
                <code>reading-room</code>
              </Fact>
              <Fact label="关联 Issue">
                <code>{item.issue}</code>
              </Fact>
              <Fact label="原组件">{item.target}</Fact>
              <Fact label="记录状态">{item.result}</Fact>
            </dl>
            <div className="section-caption">原检查结论</div>
            <p>{item.detail}</p>
            <div className="section-caption">原始依据</div>
            <RelationLink
              label={`${item.target} 固定现场`}
              meta="保存的结构、状态与图像"
              onClick={() =>
                navigate(
                  "contexts",
                  item.id === "REV-0030" ? "CTX-0084" : "CTX-0086",
                )
              }
            />
            <div className="boundary-note">
              <AlertCircle />
              <div>
                <strong>历史与当前分别成立</strong>
                <p>这份记录不能证明当前页面已修复；请回到原反馈独立复核。</p>
              </div>
            </div>
            <Button
              onClick={() =>
                navigate(
                  "feedback",
                  item.id === "REV-0030" ? "FB-0246" : "FB-0248",
                )
              }
            >
              打开关联反馈
              <ArrowUpRight />
            </Button>
          </div>
        </Panel>
      </div>
    </div>
  );
}
/** @aiPurpose Reconcile only exact original attempts while preserving the frozen input. @aiUsage Query is simulated and never retries a write. */
export function RecoveryWorkspace({
  attempts,
  reconcile,
}: {
  attempts: Attempt[];
  reconcile: (id: string) => void;
}) {
  const [selected, setSelected] = useState("REQ-1041");
  const rows = attempts;
  const item = rows.find((x) => x.id === selected) || rows[0];
  return (
    <div className="area-page">
      <PageHeading
        eyebrow="RETAIN / ORIGINAL OPERATIONS"
        title="操作恢复"
        description="保留原请求和输入，只核对原回执，避免重复提交。"
      />
      <div className="recovery-callout">
        <AlertCircle />
        <div>
          <strong>
            {rows.filter((x) => x.state === "unknown").length} 项操作结果待核对
          </strong>
          <span>未收到结果不代表失败。查询回执不会重发原操作。</span>
        </div>
      </div>
      <div className="recovery-layout">
        <Panel title="原尝试" meta={`${rows.length} 项`}>
          <div className="attempt-list">
            {rows.map((x) => (
              <button
                className={`attempt-row ${x.id === item.id ? "active" : ""}`}
                onClick={() => setSelected(x.id)}
                key={x.id}
              >
                <RotateCcw />
                <div>
                  <strong>{x.id}</strong>
                  <small>回复 · {x.feedback}</small>
                </div>
                <span
                  className={`tag ${x.state === "unknown" ? "warning-tag" : "success-tag"}`}
                >
                  {x.state === "unknown" ? "结果未知" : "已核对保存"}
                </span>
                <ChevronRight />
              </button>
            ))}
          </div>
        </Panel>
        <Panel title="原输入与回执" meta={item.id}>
          <div className="recovery-detail">
            <dl>
              <Fact label="原服务">
                <code>prototype / reading-room</code>
              </Fact>
              <Fact label="原身份">reviewer · 原型身份</Fact>
              <Fact label="原范围 / 对象">
                <code>review / {item.feedback}</code>
              </Fact>
              <Fact label="原请求">
                <code>{item.id}</code>
              </Fact>
            </dl>
            <div className="section-caption">冻结的原输入</div>
            <blockquote>{item.body}</blockquote>
            <div className={`receipt-state ${item.state}`}>
              <span>
                {item.state === "unknown" ? <Clock3 /> : <CheckCircle2 />}
              </span>
              <div>
                <strong>
                  {item.state === "unknown"
                    ? "原结果未知"
                    : "已核对原回执：保存成功"}
                </strong>
                <p>
                  {item.state === "unknown"
                    ? "输入已保留；请查询同一个请求的回执。"
                    : "原反馈讨论已更新。本次查询没有重发写入。"}
                </p>
              </div>
            </div>
            <div className="recovery-actions">
              <Button
                variant="primary"
                disabled={item.state === "saved"}
                onClick={() => reconcile(item.id)}
              >
                <Search />
                查询原回执
              </Button>
              <Button onClick={() => navigate("feedback", item.feedback)}>
                返回原反馈
                <ArrowUpRight />
              </Button>
            </div>
            <div className="inline-note">
              此处演示“查询后发现已保存”的模拟分支。真实未找到回执时仍需保留未知结果，不允许自动重发。
            </div>
          </div>
        </Panel>
      </div>
    </div>
  );
}
/** @aiPurpose Expose the separate meanings of scope, native admission and local source permissions. @aiUsage This is a view of fixture configuration, not credential management. */
export function SettingsWorkspace({
  scenario,
  setScenario,
}: {
  scenario: string;
  setScenario: (v: string) => void;
}) {
  return (
    <div className="area-page">
      <PageHeading
        eyebrow="MANAGEMENT / CONNECTIONS & ACCESS"
        title="连接与权限"
        description="清楚区分反馈范围、在线项目与本地来源的准入。"
      />
      <div className="settings-grid">
        <Panel title="反馈服务" meta="HTTP / 同源">
          <div className="connection-summary">
            <span className="connection-mark">
              <Globe />
            </span>
            <div>
              <strong>Reading Room API</strong>
              <small>原型内存供给 · 无网络写入</small>
            </div>
            <span className="live-label">模拟</span>
          </div>
          <dl className="padded-facts">
            <Fact label="当前身份">reviewer · 设计评审</Fact>
            <Fact label="Space">review / 产品体验</Fact>
            <Fact label="读取 / 回复">
              {scenario === "readonly" ? "允许 / 不允许" : "允许 / 允许"}
            </Fact>
            <Fact label="普通状态 / 人工处理">
              {scenario === "readonly" ? "只读" : "按各自合同独立授权"}
            </Fact>
          </dl>
        </Panel>
        <Panel title="在线项目" meta="Native / 显式绑定">
          <dl className="padded-facts">
            <Fact label="Project">
              <code>reading-room</code>
            </Fact>
            <Fact label="Space 绑定">
              <code>review → reading-room</code>
            </Fact>
            <Fact label="文档范围">当前模拟文档</Fact>
            <Fact label="身份边界">独立 Native 准入，不复用 HTTP 身份</Fact>
            <Fact label="能力">读取、检查、采集；无状态写入</Fact>
          </dl>
        </Panel>
        <Panel title="本地文件来源" meta="不读取真实目录">
          <div className="source-permission">
            <Folder />
            <div>
              <strong>评审文件</strong>
              <small>sourceId: review</small>
            </div>
            <span className="tag success-tag">可写样本</span>
            <Button variant="quiet" onClick={() => navigate("files")}>
              打开
              <ArrowUpRight />
            </Button>
          </div>
          <div className="source-permission">
            <Folder />
            <div>
              <strong>项目参考</strong>
              <small>sourceId: reference</small>
            </div>
            <span className="tag">只读样本</span>
            <Button variant="quiet" onClick={() => navigate("files")}>
              打开
              <ArrowUpRight />
            </Button>
          </div>
        </Panel>
        <Panel title="原型状态" meta="评审控制">
          <div className="prototype-settings">
            <label className="form-field">
              反馈场景
              <select
                value={scenario}
                onChange={(e) => setScenario(e.target.value)}
              >
                <option value="normal">正常：可回复、报告与人工确认</option>
                <option value="readonly">只读：保留阅读与证据入口</option>
                <option value="unknown">结果未知：冻结输入并核对原回执</option>
              </select>
            </label>
            <p className="muted">
              仅改变原型模拟分支，不改变任何真实权限。刷新可回到初始数据。
            </p>
          </div>
        </Panel>
      </div>
    </div>
  );
}
