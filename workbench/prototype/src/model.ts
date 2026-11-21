/** @aiPurpose Supply deterministic view fixtures and a source-linked resource inventory; these are not service records or a second domain contract. */
import type { LucideIcon } from "lucide-react";
import {
  LayoutDashboard,
  MessageSquare,
  Layers,
  Scan,
  Files,
  History,
  RotateCcw,
  Shapes,
  Settings2,
} from "lucide-react";
export type Area =
  | "overview"
  | "feedback"
  | "contexts"
  | "inspection"
  | "files"
  | "history"
  | "recovery"
  | "resources"
  | "settings";
export const navigation: {
  id: Area;
  label: string;
  icon: LucideIcon;
  group: string;
}[] = [
  {
    id: "overview",
    label: "工作总览",
    icon: LayoutDashboard,
    group: "工作空间",
  },
  { id: "feedback", label: "反馈处理", icon: MessageSquare, group: "工作空间" },
  { id: "contexts", label: "现场材料", icon: Layers, group: "工作空间" },
  { id: "inspection", label: "在线检查", icon: Scan, group: "工作空间" },
  { id: "files", label: "文件评审", icon: Files, group: "留存与交接" },
  { id: "history", label: "历史记录", icon: History, group: "留存与交接" },
  { id: "recovery", label: "操作恢复", icon: RotateCcw, group: "留存与交接" },
  { id: "resources", label: "资源与能力", icon: Shapes, group: "管理" },
  { id: "settings", label: "连接与权限", icon: Settings2, group: "管理" },
];
export type FeedbackStatus = "open" | "addressed" | "resolved";
export const statuses: Record<FeedbackStatus, string> = {
  open: "待处理",
  addressed: "待复核",
  resolved: "已解决",
};
export type Feedback = {
  id: string;
  title: string;
  target: string;
  page: string;
  status: FeedbackStatus;
  author: string;
  initial: string;
  time: string;
  body: string;
  kind: "component" | "element";
  context: string;
  tags: string[];
  replies: { author: string; body: string; time: string }[];
  report?: string;
  verified?: boolean;
};
export const feedbackFixtures: Feedback[] = [
  {
    id: "FB-0248",
    title: "窄屏下筛选区域挤压正文，主要操作不易发现",
    target: "FilterToolbar",
    page: "/reading-room/library",
    status: "open",
    author: "林悦",
    initial: "悦",
    time: "10:42",
    kind: "component",
    context: "CTX-0086",
    tags: ["交互体验", "响应式"],
    body: "在 390px 宽度下，筛选区域占用了接近一半的首屏，导致书籍列表和“继续阅读”操作被挤到屏幕下方。\n\n建议将低频筛选收进本地弹层，保留搜索和当前选中条件。关闭筛选后，应回到原位置并保留搜索词。\n\n请同时核对键盘焦点与长标题的显示，避免只在默认数据下看起来正常。",
    replies: [
      {
        author: "周然",
        body: "已定位到 FilterToolbar。现有筛选在窄屏下全部纵向展开，准备改为紧凑工具栏。",
        time: "10:51",
      },
      {
        author: "林悦",
        body: "请保留已选筛选的摘要，切换视图时也不要清空搜索词。",
        time: "10:56",
      },
    ],
  },
  {
    id: "FB-0247",
    title: "阅读进度在刷新后恢复到旧位置",
    target: "ReadingProgress",
    page: "/reading-room/read/quiet-morning",
    status: "open",
    author: "陈一",
    initial: "一",
    time: "10:28",
    kind: "component",
    context: "CTX-0085",
    tags: ["状态保留"],
    body: "阅读到第三段后刷新，进度仍停留在第一页。需要保留当前书籍的实际阅读位置，不应使用另一篇文章的旧进度。",
    replies: [],
  },
  {
    id: "FB-0246",
    title: "卡片标题过长时遮挡收藏按钮",
    target: "BookCard",
    page: "/reading-room/library",
    status: "addressed",
    author: "周然",
    initial: "然",
    time: "09:54",
    kind: "component",
    context: "CTX-0084",
    tags: ["视觉细节"],
    body: "《那些在漫长夜晚仍然闪闪发光的日常》标题占满两行后，收藏按钮被正文遮挡。请独立保留操作空间。",
    report: "已将收藏按钮放入独立操作槽，长标题限制两行；需要在窄屏下核对。",
    replies: [],
  },
  {
    id: "FB-0245",
    title: "空搜索结果缺少清除筛选入口",
    target: "EmptyResults",
    page: "/reading-room/library",
    status: "open",
    author: "林悦",
    initial: "悦",
    time: "09:36",
    kind: "element",
    context: "CTX-0083",
    tags: ["可发现性"],
    body: "没有结果时，用户只能逐项取消筛选。希望在空状态直接清除条件，并保持当前书架范围。",
    replies: [],
  },
  {
    id: "FB-0244",
    title: "章节切换后键盘焦点未回到标题",
    target: "ChapterNavigation",
    page: "/reading-room/read/quiet-morning",
    status: "open",
    author: "陈一",
    initial: "一",
    time: "昨天",
    kind: "component",
    context: "CTX-0082",
    tags: ["可访问性"],
    body: "键盘切换下一章之后，焦点停在旧章节的按钮上。应提供清晰的当前章节焦点。",
    replies: [],
  },
  {
    id: "FB-0243",
    title: "夜间模式下引用文字对比度不足",
    target: "QuoteBlock",
    page: "/reading-room/read/slow-days",
    status: "addressed",
    author: "周然",
    initial: "然",
    time: "昨天",
    kind: "element",
    context: "CTX-0081",
    tags: ["视觉细节"],
    body: "引用文字与背景过于接近，低亮度下难以阅读。",
    report: "已更新引用文本的语义色，等待人工检查。",
    replies: [],
  },
  {
    id: "FB-0242",
    title: "目录关闭后丢失原滚动位置",
    target: "TableOfContents",
    page: "/reading-room/read/slow-days",
    status: "resolved",
    verified: true,
    author: "林悦",
    initial: "悦",
    time: "11月14日",
    kind: "component",
    context: "CTX-0080",
    tags: ["状态保留"],
    body: "目录关闭后应恢复正文阅读位置。",
    report: "已保留原滚动容器；人工对照已确认。",
    replies: [],
  },
  {
    id: "FB-0241",
    title: "只读访客不应出现提交操作",
    target: "FeedbackComposer",
    page: "/reading-room/library",
    status: "resolved",
    verified: true,
    author: "陈一",
    initial: "一",
    time: "11月14日",
    kind: "component",
    context: "CTX-0079",
    tags: ["权限边界"],
    body: "访客只能阅读已发布的材料，不应出现提交入口。",
    report: "已按准入能力控制操作。",
    replies: [],
  },
];
export type ResourceDefinition = {
  id: string;
  name: string;
  english: string;
  definition: string;
  identity: string;
  relationship: string;
  methods: string[];
  boundary: string;
  source: string;
  area: Area;
};
export const resourceDefinitions: ResourceDefinition[] = [
  {
    id: "feedback",
    name: "反馈",
    english: "Feedback",
    definition: "围绕具体对象的当前问题、讨论及处理记录。",
    identity: "spaceId + feedbackId / address",
    relationship:
      "属于一个 Space；显式引用 Context 和附件；包含回复与处理依据。",
    methods: [
      "列出 / 读取",
      "创建反馈",
      "回复",
      "变更普通状态",
      "观察 / 比较依据",
      "报告处理",
      "人工确认 / 继续处理",
    ],
    boundary: "普通状态不代表人工确认；处理与状态可能部分完成。",
    source: "packages/api/src/feedback-service/contract.ts",
    area: "feedback",
  },
  {
    id: "context",
    name: "现场材料",
    english: "Context",
    definition: "采集时固定的组件或元素现场，不等于当前在线页面。",
    identity: "resourceAddress + lane",
    relationship:
      "被反馈显式引用；包含 summary、snapshot、structure、source、state、visual 六个读取侧面。",
    methods: [
      "浏览目录",
      "读取摘要",
      "读取快照 / 结构",
      "读取源码位置",
      "读取状态",
      "读取图像",
    ],
    boundary: "保存的结构或图像不能授予在线操作权限；缺失侧面标为不可用。",
    source: "packages/inspection-contracts/src/context/contract/schema.ts",
    area: "contexts",
  },
  {
    id: "runtime",
    name: "在线页面",
    english: "Runtime / Document",
    definition: "某项目下当前连接的浏览器文档及其瞬时能力。",
    identity: "projectId + sessionId + connectedAt",
    relationship:
      "项目与 Space 通过显式绑定关联；提供组件、元素与当次运行能力。",
    methods: [
      "发现连接",
      "选择文档 / 组件",
      "读取结构与状态",
      "按当前能力执行检查",
      "采集现场",
    ],
    boundary: "重新连接需重新确认身份和能力；HTTP 身份不自动授予 Native 权限。",
    source: "workbench/src/service-feedback/NativeInspection.tsx",
    area: "inspection",
  },
  {
    id: "review",
    name: "检查记录",
    english: "Review / Issue",
    definition: "留存的检查结论、Issue 及原始检查依据。",
    identity: "projectId + reviewId / issueId",
    relationship:
      "关联原 Review、Issue 与当时证据；可独立于在线 Runtime 阅读。",
    methods: ["读取历史", "查看检查依据", "读取 Issue", "查看验证结果"],
    boundary: "历史只读取当时资料；阅读历史不重放原操作。",
    source: "packages/inspection-contracts/src/protocol/service/history.ts",
    area: "history",
  },
  {
    id: "file",
    name: "评审文件",
    english: "File / Review / Handoff",
    definition: "明确配置目录中的文件、反馈与固定交接资料。",
    identity: "sourceId + 原文件相对路径",
    relationship: "Source 明确声明目录及只读 / 可写；评审引用固定依据。",
    methods: [
      "浏览目录",
      "阅读 / 搜索",
      "就地评审",
      "按权限保存",
      "生成固定交接",
    ],
    boundary: "只读来源不能写入；固定交接不等于远程成功投递。",
    source: "workbench/local/README.md",
    area: "files",
  },
  {
    id: "request",
    name: "原操作",
    english: "Request / Receipt",
    definition: "一次原始请求、输入与其可查询回执。",
    identity: "server + actor + space + requestId",
    relationship: "对应原反馈 / 原尝试；与当前视图寿命分别保留。",
    methods: ["读取原输入", "查询原回执", "核对部分结果", "查看拒绝原因"],
    boundary: "结果未知时冻结原输入；未查到回执不允许自动重发。",
    source: "workbench/src/service-feedback/recovery/results.ts",
    area: "recovery",
  },
  {
    id: "scope",
    name: "范围与准入",
    english: "Space / Project / Source",
    definition: "反馈范围、Native 项目、本地来源各自负责独立的资源边界。",
    identity: "spaceId / projectId / sourceId",
    relationship:
      "身份、连接、能力与 Origin 共同决定可用操作；关联须显式配置。",
    methods: ["选择准入范围", "查看连接", "查看当前能力", "查看项目绑定"],
    boundary: "Space、Project、Source 不能互换；前端导航不能授予权限。",
    source: "workbench/src/service-feedback/admission.tsx",
    area: "settings",
  },
];
export type Route = { area: Area; selected?: string };
export function readRoute(): Route {
  const [area, selected] = location.hash.slice(2).split("/");
  return {
    area: navigation.some((x) => x.id === area) ? (area as Area) : "feedback",
    selected: selected ? decodeURIComponent(selected) : undefined,
  };
}
export function navigate(area: Area, selected?: string) {
  location.hash = `/${area}${selected ? `/${encodeURIComponent(selected)}` : ""}`;
}
