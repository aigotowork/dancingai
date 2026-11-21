/** @aiPurpose Run the isolated Workbench candidate with explicit simulations, stable object drafts, keyboard navigation and reset. */
import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { DancingAI } from "@dancingai/inspection-page/react";
import {
  Activity,
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronRight,
  Command,
  Globe,
  HelpCircle,
  Menu,
  Search,
  Settings2,
  Sparkles,
  X,
  RotateCcw,
  BookOpen,
} from "lucide-react";
import { Surface, Dialog } from "@dancingai/ui";
import "@dancingai/ui/styles.css";
import {
  navigation,
  feedbackFixtures,
  readRoute,
  navigate,
  type Area,
  type Route,
  type Feedback,
} from "./model";
import { Button, IconButton, SearchField } from "./ui";
import { FeedbackWorkspace, type Attempt } from "./feedback";
import { ResourceCatalogue, ContextWorkspace } from "./resources";
import {
  Overview,
  Inspection,
  FilesWorkspace,
  HistoryWorkspace,
  RecoveryWorkspace,
  SettingsWorkspace,
} from "./operations";
import "./styles.css";
function initialAttempts(): Attempt[] {
  return [
    {
      id: "REQ-1041",
      feedback: "FB-0246",
      body: "收藏按钮已使用独立操作槽，等待人工对照长标题与窄屏。",
      state: "unknown",
    },
  ];
}
function WorkbenchFrame() {
  const [route, setRoute] = useState<Route>(readRoute),
    [items, setItems] = useState<Feedback[]>(() =>
      structuredClone(feedbackFixtures),
    ),
    [drafts, setDrafts] = useState<Record<string, string>>({}),
    [attempts, setAttempts] = useState<Attempt[]>(() => initialAttempts()),
    [scenario, setScenario] = useState(
      new URLSearchParams(location.search).get("scenario") || "normal",
    ),
    [query, setQuery] = useState(""),
    [filter, setFilter] = useState("all"),
    [toast, setToast] = useState(""),
    [command, setCommand] = useState(false),
    [help, setHelp] = useState(false),
    [mobileNav, setMobileNav] = useState(false),
    [commandQuery, setCommandQuery] = useState("");
  const current = navigation.find((x) => x.id === route.area)!;
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  useEffect(() => {
    const changed = () => {
      setRoute(readRoute());
      setMobileNav(false);
    };
    const shortcut = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        setCommand((v) => !v);
      }
    };
    window.addEventListener("hashchange", changed);
    window.addEventListener("keydown", shortcut);
    return () => {
      window.removeEventListener("hashchange", changed);
      window.removeEventListener("keydown", shortcut);
      clearTimeout(toastTimer.current);
    };
  }, []);
  function notify(text: string) {
    setToast(text);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 5000);
  }
  function setDraft(id: string, value: string) {
    setDrafts((d) => ({ ...d, [id]: value }));
  }
  function reconcile(id: string) {
    const attempt = attempts.find((x) => x.id === id);
    if (!attempt || attempt.state !== "unknown") return;
    setItems((xs) =>
      xs.map((x) =>
        x.id === attempt.feedback
          ? {
              ...x,
              replies: [
                ...x.replies,
                { author: "我", body: attempt.body, time: "刚刚 · 原回执核对" },
              ],
            }
          : x,
      ),
    );
    setAttempts((xs) =>
      xs.map((x) => (x.id === id ? { ...x, state: "saved" } : x)),
    );
    setDraft(attempt.feedback, "");
    notify("原请求已核对保存 · 未重发写入 · 模拟结果");
  }
  function reset() {
    setItems(structuredClone(feedbackFixtures));
    setDrafts({});
    setAttempts(initialAttempts());
    setQuery("");
    setFilter("all");
    setScenario("normal");
    navigate("feedback");
    notify("原型样本与草稿已重置");
  }
  const count = (area: Area) =>
    area === "feedback"
      ? items.filter((x) => x.status === "open").length
      : area === "recovery"
        ? attempts.filter((x) => x.state === "unknown").length
        : undefined;
  return (
    <Surface theme="light" density="compact" className="prototype-root">
      <a className="skip-link" href="#main-content">
        跳至工作内容
      </a>
      <div className={`workbench-frame ${mobileNav ? "nav-open" : ""}`}>
        <aside className="sidebar" aria-label="主导航">
          <a className="brand" href="#/overview">
            <span className="brand-symbol">
              <Activity />
            </span>
            <strong>
              DancingAI<span>WORKBENCH</span>
            </strong>
            <span className="brand-version">β</span>
          </a>
          <button
            className="workspace-switch"
            onClick={() => navigate("settings")}
          >
            <span className="workspace-icon">
              <BookOpen />
            </span>
            <span>
              <strong>Reading Room</strong>
              <small>产品体验工作空间</small>
            </span>
            <ChevronDown />
          </button>
          <button className="command-trigger" onClick={() => setCommand(true)}>
            <Search />
            <span>搜索与快捷导航</span>
            <kbd>⌘ K</kbd>
          </button>
          <nav>
            {["工作空间", "留存与交接", "管理"].map((group) => (
              <section className="nav-group" key={group}>
                <div className="nav-caption">{group}</div>
                {navigation
                  .filter((x) => x.group === group)
                  .map((item) => (
                    <a
                      key={item.id}
                      className={`nav-item ${route.area === item.id ? "active" : ""}`}
                      href={`#/${item.id}`}
                      aria-current={route.area === item.id ? "page" : undefined}
                    >
                      <item.icon />
                      <span>{item.label}</span>
                      {count(item.id) !== undefined && (
                        <span
                          className={`nav-count ${item.id === "recovery" ? "warning-count" : ""}`}
                        >
                          {count(item.id)}
                        </span>
                      )}
                    </a>
                  ))}
              </section>
            ))}
          </nav>
          <div className="sidebar-bottom">
            <button className="prototype-badge" onClick={() => setHelp(true)}>
              <span className="prototype-dot" />
              <span>
                交互原型 <small>v0.1</small>
              </span>
              <HelpCircle />
            </button>
            <button
              className="user-profile"
              onClick={() => navigate("settings")}
            >
              <span className="avatar avatar-purple">林</span>
              <span>
                <strong>设计评审</strong>
                <small>仅使用模拟数据</small>
              </span>
              <Settings2 />
            </button>
          </div>
        </aside>
        {mobileNav && (
          <button
            className="nav-scrim"
            aria-label="关闭导航"
            onClick={() => setMobileNav(false)}
          />
        )}
        <div className="workspace-main">
          <header className="topbar">
            <IconButton
              label="打开主导航"
              className="mobile-menu"
              onClick={() => setMobileNav(!mobileNav)}
            >
              <Menu />
            </IconButton>
            <div className="breadcrumbs">
              <span>工作台</span>
              <ChevronRight />
              <span>Reading Room</span>
              <ChevronRight />
              <strong>{current.label}</strong>
            </div>
            <div className="topbar-actions">
              <button
                className="service-pill"
                onClick={() => navigate("settings")}
              >
                <span className="connection-dot" />
                模拟环境
                <ChevronDown />
              </button>
              <span className="topbar-divider" />
              <IconButton
                label="搜索与快捷导航"
                onClick={() => setCommand(true)}
              >
                <Search />
              </IconButton>
              <IconButton label="原型说明" onClick={() => setHelp(true)}>
                <HelpCircle />
              </IconButton>
              <span className="avatar avatar-purple">林</span>
            </div>
          </header>
          <main id="main-content" tabIndex={-1}>
            {route.area === "feedback" ? (
              <FeedbackWorkspace
                items={items}
                setItems={setItems}
                selected={route.selected}
                drafts={drafts}
                setDraft={setDraft}
                attempts={attempts}
                setAttempts={setAttempts}
                scenario={scenario}
                notify={notify}
                query={query}
                setQuery={setQuery}
                filter={filter}
                setFilter={setFilter}
              />
            ) : route.area === "overview" ? (
              <Overview items={items} attempts={attempts} />
            ) : route.area === "contexts" ? (
              <ContextWorkspace items={items} selected={route.selected} />
            ) : route.area === "resources" ? (
              <ResourceCatalogue />
            ) : route.area === "inspection" ? (
              <Inspection notify={notify} />
            ) : route.area === "files" ? (
              <FilesWorkspace
                selected={route.selected}
                notify={notify}
                drafts={drafts}
                setDraft={setDraft}
              />
            ) : route.area === "history" ? (
              <HistoryWorkspace />
            ) : route.area === "recovery" ? (
              <RecoveryWorkspace attempts={attempts} reconcile={reconcile} />
            ) : (
              <SettingsWorkspace
                scenario={scenario}
                setScenario={setScenario}
              />
            )}
          </main>
          <footer className="workspace-statusbar">
            <span>
              <span className="connection-dot" />
              Prototype / 本次会话内存
            </span>
            <span className="statusbar-right">
              所有服务操作均为模拟
              <button onClick={reset}>
                <RotateCcw />
                重置样本
              </button>
            </span>
          </footer>
        </div>
      </div>
      <div
        className={`toast ${toast ? "visible" : ""}`}
        role="status"
        aria-live="polite"
      >
        <Check />
        {toast}
      </div>
      <Dialog open={command} onOpenChange={setCommand} title="搜索与快捷导航">
        <SearchField
          value={commandQuery}
          onChange={setCommandQuery}
          placeholder="搜索工作区、反馈或组件"
          label="全局搜索"
        />
        <div className="command-results">
          {navigation
            .filter((x) => x.label.includes(commandQuery))
            .map((x) => (
              <button
                key={x.id}
                onClick={() => {
                  navigate(x.id);
                  setCommand(false);
                }}
              >
                <x.icon />
                <span>{x.label}</span>
                <ArrowUpRight />
              </button>
            ))}
          {items
            .filter(
              (x) =>
                commandQuery &&
                `${x.title} ${x.target} ${x.id}`
                  .toLowerCase()
                  .includes(commandQuery.toLowerCase()),
            )
            .map((x) => (
              <button
                key={x.id}
                onClick={() => {
                  navigate("feedback", x.id);
                  setCommand(false);
                }}
              >
                <Search />
                <span>
                  {x.title}
                  <small>
                    {x.id} · {x.target}
                  </small>
                </span>
                <ArrowUpRight />
              </button>
            ))}
        </div>
      </Dialog>
      <Dialog
        open={help}
        onOpenChange={setHelp}
        title="Workbench · 交互原型 v0.1"
        description="评审信息架构、操作深度与紧凑布局。"
        footer={
          <>
            <Button
              onClick={() => {
                setHelp(false);
                navigate("resources");
              }}
            >
              查看资源体系
            </Button>
            <Button variant="primary" onClick={() => setHelp(false)}>
              开始体验
            </Button>
          </>
        }
      >
        <div className="help-content">
          <p>
            建议从 FB-0248 开始：阅读问题 → 查看材料 → 返回回复 → 报告处理 →
            独立人工确认。
          </p>
          <p>
            反馈、材料、在线检查、文件、历史和恢复均提供代表性路径。所有服务操作使用固定样本；回复与草稿在当前会话内保留，刷新会重置。
          </p>
          <p>
            结果未知和只读场景可在“连接与权限 →
            原型状态”中切换。未知请求通过“操作恢复”查询原回执，不重发原输入。
          </p>
          <p>页面上的 DancingAI 工具用于真实检查、采集和提交原型评审反馈；原型中的业务操作仍使用样本。</p>
          <p>⌘ / Ctrl + K 打开导航搜索。</p>
        </div>
      </Dialog>
    </Surface>
  );
}
createRoot(document.getElementById("root")!).render(
  <>
    <WorkbenchFrame />
    <DancingAI />
  </>,
);
