# Context 同源组件预览

独立参考与实际组件只运行合同owner的确定性 Mock；没有服务准入、HTTP API代理、生产写入或持久资料。实际页导入正式 `ContextBrowser`，后者通过同一个native派生 `ContextClientPort`读取目录与六侧面；参考页复用原型构图与CSS，读取同一供给。两侧每个浏览器文档独立构造Mock，原始输入为既有原型 `feedbackFixtures`，基线和native语义修正由 `contexts/context-fixture.ts`拥有。

在仓库根目录启动：

```sh
CHOKIDAR_USEPOLLING=1 CHOKIDAR_INTERVAL=1000 pnpm exec vite workbench/context-preview --config workbench/context-preview/vite.config.ts --host 0.0.0.0 --port 6210 --strictPort
```

访问 `/reference` 与 `/candidate`。两者接受相同query：`context=CTX-0086`（也接受完整resource address）、`lane=visual|structure|state|source|snapshot|summary`、`pane=list|detail`、`q=搜索词`、`image=open`。默认八条目录、第一条图像；390宽使用持久的目录/reader局部切换。原生hash继续表示已选Context及显式返回反馈关系，不被设计路由替代。

点击“重置同源样本”恢复当前URL声明的初始展示状态，Mock generation递增，目录/reader观察重新挂载，旧结果不能覆盖新观察。普通刷新创建全新内存Mock。`window.__contextPreview.snapshot()`只读提供baseline、实际fixture快照和native调用记录；`reset()`等价于开发控制。它不暴露业务写操作。默认关系仅来源于fixture显式annotation，不从资源标题推断。

集中验证：

```sh
pnpm exec tsc -p packages/ui/tsconfig.json
pnpm exec tsc -p workbench/tsconfig.product.json
pnpm exec tsc -p workbench/context-preview/tsconfig.json
pnpm exec vite build workbench/context-preview --config workbench/context-preview/vite.config.ts
node workbench/context-preview/self-check.mjs
```

预览构建只拥有本目录 `build/`，不清理共享dist。正式Workbench入口类型检查用 `pnpm exec tsc -p workbench/tsconfig.product.json --noEmit`；独立产品包构建使用`workbench/vite.product.config.ts`，不替换已有实例资产。自检默认证据目录 `evidence/`，可通过`CONTEXT_PREVIEW_EVIDENCE`指定新目录；`CONTEXT_PREVIEW_URL`可指定另一个独立端口。

同源供给证明见实际调用记录，不以compare的baseline声明冒充已验证。PNG为原型重建示意，native source只展示位置，DOM采集缺source/state保留unavailable。预览不证明生产存储、HTTP/鉴权或九入口都已视觉重建；专业比较的配置/证据由设计owner维护。

本轮运行证据：最终路径与供给记录为 [`evidence/final/runtime.json`](evidence/final/runtime.json)（22项），截图同目录。首次实现的原件在`evidence/`，三项密度修正后曾中断的运行在`evidence/refined/`，保留失败事实。配对从 [`workbench-contexts-native-v2.json`](../../uiux/comparisons/workbench-contexts-native-v2.json)执行；先完成六个宽屏状态，浏览器进程关闭后的八个状态单独续采，报告分别位于`uiux/evidence/contexts-native-v2-refined-20261116/`与`uiux/evidence/contexts-native-v2-remaining-20261116/`。几何和技术原值表示差异须结合设计owner的专业判断，不能把CLI review视为像素等同。

`Panel showHeading={false}`用于已有ObjectHeader拥有唯一对象标题的reader；同时提供明确`aria-label`。该可选呈现能力保留其他Panel默认header；工作台Shell、ObjectHeader与Dialog的新增属性只透传观察marker，不改变事件或权限。

交付时最终正式bundle位于`/tmp/zelamo-context-current-final-20261116`（不替换现有应用）。最终运行PID与保留实例记录在[集成Task](../../.controller/workbench-redesign/tasks/uiux-integration.task.md)，共享Sitemap/其他入口实现状态沿原Delivery维护。

专业判断与保留限度见[Context同fixture专业报告](../../uiux/evidence/contexts-native-v2-review-20261116.md)。
