---
schema: task
status: completed
description: 用本地下载版 CLI 和连接配置实测正式 dev xdancingai，收敛接入阻碍。
agents: [{"scope":"/home/long/works/longwork/dancingai/.agentx","generation":"037ed251-09f3-4f72-ada7-9b152f0b25df","participant":{"canonical_name":"hule","incarnation_bits":4745319163092625193}}]
---

# 正式 dev xdancingai 的本地 CLI 实测与简化

用户明确要求在本地用 CLI 实际跑一遍正式 dev `https://dancingai-dev.aigotowork.work/projects/xdancingai/`，并优化配置文件工作流。允许恰好一条明确标记的合成反馈，执行前确认 HTTPS 域名、项目 ID 及项目权限；查原请求 ID 回执，不列出或读既有真实反馈，不向生产写入，不改账号或轮换线上项目令牌，不重复提交结果不明的请求。优先使用现有正常获准的项目级身份，供给途径只限获得授权、可正常操作的凭据来源；禁止读取秘密值到输出、从 CI 导出、扫私有文件、试探替代密码或绕过项目授权。确实没有本地项目凭据时精确报卡点及最小正常授权动作；继续隔离同版的完整链路和产品修正。若实际只能在受控 CI 使用某凭据，区别环境，不把 CI 写验叫本地；未另行授权不挪用发布令牌写真实项目。

原生 Plan→Default IMPLEMENT。与 [CLI 交接 #27](project-cli-agent-onboarding.task.md) 子主控 pita 对齐，先不要抢合入窗口；本任务拥有深入的 config/CLI 调用体验和现网测试，不重复改 UI。用空的独立目录走当前 CLI 真实接入：下载项目提供的脚本，用 `dancingai.connection.json`（至少 endpoint，可绑定预期项目与凭据环境变量名；不保存令牌值），记录原 `discover`、真实 `feedback create` 或 `feedback submit` 的最小有效调用、输出、意图/原请求 ID、`feedback request` 对账是否确定保存。报告本地命令与省掉的操作，不披露秘密或已有项目内容。预先保存原请求，仅执行一次。若使用 manage 复核，只按合成 record ID 读该条。

从实测改造确实增加复杂度的步骤，尤其查 `--connection-config @FILE`/普通路径、env 反复设置、旧 endpoint 覆盖显式配置、绑定项目和角色、缺凭据的可操作提示、常用写入最少参数与原请求恢复。以用户想要的「指明配置后只跑短命令」为标准，复用原生输入和回执，避开自动扫描凭据、隐藏业务写入或新协议。既有显式用途以错误可判定的方式保留；新简化清晰记录优先级、默认和冲突行为，文档与 #27 交接保持一致。对照现有正式基线的真实行为，独立 git 检出，针对命令行和仓外用户做有意义的回归，提交正常 dev PR/验收，不发生产。

## 正式 dev 本地验收

- Node.js v24.22.2，在仓外空目录下载正式 `xdancingai` 项目公开的单文件 CLI，SHA-256 `dc833b418f1c7c5b5450a80aa483b76e9892310b938c52935561cf6e6d7f2cc7`。该版普通文件路径报 `requires @FILE`，因此下列基线命令用 `@FILE`。
- 通过已经授权的一次性本机 dev 登录资料登录，读取后立即 unlink。Workbench 的项目设置入口成功揭示已有 submit 令牌，仅在本地受控 CLI 子进程环境注入 `DANCINGAI_TOKEN`。登录与揭示均 HTTP 200，验证完成后退出登录 HTTP 200，原会话再查 `account/me` 返回 401。没有保存令牌或 Cookie。
- 配置文件仅含 `{"endpoint":"https://dancingai-dev.aigotowork.work/projects/xdancingai/","projectId":"xdancingai"}`。下列三次本地 CLI 调用依次完成，discovery 预先核实 HTTPS、协议、`xdancingai`、`service:xdancingai:submit` 及 `create=true`、`read=false`。提交前保存原 JSON，含唯一 `requestId`、带 `[合成验收]` 标签的正文及 `contextRefs: []`。

```sh
node ./dancingai-v5.mjs --connection-config @dancingai.connection.json discover
node ./dancingai-v5.mjs --connection-config @dancingai.connection.json --input @request.json feedback create
node ./dancingai-v5.mjs --connection-config @dancingai.connection.json feedback request -- 80e735f4-ddd1-4e12-8abb-159d5dcfee5b
```

仅一次 create，返回 `saved`。按原 ID 查得 `found → saved`，回执的原请求与合成正文匹配，记录 ID 为 `feedback/anno-kDSBb4uR`。无真实反馈读取。后续写入验证只在隔离候选运行。私有本地证据目录为 `/tmp/dancingai-dev-local-evidence-ZIzXqM`。

本机证据落盘时间差约为：下载完成至 discovery 含登录及令牌揭示 4.94 秒，预存原请求至 create 2.73 秒，create 至回执 3.28 秒。

## CLI 纠正

基于已验收的 #27 提交 [PR #28](https://github.com/aigotowork/dancingai/pull/28)。普通路径和 `@FILE` 均可用；显式文件绑定地址和项目，缺凭据提示具体注入变量；最短提交只需请求 ID 和正文。保留原生回执查询。CLI 17 项、包外下载旅程、模拟传输丢失后的单次写入与回执恢复、部署构建及文档检查通过。跟踪 [Validate Worker](https://github.com/aigotowork/dancingai/actions/runs/46125900803)。

Validate Worker 全量通过，#28 已在 #27 正式验收完成后合入 `dev` 的 `4f4e65f`。[正式 dev 部署](https://github.com/aigotowork/dancingai/actions/runs/46126550569)成功，包含公开授权与 Chrome 验收。

部署后在空目录重新下载，CLI SHA-256 `21be361b66bfff02e6314c76a2fe89095ceac36c380f39a8c30fb8d9e68ddfc5` 与本地发布构建一致，公开 quickstart 与生成的文档字节一致。带旧环境地址时，普通路径与 `@FILE` 均到达正式项目并返回 `missing-project-token`；错误项目 ID 返回 `project-identity-changed`。正式 dev 仍仅有前述单条授权合成提交，候选写入旅程均在隔离项目。
