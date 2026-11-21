> Current maintenance: [root workspace](../../README.md). Install/build/dev/check from the root; older independent setup instructions below are historical context.

# 页面反馈与真实管理后台：完整可复制示例

**已完成本例的隔离安装、两模式界面及同记录服务闭环接受。** 可复制本目录独立运行。Node24公共产物已随项目提供；不需要5312宿主、开发源码或另一个API进程。详见[接受证据](../../products/.controller/inspection-integration/evidence/integration/demo/copyable-example.md)。

复用 5312 的真实 React“构想”项目工作区、页内 Inspection、embedded Feedback/Context 服务与 bundled Workbench 共用一个 listener 和专用 files owner。保存、回复和材料均走公共 API；没有第二套领域服务。此示例使用显式公开的本机专用数据，业务按钮只改变 React 页面状态。

## 运行

将本目录整体复制到新目录，保留 `distribution/` 和 `package-lock.json`。使用 Node `>=24.21.0 <25`、npm11；本轮实际工具为Node24.22.2。

```sh
npm ci --offline --ignore-scripts
npm run build
npm start
```

打开 http://127.0.0.1:8830/lab.html?tool=inspection&scenario=default&dancingai=true 。管理页为 http://127.0.0.1:8830/team/tools/inspect/ui/ 。默认数据写在当前目录 `.local/data`；可用 `INSPECTION_EXAMPLE_DATA` 指定新专用目录，`INSPECTION_EXAMPLE_ID` 固定其服务身份，`PORT` 改 loopback 端口。Ctrl+C 等待 owner/listener 关闭；重启保留同目录数据。不要把这个显式 public 示例指向已有用户数据；接产品时在 `server.mjs` 的公共 access 接点换成宿主原有认证/授权。

局域网访问时，通过已有 HTTPS 反向代理访问，并用 `INSPECTION_EXAMPLE_ORIGIN` 指定浏览器实际访问的 origin；代理保留请求路径与原 Host。例如，`works.longalong.cn` 在本局域网解析为 `192.168.2.178`，HTTPS 8830 代理到本机 HTTP 8831：

```sh
INSPECTION_EXAMPLE_ORIGIN=https://works.longalong.cn:8830 PORT=8831 npm start
```

此时打开 https://works.longalong.cn:8830/lab.html?tool=inspection&scenario=default&dancingai=true ，管理页为 https://works.longalong.cn:8830/team/tools/inspect/ui/ 。默认仍只监听 loopback。服务公共地址支持 HTTPS 或 loopback HTTP，不支持直接发布局域网 HTTP origin。

## 完成一条闭环

1. 在“构想”页填写项目名称；在页内工具选择 HTML 元素，真实点选创建项目表单或团队项目列表，填写想法。用原“上传文件”动作添加自己准备的文本或图片，作为本条意见的原字节材料。
2. 工具内连接反馈服务，选择“示例反馈”，点“保存到反馈服务”。连接/导出本地 JSON 不等于服务保存。
3. 用结果中的管理链接打开同一条反馈；或用业务页明确的“打开反馈管理页”链接浏览。
4. 在管理页读取原正文和对象引用，回复并刷新。宽屏右栏“附件”可读取并“下载原材料”；窄屏先打开“证据与材料”。材料读取的是保存时的内容，不重新采集现场。
5. 用下述 SDK/CLI 对同一 `feedbackId` 独立读取。`scripts/add-material.mjs`可显式向原记录回复并附加自建文本材料；这不等于原反馈已有附件，回复资源应按原回复地址读取，不把它冒充原反馈附件。服务启动不会seed数据。本轮已通过Page上传文本、后台原反馈附件下载以及SDK逐字节读回。

```sh
npm run read -- http://127.0.0.1:8830/team/tools/inspect/ FEEDBACK_ID
npm run cli -- --endpoint http://127.0.0.1:8830/team/tools/inspect/ feedback read --space-id review FEEDBACK_ID
node scripts/add-material.mjs http://127.0.0.1:8830/team/tools/inspect/ FEEDBACK_ID UNIQUE_REQUEST_ID
```

`feedback-watch-bot/`保留已有 SDK/CLI bot 的原公开输入/派发 adapter 合同；不启动内部 Agent，不默认回写或重派 unknown。常规读取不需要 Agent 配置。

## 采用到已有项目

`client/main.tsx`只装配 5312 原有业务场景；`client/inspection.ts`通过公共`mountLocalInspectionPage({initiallyOpen: true})`独立注入 SDK，与业务 React 树解耦。已有 React 应用也可直接渲染`@dancingai/inspection-page/react`的`<Inspection initiallyOpen />`，两者共用同一 SDK 界面与 owner。`server.mjs`展示公共`@dancingai/hosted-api/binding`接现有 Node listener，`@dancingai/workbench/assets`提供同服务管理资产；`scripts/read-feedback.mjs`只用公共 SDK。Page local 首用不要求原生 Runtime；要观察组件内部状态/标准 Runtime 需另按 Page 的公开 host/插件合同配置，不把此 HTML 保存示例当成全框架支持证明。

`distribution/selection.json`记录这份功能冻结组合、原产物出处和发布转换；`distribution/packages/`由准备脚本自动生成，读者不需手拼包图。不发布 npm，不覆盖固定发行，不夹带未接受的性能候选。安装命令不执行依赖生命周期脚本；本例采用 files，未承诺内含可运行的 SQLite 原生 addon。

维护者从明确选定的已构建公共包生成发行输入，见`scripts/prepare-distribution.mjs`的帮助与 integration evidence；此准备不在日常启动时访问开发者 cache。完整接受结果见同目录交付记录，源码 ready、安装 ready 与实际闭环接受分别记录。

## 5312 场景复用范围

`client/scene/projects/` 与 `client/scene/ui/` 的10份业务源来自 `design-workbench/src/product`，逐字节保留原 ProjectWorkspace、CreateProjectForm、列表、五个命名场景、字段模型、布局与 tokens。出处为 `design-workbench/examples/inspection/README.md` 所列同一产品场景。这些文件构成本示例自有、可复制的业务素材；运行不依赖外部路径。

保留 `lab.html?tool=inspection&scenario=default&dancingai=true` 的进入形式，`scenario` 可选五个原 fixture，`dancingai=false` 可关页内注入。未搬入 Storybook、Agentation、设计资源后端、宿主 Vite 工具链或私有 Runtime。基础 HTML 反馈无需 Runtime；真正的 Runtime 增强仍需原公开 plugin/host 端口，不以假 producer 演示。页面导航直接链接同服务 Workbench，服务端 routes 只组合公共 binding 与 bundled 资产。

## 已验与边界

共享DancingAI精简/标准呈现、同一原编辑器、正文/标题/材料/对象、移动/关闭重开/390 Chrome触摸模拟共七项UI旅程已通过；首次pageshow保持服务定位，显式断开→重新定位→连接→选空间后原草稿仍在。一次Page保存与一次后台回复均已明确saved；后续只沿原request/record读取，原文本材料下载与SDK读取逐字节一致，CLI实际输出同条记录。

这不是Runtime组件内部状态或真机软键盘验收；不依赖可选模型，不声称性能预算或完整S6通过。`feedback-watch-bot/`为可用的公开接入recipe，本例未启动第三方dispatcher或Agent。旧CLI版本的符号链接入口有静默退出限制，本例`npm run cli`已通过规范路径适配；未宣称直接二进制入口已修。

## 操作场景和测试报告

运行后打开 [/scenarios/](https://works.longalong.cn:8830/scenarios/) 查看真实用户流程、逐步截图、历史结果及同一反馈的后台链接。可复制运行方式和测试边界见 [E2E 说明](test/e2e/README.md)。测试工具独立安装，普通启动不需要 Playwright。

本例显式启用发现后的自动连接。精简和标准面板使用同一主动作：有连接时“发送反馈”，断开时“保存到本地”。后台入口位于反馈小面板，发送后可直接打开原反馈。失败与未知结果保留原文并显式核对，不静默转成本地成功。
