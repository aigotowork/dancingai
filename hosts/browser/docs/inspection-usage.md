---
scope: package-user-guide
module: extension
status: current
owner: DancingAI maintainers
related: [../README.md, ../AGENTS.md, feedback-service.md]
last_updated: 2026-11-04
---

# Chrome 浏览器入口

当前 Chrome MV3 扩展连接明确选择的统一 Feedback/Context 服务。首次填写服务地址并确认空间；普通网页可保留文字、截图和位置引用，原生 Inspection 另外要求项目准入与精确 Chrome Document 证明。操作和恢复规则见[统一服务合同](feedback-service.md)。

## 准备与连接

依赖、共同构建顺序和 fresh Workbench 输出要求见[共同开发入口](../../../.tools/common-development/README.md)。服务使用[统一产品](../../../products/inspection-central/README.md)的[本地配方](../../../products/inspection-central/docs/local.md)，准备不启动服务或安装扩展。

```sh
corepack pnpm --dir .tools/inspection-development --filter @dancingai/extension build
```

在 `chrome://extensions` 开启开发者模式，加载 `apps/browser/dist`；独立产物使用[Browser 产品](../../../products/browser-feedback/README.md)的 extension 准备入口。源码更新后显式重新加载本次开发扩展。服务操作者按真实扩展身份和相应 API 合同授予访问。

1. 打开需要评论的页面，点击原生扩展按钮表达本次标签页意图。页内草稿和复制说明见[页面上下文](page-context.md)。
2. 在侧栏明确连接服务，确认服务、空间和当前对象后读取或保存。令牌不授予原生项目或文件根权限，宿主不会猜测另一个 localhost 服务。
3. Inspection 需要接入 Runtime、明确项目准入以及同一事务的 Document 证明；相同 URL、页面标记或前台标签页不能代替证明。原生截图还受可见性、Chrome 权限和有限配额约束。
4. 保存后使用同一记录地址继续讨论或打开同一 Workbench。未知提交保留原请求和输入，仅查询原结果，不自动重发或重新采集。

导航、文档替换和 Worker 重启撤销原现场权限。原图片缺失保持缺失；临时预览、已保存材料和当前页面是不同观察。独立文件创作见[文件反馈](file-feedback.md)，原资料读取见[历史恢复边界](legacy-recovery.md)；当前构建选择以本包 manifest/Vite 入口为准。

## 验证边界

当前有限 MV3/setup 场景和实际证据由[服务合同](feedback-service.md)及[组合验证](../../../products/.controller/inspection-contract-upgrade/tasks/validation.md)记录。包构建不能单独证明已安装浏览器、远端部署或用户原有 profile 的行为。固定旧发行的 Server/Console/Project 使用方式仍属于其原证据范围。
