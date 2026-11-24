# 工作台

正式服务入口 `/dancingai/ui/` 默认打开反馈。菜单和快捷导航使用同一套可用入口；「项目源码」按同源 Source 发现结果开放。服务版 Workbench 默认挂载 DancingAI 检查工具，检查当前 Workbench 页面；顶部「连接设置」显示实际身份与权限，也可关闭或重开自检查。旧链接继续解析。维护时从[业务 Block、调用与状态](.docs/workspace-blocks.design.md)和[交付验证](../.controller/workbench-redesign/workspace-evolution.delivery.md)定位责任。

`workbench/` 是唯一工作台应用源码，根 workspace 管理依赖与构建。默认 service 和 local profile 都使用 `src/product/` 的九入口新工作台及同一 v2 Inspection Studio：

- `pnpm dev`：默认启动 Runtime playground；同一 listener 的 `/dancingai/ui/` 提供新产品工作台，并使用当前 Inspection Studio。
- `pnpm workbench --config /absolute/config.json`：明确配置的本地文件模式，使用新产品工作台处理文件来源、评审与固定交接、历史阅读、原操作核对。首次运行先执行 `pnpm build:workbench`；完整 `pnpm build` 也构建此模式。

显式 Source 内的源文本使用 `@dancingai/api/local-source` 的 `sourceFilesContract` / `createSourceFilesClient`，与 Feedback 文件载体读写分开。列表、严格 UTF-8 文本读取、原版本条件保存和同实例原回执查询均挂在原 focused listener；只读、冲突与未知结果保留原草稿，不自动重发。供给、大小/路径限制与外部编辑器并发边界见[领域模型](.docs/domain-model.md#source-文本的完整调用供给)。

使用 `dancingAI({service:true})` 的开发项目自动提供只读 `project` Source，根目录默认采用 Vite root；配置过 `sourceRoot` 时与插桩使用同一目录。正式 `/files` 页发现当前服务实例后提供目录浏览、文本阅读及“反馈此文件”，复用现有文件评审 Layout 和控件。服务重启后旧实例不能继续读取，使用“重新发现”连接新实例。没有 provider 时显示不可用状态；不会用占位内容代替文件。

插件默认生成标准 linked Source Map；生产 map 清除 `sourcesContent`。位置映射与源码正文分别提供：开发时使用当前磁盘文件，组件反馈提交前自动采集明确引用的路径，作为同一提交中的 `source-snapshot.json` 附件保存。每批提交最多采集 4 次文件，每条评论合计最多 256 KiB，缺失、非法路径和超限保留 gaps；已有 16 个附件时保留原附件。快照记录 `basis: current-filesystem`、`buildMatch: unverified`，以及来源实例、路径、内容、SHA-256 内容摘要、版本令牌与采集时间。读取时的版本令牌包含文件状态，不等同于内容摘要。文件页反馈固定当前已读内容，后续编辑文件不会改变已保存附件。

自动采集只连接反馈页面同源的开发 provider，不转发反馈访问凭据。`vite preview` 不开放磁盘来源。独立 Node 开发宿主可在 `createDancingAI({publicOrigin, sourceDirectory})` 中提供明确根目录；远程和生产环境需要宿主另行提供与构建版本匹配的受控源码存档，当前实现不会自动从 Source Map 拉取历史源码。

本地配置示例：

```json
{
  "version": 1,
  "port": 0,
  "sources": [
    {"id": "review", "label": "评审文件", "directory": "/absolute/workspace", "writable": true},
    {"id": "reference", "label": "只读参考", "directory": "/absolute/reference", "writable": false}
  ],
  "history": [],
  "recovery": []
}
```

只选择已存在的目录；`sources` 默认只读，旧 `roots` 保持原写权限默认值，`port:0` 分配 loopback 端口。`sources[].id` 保持原治理工作台来源身份，其 `#workbench/v1/...` 深链不变；不同目录使用不同 id。原 Feedback `roots` 数组配置继续可用，不与 `sources` 混用。UI 默认选择根构建的 `local/ui/dist`，需要时可显式覆盖绝对 `ui`。

正式 service/local 共用新产品的九入口导航、紧凑队列、同主体阅读/回复与局部证据披露；每个 profile 仅提供实际已配置和准入的能力。local `/files` 提供原生 Source 文本与条件保存，`/feedback` 提供当前反馈处理；历史、恢复仍保留明确来源和原身份，不重发原操作。完整副本配置见[历史与恢复](local/docs/focused-history.md)。

内部职责：`src/product/model` 拥有产品视图映射，`src/product/application` 组合应用与本机/服务操作，`src/product/presentation` 拥有新产品 Frame 和业务呈现；`local/src` 管理本机准入与 Node 生命周期，`local/ui/src/files` 和 `local/ui/src/app/focused` 保留本地数据/provider 能力。公共领域规则仍在 `packages`。

`pnpm check:workbench` 检查本地进程、真实 provider、历史与恢复、来源模型、浏览器依赖边界；`pnpm storybook` 使用同一应用的开发预览。`pnpm dev:workbench` 的 `?preview=controlled` 提供受控 UI 演示，不连接用户目录；真实目录验收使用 `pnpm workbench` 的同源地址。

[反馈受控场景](feedback-preview/README.md)直接使用当前产品组件和类型化夹具；[files 读取测量](test/service-feedback/read-profile.md)记录相同样本下实际请求和页面可见时间。旧壳及其历史验收脚本已[归档](../.archived/workbench/README.md)。退役的 `#/service-inspection` 不再跳转；反馈使用 `#/feedback`，认证历史使用 `#/history`，检查使用目标页面内的工具。

正式服务与local应用默认使用同一产品 Frame；Inspection Studio 是 Page React 接入的唯一实现。服务 bundle 由根 `pnpm build` / `pnpm dev` 的准备阶段构建，本机 profile 由 `pnpm build:workbench` 构建。独立候选/历史验收地址只作为交付证据，不是当前入口。Source、History 与 Native 仍按各自 profile/provider 能力显示。
