---
schema: task
status: completed
agent: lazu
description: 根docs的llms入口、原生对象与Feedback任务文档及Feedback OpenAPI维护。
---

用户要求在项目自身docs维护Agent可读体系，纳入全局注入对象用法、Feedback处理工作流及Feedback OpenAPI。沿用agent-facing-systems的discovery/contracts/maintenance方法，原生合同与HTTP绑定仍拥有运行语义；本轮交付仓库文档及可重复生成/检查，不发布HTTP入口、不改活动实例。

设计：docs/llms.txt作为短索引；docs/guides拥有两篇完整配方，原package文档路径保留跳转；docs/api解释Portable Feedback并承接原生生成的机器合同和操作表；docs/maintaining-agent-docs.md记录项目映射、维护与验收。OpenAPI从feedback-service/schema.ts经既有生成器生成，HTTP headers/errors/security投影根据binding.ts明确说明。根generate收敛生成更新与漂移检查。

调查：当前Portable OpenAPI为3.1、feedback-service/v3、20个POST，已有payload schema但缺操作描述、HTTP身份/错误等投影；hosted OpenAPI是另一合同，不能混用。CBM daemon无法在30s内接入，已按skill使用当前schema/binding/provider/generate及实际测试源码补证，没有依赖图的完整性主张。

验收：从docs/llms.txt选择并完成两种任务的文档链；核对OpenAPI与原生操作覆盖、说明/HTTP错误/字段和JSON引用；定向实际HTTP调用检查成功、无效输入、认证/身份错误、写后原请求核对；根生成--check与文档链接检查。复用前轮全局指南5段JS的Chrome证据，不因搬迁重跑全套浏览器/Runtime。

## 交付与维护

根 `docs/llms.txt` 按任务引导全局对象探索和Feedback处理；两篇完整正文迁移到docs/guides并重写相对链接，旧package路径仅跳转。docs/api提供HTTP说明、自动操作表和OpenAPI副本。docs/maintaining-agent-docs.md映射既有方法、原生权威与检查/发布边界。README、.xmeta及维护地图已登记新入口。未增加HTTP文档路由、MCP/Skill或全量bundle。

Feedback生成器从同一原生合同派生20个POST及4个实际GET便利形式；补说明、效果/权限提示、身份头、HTTP错误/条件认证语义，保持原生operationId和payload语义。调查发现旧OpenAPI及JSON Schema合集的局部#/$defs引用在嵌入后未重定位；现改为OpenAPI组件引用和按目标根重定位的合集引用，payload无运行改动。API协议和docs的OpenAPI逐字节一致，不手工维护第二份spec。

## 验证与范围

- 新增真实HTTP回归 `packages/api/test/feedback-openapi.test.mjs`，命令见docs维护方法。临时files owner和带/dancingai/挂载的实际binding通过：原生操作覆盖、GET/POST、附件字节、400/401/403/409/503、原请求查询和变更intent拒绝。AJV按完整OpenAPI组件根验证实际响应，避免把单独schema可编译误当完整spec可解析。全部局部引用可解析：OpenAPI241处、JSON Schema合集190处；OpenAPI共40个组件schema、24个HTTP形式。
- `pnpm check:agent-docs`通过：9篇文档、68条本地引用和Feedback生成漂移检查。迁移保留全局指南5段JS和Feedback16段Bash，Bash语法通过；前期真实Chrome与完整curl配方证据沿用原验收记录，不宣称新独立Agent已执行。
- 原生source-loader的Feedback生成--source --check通过，与已构建合同一致。根`pnpm generate --check`首次通过；后续共享构建一度缺少inspection-contracts/context产物，恢复后最新全量检查在Page生成投影过期处失败（源/构建正在其他并行工作中变化）。没有重写其schema、原生代码或共享dist；本轮Feedback和docs专属检查全部通过。该全仓Page漂移不属于本轮可接受为成功的检查结果。
- 自有临时HTTP服务、存储和浏览器验证资源均已关闭/清理，没有重启用户实例、改用户数据或部署文档站。文档当前按仓库链接读取，线上发布/扩展资料链接转换仍需实际发布任务验收。
