/** @aiPurpose Prototype a continuous feedback-to-evidence-to-human-review path, retaining per-object drafts and original unknown attempts. */
import { useEffect, useState, type ReactNode } from "react";
import {
  MessageSquare,
  Plus,
  ChevronDown,
  ArrowUpRight,
  Code2,
  Paperclip,
  Send,
  Check,
  MoreHorizontal,
  PanelRightOpen,
  Layers,
  FileCode2,
  Copy,
  CheckCheck,
  Clock3,
  X,
} from "lucide-react";
import { Dialog, ChoiceGroup, QueueItem, ObjectHeader } from "@dancingai/ui";
import {
  PageHeading,
  Button,
  IconButton,
  Status,
  SearchField,
  Fact,
  EvidencePreview,
  RelationLink,
  EmptyResult,
} from "./ui";
import {
  navigate,
  statuses,
  type Feedback,
  type FeedbackStatus,
} from "./model";
export type Attempt = {
  id: string;
  feedback: string;
  body: string;
  state: "unknown" | "saved";
};
export type FeedbackProps = {
  items: Feedback[];
  selected?: string;
  setItems: (items: Feedback[]) => void;
  drafts: Record<string, string>;
  setDraft: (id: string, value: string) => void;
  attempts: Attempt[];
  setAttempts: (items: Attempt[]) => void;
  scenario: string;
  notify: (text: string) => void;
  query: string;
  setQuery: (v: string) => void;
  filter: string;
  setFilter: (v: string) => void;
};
/** @aiPurpose Own a compact queue, selected subject and local evidence disclosure. @aiUsage All effects are fixture-only and all mutable data is owned by the prototype root. */
export function FeedbackWorkspace(props: FeedbackProps) {
  const { items, query, setQuery, filter, setFilter } = props;
  const [evidence, setEvidence] = useState(false);
  const [create, setCreate] = useState(false);
  const visible = items.filter(
    (x) =>
      (filter === "all" || x.status === filter) &&
      `${x.title} ${x.id} ${x.target}`
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  const selected = items.find((x) => x.id === props.selected) || items[0];
  return (
    <div className="area-page feedback-page">
      <PageHeading
        eyebrow="WORKSPACE / FEEDBACK"
        title="反馈处理"
        description="从问题到证据，在一个工作区完成处理与复核。"
        actions={
          <Button
            variant="primary"
            disabled={props.scenario === "readonly"}
            onClick={() => setCreate(true)}
          >
            <Plus />
            新建反馈
          </Button>
        }
      />
      <div className="feedback-surface">
        <header className="collection-toolbar">
          <ChoiceGroup label="反馈状态筛选" variant="filters" value={filter} onValueChange={setFilter}
            choices={(["all", "open", "addressed", "resolved"] as const).map(key => ({
              value: key, label: key === "all" ? "全部反馈" : statuses[key],
              count: items.filter(item => key === "all" || item.status === key).length,
            }))} />
          <div className="toolbar-end">
            <span className="scope-note">当前范围 · {items.length} 条样本</span>
            <IconButton
              label="显示证据检查器"
              onClick={() => setEvidence((v) => !v)}
            >
              <PanelRightOpen />
            </IconButton>
          </div>
        </header>
        <div className={`feedback-columns ${evidence ? "evidence-open" : ""}`}>
          <FeedbackQueue
            items={visible}
            selected={selected.id}
            query={query}
            setQuery={setQuery}
            clear={() => {
              setQuery("");
              setFilter("all");
            }}
          />
          {selected && (
            <FeedbackDetail
              {...props}
              selectedItem={selected}
              openEvidence={() => setEvidence(true)}
            />
          )}
          <EvidenceDisclosure open={evidence} close={() => setEvidence(false)}>
            <header>
              <h2>现场与关联</h2>
              <IconButton
                className="rail-close"
                label="关闭证据检查器"
                onClick={() => setEvidence(false)}
              >
                <X />
              </IconButton>
              <span className="mini-label">{selected.context}</span>
            </header>
            <EvidencePreview compact />
            <div className="rail-content">
              <div className="section-caption">目标组件</div>
              <div className="component-identity">
                <Code2 />
                <strong>{selected.target}</strong>
                <span>React</span>
              </div>
              <p className="mono muted">
                src/components/{selected.target}.tsx:42
              </p>
              <dl>
                <Fact label="页面">
                  <span className="truncate">{selected.page}</span>
                </Fact>
                <Fact label="采集时间">11月16日 {selected.time}</Fact>
                <Fact label="采集依据">
                  {selected.kind === "component" ? "Runtime 组件" : "DOM 元素"}
                </Fact>
                <Fact label="现场类型">固定快照</Fact>
              </dl>
              <div className="section-caption">关联资源</div>
              <RelationLink
                label="现场材料"
                meta="结构、状态、源码位置与图像"
                onClick={() => navigate("contexts", selected.context)}
              />
              <RelationLink
                icon={FileCode2}
                label="源文件"
                meta={`${selected.target}.tsx · 只读参考`}
                onClick={() => navigate("files", `${selected.target}.tsx`)}
              />
              <RelationLink
                icon={MessageSquare}
                label="原反馈记录"
                meta={`${selected.id} · 当前讨论`}
                onClick={() => props.notify(`当前正在阅读 ${selected.id}`)}
              />
              <div className="rail-note">
                <Clock3 />
                采集时的现场；当前页面可能已变化。
              </div>
              <Button
                className="full-width"
                onClick={() => navigate("inspection")}
              >
                检查当前页面
                <ArrowUpRight />
              </Button>
            </div>
          </EvidenceDisclosure>
        </div>
      </div>
      <CreateFeedback
        open={create}
        close={() => setCreate(false)}
        target={selected.target}
        onCreate={(title, body) => {
          const id = `FB-${249 + items.length - 8}`;
          props.setItems([
            {
              ...selected,
              id,
              title,
              body,
              status: "open",
              author: "我",
              initial: "我",
              time: "刚刚",
              replies: [],
              report: undefined,
              verified: false,
            },
            ...items,
          ]);
          navigate("feedback", id);
          props.notify("反馈已创建 · 仅保存在本次原型会话");
        }}
      />
    </div>
  );
}
function FeedbackQueue({
  items,
  selected,
  query,
  setQuery,
  clear,
}: {
  items: Feedback[];
  selected: string;
  query: string;
  setQuery: (v: string) => void;
  clear: () => void;
}) {
  return (
    <section className="feedback-queue" aria-label="反馈队列">
      <div className="queue-search">
        <SearchField
          value={query}
          onChange={setQuery}
          placeholder="搜索反馈、组件或编号"
          label="搜索反馈"
        />
        <div className="queue-sort">
          <span>{items.length} 条反馈</span>
          <span>
            最近更新 <ChevronDown />
          </span>
        </div>
      </div>
      <div className="queue-scroll">
        {!items.length ? (
          <EmptyResult clear={clear} />
        ) : (
          items.map((item) => (
            <QueueItem responsive key={item.id} className="feedback-row" selected={selected === item.id}
              onClick={() => navigate("feedback", item.id)} title={item.title}
              meta={<><span className={`state-dot dot-${item.status}`} role="img" aria-label={statuses[item.status]} /><span className="mono">{item.id}</span><time>{item.time}</time></>}
              description={<span className="row-target"><Code2 />{item.target}</span>}
              footer={<><span className={`avatar avatar-${item.initial === "悦" ? "purple" : item.initial === "一" ? "sage" : "sand"}`}>{item.initial}</span>
                <span>{item.author}</span><span className="row-tag">{item.tags[0]}</span>
                {item.replies.length > 0 && <span className="reply-count"><MessageSquare />{item.replies.length}</span>}</>} />
          ))
        )}
      </div>
      <footer className="queue-footer">
        <span>已显示全部样本</span>
        <span>按更新时间排序</span>
      </footer>
    </section>
  );
}
function FeedbackDetail(
  props: FeedbackProps & { selectedItem: Feedback; openEvidence: () => void },
) {
  const {
    selectedItem: item,
    items,
    setItems,
    drafts,
    setDraft,
    scenario,
    attempts,
    setAttempts,
    notify,
  } = props;
  const [handling, setHandling] = useState(false),
    [more, setMore] = useState(false),
    [report, setReport] = useState(""),
    [verified, setVerified] = useState(false);
  const locked = attempts.some(
    (x) => x.feedback === item.id && x.state === "unknown",
  );
  const readonly = scenario === "readonly";
  function update(patch: Partial<Feedback>) {
    setItems(items.map((x) => (x.id === item.id ? { ...x, ...patch } : x)));
  }
  function reply() {
    const body = drafts[item.id]?.trim();
    if (!body || locked || readonly) return;
    if (scenario === "unknown") {
      setAttempts([
        ...attempts,
        {
          id: `REQ-${attempts.length + 1041}`,
          feedback: item.id,
          body,
          state: "unknown",
        },
      ]);
      notify("响应未确认，原输入已保留；请查询原回执。");
      return;
    }
    update({
      replies: [...item.replies, { author: "我", body, time: "刚刚" }],
    });
    setDraft(item.id, "");
    notify("回复已保存 · 模拟结果");
  }
  return (
    <article className="feedback-detail" aria-label="当前反馈">
      <ObjectHeader variant="subject" title={item.title}
        eyebrow={<><span className="mono">{item.id}</span><Status status={item.status} /></>}
        menu={<IconButton label="更多反馈操作" onClick={() => setMore(true)}><MoreHorizontal /></IconButton>}
        metadata={<><span className="avatar avatar-purple">{item.initial}</span>{item.author}
          <span>创建于 11月16日 {item.time}</span><span className="byline-separator">·</span>
          {item.tags.map(tag => <span className="tag" key={tag}>{tag}</span>)}</>}
        actions={<>
          <Button
            variant="primary"
            disabled={readonly || locked}
            onClick={() => {
              setReport(item.report || "");
              setVerified(false);
              setHandling(true);
            }}
          >
            <CheckCheck />
            {item.status === "addressed"
              ? "复核处理结果"
              : item.status === "resolved"
                ? "查看与继续处理"
                : "报告处理"}
          </Button>
          <Button onClick={props.openEvidence}>
            <Layers />
            现场材料
          </Button>
          <IconButton
            label="复制反馈链接"
            onClick={() => {
              navigator.clipboard
                ?.writeText(location.href)
                .then(() => notify("链接已复制"))
                .catch(() => notify(location.href));
            }}
          >
            <Copy />
          </IconButton>
        </>} />
      <div className="discussion-scroll">
        <section className="feedback-body">
          <div className="section-caption">问题描述</div>
          {item.body.split("\n\n").map((p, i) => (
            <p key={i}>{p}</p>
          ))}
          <button
            className="inline-evidence"
            onClick={() => navigate("contexts", item.context)}
          >
            <span className="file-icon">
              <Layers />
            </span>
            <span>
              <strong>{item.target} · 采集现场</strong>
              <small>{item.context}　结构 · 状态 · 图像</small>
            </span>
            <ArrowUpRight />
          </button>
        </section>
        {item.report && (
          <section className="handling-result">
            <CheckCheck />
            <div>
              <strong>
                {item.verified
                  ? "已完成人工确认"
                  : "已提交处理声明 · 等待人工复核"}
              </strong>
              <p>{item.report}</p>
            </div>
          </section>
        )}
        <section className="discussion">
          <header>
            <h3>
              讨论与动态 <span>{item.replies.length}</span>
            </h3>
            <span>按时间正序</span>
          </header>
          <div className="activity-event">
            <span className="activity-node" /> {item.author} 创建了反馈{" "}
            <time>{item.time}</time>
          </div>
          {item.replies.map((reply, i) => (
            <div className="comment" key={i}>
              <span
                className={`avatar ${reply.author === "我" ? "avatar-purple" : "avatar-sage"}`}
              >
                {reply.author.slice(-1)}
              </span>
              <div>
                <header>
                  <strong>{reply.author}</strong>
                  <time>{reply.time}</time>
                  {reply.author === "我" && (
                    <span className="mini-label">我</span>
                  )}
                </header>
                <p>{reply.body}</p>
              </div>
            </div>
          ))}
        </section>
      </div>
      <footer className="reply-composer">
        {readonly ? (
          <div className="inline-warning">
            当前身份只读；可阅读讨论与关联材料。
          </div>
        ) : (
          <>
            {locked && (
              <div className="inline-warning">
                原回复结果未知，输入已冻结。
                <button onClick={() => navigate("recovery")}>
                  查询原回执 <ArrowUpRight />
                </button>
              </div>
            )}
            <label className="composer-input">
              <span className="sr-only">回复内容</span>
              <textarea
                placeholder="回复讨论，补充你的发现…"
                value={drafts[item.id] || ""}
                disabled={locked}
                onChange={(e) => setDraft(item.id, e.target.value)}
              />
            </label>
            <div className="composer-toolbar">
              <span>
                <MessageSquare /> 讨论不会自动变更处理状态
              </span>
              <Button
                variant="primary"
                disabled={!drafts[item.id]?.trim() || locked}
                onClick={reply}
              >
                <Send />
                发送回复
              </Button>
            </div>
          </>
        )}
      </footer>
      <Dialog
        open={handling}
        onOpenChange={setHandling}
        title={`${item.id} · 处理与人工复核`}
        description="处理声明、普通状态与人工确认分别保留。"
        footer={
          <>
            <Button onClick={() => setHandling(false)}>取消</Button>
            {item.status === "resolved" ? (
              <Button
                variant="primary"
                onClick={() => {
                  update({ status: "open", verified: false });
                  setHandling(false);
                  notify("已继续处理 · 模拟结果");
                }}
              >
                继续处理
              </Button>
            ) : (
              <Button
                variant="primary"
                disabled={
                  !report.trim() || (item.status === "addressed" && !verified)
                }
                onClick={() => {
                  update({
                    report,
                    status:
                      item.status === "addressed" ? "resolved" : "addressed",
                    verified: item.status === "addressed",
                  });
                  setHandling(false);
                  notify(
                    item.status === "addressed"
                      ? "已保存人工确认 · 模拟结果"
                      : "处理声明已保存，等待人工复核 · 模拟结果",
                  );
                }}
              >
                {item.status === "addressed" ? "确认解决" : "保存处理声明"}
              </Button>
            )}
          </>
        }
      >
        <div className="dialog-facts">
          <Status status={item.status} />
          <span className="mono">依据 {item.context}</span>
        </div>
        <label className="form-field">
          处理说明
          <textarea
            value={report}
            onChange={(e) => setReport(e.target.value)}
            placeholder="说明改动与核对依据"
          />
        </label>
        {item.status === "addressed" && (
          <label className="checkbox-field">
            <input
              type="checkbox"
              checked={verified}
              onChange={(e) => setVerified(e.target.checked)}
            />
            我已独立对照原反馈与现场，确认问题已解决。
          </label>
        )}
        <div className="inline-note">
          本原型只模拟结果；正式接入须保留原依据、分步效果及未知结果。
        </div>
      </Dialog>
      <Dialog open={more} onOpenChange={setMore} title="反馈的更多操作">
        <div className="form-field">
          <label htmlFor="ordinary-status">普通状态（不授予人工确认）</label>
          <select
            id="ordinary-status"
            value={item.status}
            disabled={readonly || locked}
            onChange={(e) => {
              update({ status: e.target.value as FeedbackStatus });
              notify("普通状态已变更；人工确认事实保持独立。");
            }}
          >
            {Object.entries(statuses).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <dl>
          <Fact label="资源身份">
            <code>review / {item.id}</code>
          </Fact>
          <Fact label="人工确认">
            {item.verified ? "已独立核对" : "尚未确认"}
          </Fact>
          <Fact label="来源">fixture · 当前会话</Fact>
        </dl>
      </Dialog>
    </article>
  );
}
function CreateFeedback({
  open,
  close,
  onCreate,
  target,
}: {
  target: string;
  open: boolean;
  close: () => void;
  onCreate: (title: string, body: string) => void;
}) {
  const [title, setTitle] = useState(""),
    [body, setBody] = useState("");
  return (
    <Dialog
      open={open}
      onOpenChange={(v) => !v && close()}
      title="新建反馈"
      description={`Reading Room / 产品体验 · 目标 ${target} · 关联当前固定现场`}
      footer={
        <>
          <Button onClick={close}>取消</Button>
          <Button
            variant="primary"
            disabled={!title.trim() || !body.trim()}
            onClick={() => {
              onCreate(title, body);
              setTitle("");
              setBody("");
              close();
            }}
          >
            创建反馈
          </Button>
        </>
      }
    >
      <label className="form-field">
        标题
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="用一句话描述问题"
        />
      </label>
      <label className="form-field">
        问题描述
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="实际表现、预期结果与必要上下文"
        />
      </label>
    </Dialog>
  );
}

function EvidenceDisclosure({
  open,
  close,
  children,
}: {
  open: boolean;
  close: () => void;
  children: ReactNode;
}) {
  const [narrow, setNarrow] = useState(
    () => window.matchMedia("(max-width:1270px)").matches,
  );
  useEffect(() => {
    const media = window.matchMedia("(max-width:1270px)");
    const changed = () => setNarrow(media.matches);
    media.addEventListener("change", changed);
    return () => media.removeEventListener("change", changed);
  }, []);
  return narrow ? (
    <Dialog
      open={open}
      onOpenChange={(v) => !v && close()}
      title="现场与关联"
      className="evidence-dialog"
    >
      <aside className="evidence-rail dialog-evidence" aria-label="关联证据">
        {children}
      </aside>
    </Dialog>
  ) : (
    <aside className="evidence-rail" aria-label="关联证据">
      {children}
    </aside>
  );
}
