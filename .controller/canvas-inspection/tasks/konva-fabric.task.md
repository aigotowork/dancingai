---
schema: task
status: completed
agent: lazu
description: 实现并验证 Konva/Fabric 会话内对象检查及反馈材料。
---

采用[模型](../../../.docs/designs/canvas-inspection.md)的借用实例、Document 注册和撤销规则。实现归属 inspection/runtime/canvas、Page canvas 面板与 Workspace 消费，examples 提供真实库页面。保留现有 React/HTML 交互、反馈与运行实例。检查以真实库版本 API、源码类型、浏览器场景为依据；仅暂存编译，不清活动 dist。

完成：inspection/runtime/canvas 原生只读适配器和 Document 注册表，Page/canvas 复用原 explorer/详情与 Notes.addResource，Workspace 支持来源切换。`examples/canvas` 是两库真实开发调试项目，使用公共 React 入口，无服务、无 DancingAI 插桩插件；Vite 原源码消费方便热更新。根开发依赖固定 Konva 10.9.1、Fabric 7.4.0，未加入公共包运行依赖。

证据：

- `pnpm exec tsc -p packages/inspection/tsconfig.json --outDir /tmp/lazu-canvas-inspection`、Page 对应 `/tmp/lazu-canvas-page` 均通过；真实示例独立 `tsc --noEmit --skipLibCheck --target es2022 --module esnext --moduleResolution bundler --jsx react-jsx --allowSyntheticDefaultImports examples/canvas/src/main.tsx` 通过。
- `pnpm exec vitest run packages/page/test/canvas.test.ts --environment jsdom`：5项通过，已纳入根 check:page。
- `node examples/test/verify-canvas.mjs` 和 `CANVAS_ORIGIN=http://192.168.2.178:5460 node examples/test/verify-canvas.mjs`：两库全部通过。含真实分组内重叠对象命中、变换身份保持、选取隔离且退出恢复业务点击、属性、PNG资源导出、本地保存和刷新恢复、删除、注销，无服务请求和页面异常。
- Browser bundle 从当前源构建至 `/tmp/lazu-canvas-browser` 成功；仅原子发布自有 inspection canvas/overlay、Page canvas/Workspace 与当前 browser/API hosted browser 资产，不删除 dist、不重启5432。
- `REACT_BROWSER_ORIGIN=http://192.168.2.178:5439 node examples/test/verify-react-browser.mjs`：原 React 组件接入与脚本注入两模式回归通过，保留组件树、Props/状态、反馈导出和卸载撤销。

保留自有 Vite 实例 `0.0.0.0:5460`（exec session 52239）供用户调试。远端服务提交、React renderer关联、CSS旋转/倾斜、静态Fabric画布及跨刷新定位未验证/未实现，见当前模型。截图无法读取时原 JSON 仍保留对象属性及缺口；目前 PNG 内嵌在 JSON，不提供独立图片预览。

交付后兼容修正：活动5432的Vite缓存旧package exports，Page新引用`./canvas`导致workspace模块500和白屏。内部消费改为既有`@dancingai/inspection/browser`，该入口补导出场景注册表及类型；应用新接入仍可用`./canvas`。原子更新最小workspace/browser index产物，无重启恢复5432模块200，Chrome真实Reading Room正文正常、pageerror=[]。Inspection隔离全源tsc通过；该缓存问题须在后续新增公共入口时保留活动实例消费检查。
