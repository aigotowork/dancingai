---
schema: task
status: completed
description: 让 Workbench 的项目交接优先走可直接执行的 CLI 与清楚的认证检查。
agents: [{"scope":"/home/long/works/longwork/dancingai/.agentx","generation":"037ed251-09f3-4f72-ada7-9b152f0b25df","participant":{"canonical_name":"pita","incarnation_bits":4745319152230756560}}]
---

# 项目 CLI 优先接入 Agent

用户已批准落实建议：项目接入的「交给 Agent」默认给可执行的 CLI 路径，curl 保留给排障。目标是项目地址只配置一次，项目令牌由 Agent 宿主私下提供，执行后直接确认连接、权限和读取结果；没有值、目标不一致或权限不够时给准确下一步，不能假报已连接。继续保留「网页接入/submit」和「处理反馈/manage」两种真实任务，默认可从没有目标网页 URL 的项目设置委派 manage。不要把浏览器已有登录、自动取令牌或公开 npm 发布写成现有能力，也不要凭空设计新 OAuth、凭据库或重复协议。

领域子主控按用户约定先用 AgentX 原生 Plan 再实施。先核对官方 dev 的 Workbench AgentHandoff、CLI/连接配置、生产项目 quickstart、任务链接和相关 Chrome/包外 CLI 场景；主工作树可能来源不同，不用本地 HEAD 代替官方。提出并实现对齐的 UI/可复制说明/公开文档：明确支持的 Node 版本，使用完整项目 URL 从本项目下载自包含 CLI，复用已支持的 endpoint/connect 配置和私有 `DANCINGAI_TOKEN`；先 `discover` 校验实际项目、角色和能力，再运行正确角色的命令。默认交接到 Agent 的系统文案使用英文，界面保持中文，项目地址、名称和用户数据原样。确保生成命令路径及 shell 引号正确，永不把令牌展开进剪贴板、URL、命令行或日志；失败/部分效果保持查原回执、不盲重发。是否新增轻量 CLI 入口由领域 Plan 决定，只有它能减少重复或产生可验证用户收益才做。

验收官方候选的真实 Workbench 浏览器操作：在没有填写业务网页的已登录合成项目，从项目接入获取 manage 指令；实际下载本候选 CLI，在空目录和经私有环境注入的合成令牌执行交接步骤、发现角色、列表/选定反馈读回；缺/错令牌、submit 越权和错目标有明确行为且不泄露。保留网页接入分支，复用已有包外/Chrome 发布旅程，校验生成的对外文档与产物。独立检出、走正常 PR/CI 到正式 dev，再核对部署/公开文档及授权边界。不读写真实反馈、不发生产、不修改现有账户密码或发布配置。本任务启动时有另一生产 PR #26：先协作确认发布窗口和 dev 冻结要求；可并行实现/独立分支验证，不抢该 PR 候选或推进生产。

## 当前进展

- 原生 Plan 已提交。独立工作树基于官方 `dev` 的 `8000d8c`，实现位于 [PR #27](https://github.com/aigotowork/dancingai/pull/27)。复用单文件 CLI 及现有 discovery，项目设置默认 manage，保留 submit 网页入口。
- `pnpm check:agent-docs` 已通过。隔离候选 `a0ef471` 的 Chrome A3 已验收实际剪贴板、空目录 CLI、身份与角色、列表与选定正文、四条拒绝路径、令牌无泄露及公开文档字节。原外部网页提交、包外 CLI 回执核对与 Node SDK 基线也通过。PR 最新提交 `cea62d9` 补充不透明参数的 `--`。[正式 Validate Worker](https://github.com/aigotowork/dancingai/actions/runs/46122584651/job/140910106353) 全部通过，含 A3、外部网页提交及包外 CLI/SDK。初次本地全量验收遇到 W3 的 Chrome 导航丢失响应正文。最新提交的本地 Account Workbench 专项复跑 8 条旅程全部通过。
- #26 已合入 main 且生产核验通过。发布负责人已授权接手 dev 窗口。在确认无并发 dev 部署及同树后，使用常规 fast-forward 将 dev 从 `8000d8c` 同步到 `944479c`。[同步部署](https://github.com/aigotowork/dancingai/actions/runs/46124335771)和 [#27 候选 CI](https://github.com/aigotowork/dancingai/actions/runs/46124372228)进行中。#27 候选 `f4e031a` 与已验收树 `2ebb3c7` 相同。
- 同步部署的公开边界与既有合成探针通过。#27 正式候选 `f4e031a` 的全量 Validate Worker 已通过。#27 正常合并到 dev 的 `b9a75ee`，源树仍为 `2ebb3c7`。[正式 dev 部署](https://github.com/aigotowork/dancingai/actions/runs/46125087248)通过，Worker 版本为 `f8003185-2afe-4de5-ab69-845609c20f10`。

- 部署回执确认 21 条候选旅程、线上公开检查、受控合成项目的只读 Chrome 探针及注销验收。独立复核 Workbench 入口、公开 CLI、浏览器脚本、插件及文档字节，账户和 xdancingai 项目描述符匿名获取被拒，隐藏 map 返回 404。
- 隔离候选的交接 CLI 实际执行 manage discovery、列表、选定反馈读回及 submit discovery，另验证四条拒绝路径。原 Chrome 外部网页提交由网页发起，CLI 核原回执并读回。包外宿主基线另在临时合成项目使用 CLI 创建反馈、观察、提交处理报告并查回执。正式 dev 的 xdancingai 只核公开资产和匿名边界，未读写真实反馈。main 保持 `944479c`。
