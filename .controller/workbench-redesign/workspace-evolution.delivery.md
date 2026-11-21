---
schema: delivery
status: active
description: 在现有 6237 将验证过的 Workbench 工作区设计接到真实能力并验收。
stages:
  feedback:
    status: active
    description: 收拢导航/设置、完成原反馈内的处理与恢复，分别测量并修复真实读取成本。
    tasks: [./tasks/workspace-feedback.task.md, ./tasks/workspace-latency.task.md]
  tools:
    status: completed
    description: 项目源码及在线检查以实际提供和权限接入，完成带材料的反馈路径。
    tasks: [./tasks/workspace-native.task.md]
---

依据[已验原型](../../workbench/prototype/workspace-review/README.md)、[设计交付及 WB-1～WB-4](workspace-design.delivery.md)、[业务 Block 设计](../../workbench/.docs/workspace-blocks.design.md)与[当前领域](../../workbench/.docs/domain-model.md)。用户本轮授权正式实现并强调一致 UI、从用户任务理解每一页、可维护的完整流程。没有增加跨项目统计、账号管理和远程固定 Context 的授权与产品承诺。

mezu 负责正式应用壳、Source 与旧链接组合（`App.tsx`、`secondary.tsx`、`files.tsx`、`frame*.tsx`、导航、独立壳样式），业务 Agent 分别拥有反馈主体、读取链诊断/修复及在线检查。共享呈现样式只在清楚归属下编辑，不覆盖并行工作；必要共享 API 先约定。App shell 校验已准入空间、显示真实来源与权限；菜单与 Ctrl/Cmd+K 用同一项规则。仅有真实 Source 才显示项目源码，只有 Native 公布才显示开发工具；旧路由继续按原身份解析。auth 历史有配置与准入入口，本机独立 profile 不删除。

由 mezu 在现有 6237 用 Chrome 宽/窄尺寸走查真实反馈、旧地址、附件、源码、在线连接和回退，结合定向测试验证 provider 写入/回执。使用临时存储执行自动化写入验证，勿污染现有服务数据。不另起预览、代理或 launcher；不手动停止现有 6237；允许原开发监督进程按需增量构建。保留静态原型的独立预览。通过后更新 Sitemap 的实际可见性、领域文档和维护入口，各项描述区分测试与实测。

当前整批已接线：能力导航及顶部设置、Source discovery/目录/只读原文/快照草稿、反馈主体与就近材料、精确 Context 兼容读者、Native 已读字段到普通附件草稿。反馈 owner 已完成 17 项受控 React/controller、8 项原回执/schema、模型及独立生产闭包检查。Source 临时真实 provider 的权限复核与不可变快照 2 项已通过。Native owner 完成边界、隔离浏览器与临时真实提交/附件回读。上述独立验证不替代 6237 实际组合验收。

6237 继续使用既有 Vite/API 与原数据。并行 Page 构建期间，`dev-server.mjs` 暂缓 HTTP；该窗口的 curl/Chrome 超时不计作 API 延迟。一轮 Page 发布因过渡导入缺失回退，后续正常增量发布恢复。Playground Vite 监听根外 Workbench 源文件，直接加载可变的 workspace ESM，预打包 React、Radix、oRPC 等第三方依赖，避免缓存旧协议和因按需补包使旧 chunk 地址失效。配置由同一监督器自然加载。在新配置的观察窗口，Playground 和 Workbench 均正常渲染，未再记录失效优化 chunk。窄屏冷开导航复验发现准入完成曾重建外壳；稳定挂载 ServiceContext 后，已打开的导航保留。

2026-11-18 的实际组合验证（Chrome、既有 6237、只读业务数据）：

- **WB-1**：1440 与 390 的原反馈深链、标题单行省略、两个就地复制按钮、直接状态控件、复制 Toast，打开材料即预览当前附件。每个尺寸各 1 次所选 feedback read、1 次 attachment read；关闭保留原回复草稿和焦点，队列标题紧凑，无横向溢出或页面异常。截图 `/tmp/workbench-feedback-{1440,390}-materials.png`。
- **WB-2**：1440 与 390 的旧总览回反馈、真实能力导航、只读 README→`source-snapshot.json` 草稿、关闭后窄屏文件目录焦点、旧连接路由的真实 `service:dancingai-development` 及 Source 权限。打开默认反馈没有读取 Source 目录或 Context 目录。截图 `/tmp/workbench-source-{1440,390}.png`。
- **WB-3**：实际 Workbench Runtime → 选择在线文档 → 组件结构、源码位置 → 显式选择组件身份 → `native-component.json` 草稿。实读后桌面左右两列、390 纵排且无溢出；文档信息可展开。截图 `/tmp/workbench-native-{1440,390}.png`。实际发布与附件回读用临时 provider；未在 6237 提交。
- **WB-4**：实机缺失 Context 保留原地址、只读一次指定材料、不列目录，返回原反馈深链；匹配、未关联及 lane 失败由 17 项受控 UI/controller 验证。未知回执只核对、不重发由控制器和临时 provider 场景验证。未在现场制造失败写入。

最终 Native 两列、Source 目录宽度及紧凑材料 reader 已纳入 Workbench strict typecheck 和独立生产闭包。分段读取合入后，`node workbench/scripts/build-current.mjs --out /tmp/workbench-evolution-staged-mezu-20261118` 成功；保留现有大 chunk 和动态导入提示。冒烟驱动及截图在 `/tmp`，使用现场数据而非原型 fixture，不声称同数据像素一致。测试分层、模型和维护入口在各 Task 与 Workbench 文档中链接。

功能闭环已接通。反馈读取移除逐项重复读、详情主记录重复读、附件目录无关讨论查询。25 项定向场景覆盖 files/SQLite、原准入、祖先、取消及真实提交回读。性能阶段仍 active：[读取任务](tasks/workspace-latency.task.md)记录早两批各五轮、同源文件副本分段、已证实的共享路径校验冷编译和持续解析成本。

旧完整读法五轮均 200（`/tmp/workbench-measure-recovered-6237.jsonl`）：独立评论列表首轮 3759ms、中位 576ms；详情首轮 25643ms、中位 395ms、随后四轮 375–721ms。该窗口没有新的 dev 构建记录，宿主 I/O 等待偏高，不能精确解释该次长尾构成。

同源 80 份载体副本分段（`/tmp/workbench-detail-probe-yG2H2O`）明确了阻塞路径：全新持久索引首个旧详情 6463ms，回复查询 6359ms，正文/材料各 27ms；已有索引的新进程首个旧详情 3279ms，回复查询 3181ms。现在 Workbench 分开读取会话成员、评论正文/附件目录和回复。新冷索引对照正文 210ms，随后回复 6934ms、其中原回复查询 6852ms；两轮负载不同，不能把它作为接口加速百分比，能确认回复不再挡住正文。完整读合同以及原准入、覆盖和祖先验证保留。最终 27 项 files/SQLite 场景、18 项组件场景、API 投影、strict Product 类型通过。6237 的 1440 和 390 分别观察到一次正文请求、一次讨论请求、打开材料一次附件字节请求，没有调用旧完整读法；未知 Context 精确回原反馈仍通过。

剩余是独立列表首次目录成本和回复索引自身的长尾。只有在稳定窗口拿到同请求的路径校验编译、候选解析、索引首次核验和宿主等待分段后，才改变底层供给；不以跳过诊断或跨请求缓存替代。回复自动加载，失败可就地重试，正文和材料可继续操作。
