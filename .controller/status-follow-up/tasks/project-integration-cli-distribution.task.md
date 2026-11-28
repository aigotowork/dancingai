---
schema: task
status: completed
description: 梳理项目从网页到 CLI 的完整接入，并交付标准 dancingai 命令体验。
agents: [{"scope":"/home/long/works/longwork/dancingai/.agentx","generation":"037ed251-09f3-4f72-ada7-9b152f0b25df","participant":{"canonical_name":"kato","incarnation_bits":4745319169021129469}},{"scope":"/home/long/works/longwork/dancingai/.agentx","generation":"037ed251-09f3-4f72-ada7-9b152f0b25df","participant":{"canonical_name":"lode","incarnation_bits":4745319172016164832}}]
---

# 完整项目接入与正式 CLI 命令

用户要求审视并优化从项目接入指南到网页、CLI 查看与提交的全链路，日常命令应为 `dancingai …`，不让用户反复运行内部 `node dancingai-v5.mjs …` 文件名。沿用项目地址配置一次、凭据由宿主私下注入、项目/角色明确、写入能查原回执的约定；保留项目连接的安全属性和已有真实消费方。先由 AgentX 原生 Plan，再 IMPLEMENT。可分派领域子 Agent。只使用官方 dev 候选以及隔离合成项目；不做生产晋级、公网 npm/CDN 发布或写入真实反馈。

实际核对当前发布路径：Workbench「项目接入」「交给 Agent」、公开 `llms.txt`/quickstart/Source Map 指南、React 组件与托管脚本的适用范围、项目 Origin/CSP、submit/manage 分离、同次私有图发布、包外 CLI 的下载/安装/升级/PATH、Node 版本、连接、查看/提交/原回执。记录从空目录实际复跑的步骤、触发的问题及优先级；前台文字把任务和结果讲清楚，不把 API/curl 或底层构建名当作主要入口。通过至少一个实证的代表性新项目，完成网页反馈→CLI 读同条，以及 CLI 一次写→原回执→Workbench 同条；核对 submit 越权和环境串线拒绝。明确哪些步骤可以当场消除、哪些依赖正当身份、Node、网络或项目接入内容。

现有完整 `@dancingai/cli-host` 已声明 `dancingai` bin；托管服务器从另一个入口发布自包含 `dancingai-v5.mjs`。核对支持平台、发布状态与可下载品，提出最小可用的 `dancingai` 安装入口或自包含标准包装；复用同一份现存托管 CLI 和命令合同，禁止另写一套命令/认证或把内部 SDK 文件当最终产品。保留已有下载/SDK/明确消费方所需的实际契约；不虚构 npm 已发布、不要求 curl 管道执行远端脚本、不将 token 放入工件、配置、命令行、网页或日志。安装选择适合现有平台和实际商用边界，支持任务目录和可调用 PATH，说明普通终端和 CI 的统一用法；只宣传真实验证的平台。#27 生产前的 dev 交接已交付；hule 持有 [#28 CLI config/认证提示与写参数](dev-xdancingai-cli-journey.task.md)，nami 持有弹窗选取。与其协调，避免重做配置解析或同时写相同 release 旅程，合入基于最新验证完的官方 dev。

交付可审查的接入结构及摩擦清单、可用改动、独立目录/无仓内依赖的安装和 `dancingai` 命令回归（真实 Node + Chrome + Worker），接回现有发布测试；走普通 dev PR 与正式部署并核对公开安装/指南资产。实证的更大工作如可选分发渠道、独立授权体验单列，不以承诺代替已通过的交付。

## 接入路径与摩擦

Workbench 的「项目接入」提供网页入口、安装命令和 Agent 指令。外部页面使用托管脚本，已接入 React 组件或 `mount()` 的项目在已有入口设置项目地址。浏览器用 submit 连接；CI 要定位源码时，用同项目 manage 在对应 JS 发布流程私发同一构建的 Source Map。终端或 Agent 从项目公开下载同一份自包含 `.mjs`，用 `PATH` 中的 `dancingai` 连接、查看和提交。SDK 仍导入原文件。项目地址、ID 与预期权限写在连接文件，令牌值留在宿主进程环境。

| 优先级 | 复现与处理 |
| --- | --- |
| P1 | 原下载能直接执行，但帮助和交接仍暴露 `node dancingai-v5.mjs`。仓外安装使用现有 ESM、相对符号链接和 Node shebang，重新运行同一命令升级。自定义 `PATH` 可用含空格的绝对目录，冒号不可用。下载、内容或版本检查失败保留原文件。 |
| P1 | 独立复核发现手动安装候选曾在配置解析失败后继续下载，和在原请求无法写入时继续提交的指南路径。修正为显式依赖前一步成功，下载 HTTP 200 且校验后才替换，写入失败后用原 ID 对账。 |
| P1 | 浏览器 Origin 和 CSP、Node、网络、项目及角色授权，均需真实供给。网页入口检查可先做；反馈写入、读取和 Source Map 私发按照各自角色验证。 |
| P2 | 用户级 `PATH` 与任务级安装共用配方。npm 的 `@dancingai/cli-host` 和 `@dancingai/cli` 在本次基线核对均为 404。可选分发渠道和独立授权体验保留为后续议题。 |

Linux x86_64 Bash 仓外验证了 Node 24.21.0 和 24.22.2 的裸命令帮助。独立复核用本地合成响应验证了 302、404、损坏 JS、Node 18、坏 JSON、含空格路径及旧安装保留，确认公开下载无 Authorization 且 discovery 使用私下注入的所选凭据。CLI 命令测试 14 项通过。

## 隔离候选实测

- 从空任务目录执行公开指南里的安装段，保留 `.dancingai/bin` 并用 `PATH` 调 `dancingai`。实际 Node 24.22.2、Chrome 147、Wrangler Worker、D1/R2 用同版候选。重复安装、自定义路径、模拟旧版更新及失败保留均已执行。包外 I2 验证原下载 SDK 和传输结果丢失后查询原请求。
- I1 在新建合成项目 `alice-project` 用跨 Origin 网页与实用 CSP 发送一次。按原请求 `6203d3bc-689d-4f32-8183-c5c0283a8deb` 找到 `feedback/anno-YkwVKYJ4`，manage CLI 与网页正文一致。submit 读该条被拒。
- 同一合成项目内，CLI 预存请求 `c330b433-60f8-43de-aa07-69a8f4199c31`。错项目和错凭据先被拒，正确 submit 成功写入一次并按原 ID 查得 `feedback/anno-4Xi2zpOf`。已登录的 Chrome Workbench 打开同 ID 并核对正文。
- A3 在 Chrome 复制 Workbench 的安装命令、manage 任务与网页 submit 任务，在仓外执行并核对候选 CLI 和公开文档的字节。缺凭据、坏凭据、角色不符、目标不符、submit 读请求以及匿名禁区均由候选回归核对。公开指南的写入代码另用合成终端复现，原请求无法保存时不会提交或查回执，提交响应未确认时仍查询同一原 ID。

## 正式 dev

- [PR #29](https://github.com/aigotowork/dancingai/pull/29) 的 HEAD 为 `40dd78c`。本地 `cb92e14` 的 21 条托管回归均通过，含 A3、I1、I2、I4。之后修订的公开写入段已在隔离终端分别验证前置失败和查原请求。完整 PR [Validate Worker](https://github.com/aigotowork/dancingai/actions/runs/46128562388) 已通过。
- dev 基线 `4f4e65f`，GitHub 合并候选与最终提交 `9695597` 均为树 `36bea2fa7314b2da3bc47fc4ecf4e12ca07e3b89`。[正式 dev 部署](https://github.com/aigotowork/dancingai/actions/runs/46129324753) 成功，Worker 版本 `1fbbf8aa-8902-4e16-bb34-c1ca96e95a9f`。正式候选 21 条发布旅程和上线后受控合成项目 Chrome 只读探针通过。
- 公网从空目录执行正式项目 quickstart 的安装段，`dancingai --help` 首行使用新名称。CLI SHA-256 `c98fb1540d974d5a0d157ec52d855c9b2fb7a0f95d6e4173fcdfd66d40aa8b62` 与部署回执相同，Workbench JS 与回执一致。公网 `llms.txt`、quickstart 和 Source Map 指南逐字节匹配已生成资产。跨站下载 403，ETag 再验证 304，账户和项目描述符匿名 401，私有 map 404。正式 dev 人工复核仅请求公开资产与匿名边界。
