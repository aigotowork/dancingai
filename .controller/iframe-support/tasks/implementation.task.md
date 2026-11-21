---
schema: task
status: completed
agent: hero
description: 实现组件/script/扩展在可访问 iframe 的完整检查反馈流程并验证技术边界。
---

设计与当前规则：[iframe 模型](../../../.docs/designs/iframe-inspection.md)。用户直接授权设计及实施；保留5432运行实例、原Runtime UI、原反馈提交所有权及本地数据。

已完成：

- Document级共享browser mount/React组件；同源自动安装、主动实例复用和租约回收；跨域精确origin的呈现通道；晚接入重新握手、同文档owner更换、跨域导航旧Window清理和迟到呈现撤销。
- 原完整DOM/React/CSS/Notes工作区在目标frame中运行；外层选取自动交接同源子页；进入内部后隐藏外层导航，选取时隐藏目标导航，避免遮挡。390px/1440px实际截图检查。
- 目标Document截图、URL与frame祖先归属；srcdoc/blank/blob的实际身份；IndexedDB跨realm读取恢复；无存储时显式内存模式；原复制及含图像字节的JSON导出。
- open Shadow DOM内iframe发现和动态子节点观察；工具Shadow DOM不进入目标；闭合根不可访问。
- 扩展可选网站授权、allFrames受权发现与精确documentId注入；无服务/已有增强Runtime/原服务连接沿用。
- README、Page公共文档、iframe设计模型和examples已同步。样例5446/5447同一服务器模拟跨域，已监听0.0.0.0供用户检查；不承担反馈后端。

验证证据：

- `node examples/test/verify-iframes.mjs`：17项真实Chrome场景全部通过（same/both/cross/nested/shadow/srcdoc/blank/blob/child-only/denied/cross-empty/sandbox/sandbox-denied/opaque/disabled/dynamic/auto-pick）。覆盖原选取器抑制业务点击、实际React Fiber属性/状态、本地草稿、截图字节、复制、导出、刷新恢复、祖先链及无服务流量。
- LAN同源/跨域/自动交接三项通过；HTTP无Clipboard API时验证原复制及原生粘贴。
- `node examples/test/verify-frame-service.mjs`：临时服务同源/跨域实际反馈提交、SDK回读子页地址、frame归属及图像附件字节均通过，结束清理测试自有数据。
- `node examples/test/verify-enhanced-frame.mjs`：运行5432嵌入跨域外壳、晚注入后原ReadingRoom/ArticleReader Runtime、单一工作区、返回，纯读取通过。
- 原Chrome扩展launcher浏览器四个流程、跨域受权实际注入/原选取/重复action复用、未授权子页不注入均通过；扩展8个单元场景通过。
- Page公开client及类型8项通过；Page全源/Browser扩展类型检查通过。Frame 15项通过；local/locator/service/截图相关37项通过（合计52项）。JSDOM不创建Shadow内iframe上下文，单元用例检查目标菜单动态发现，实际安装与完整反馈由Chrome验证。最终17场景以及服务端同源/跨域回读、5432增强Runtime、扩展授权/拒绝再次核对通过。

发布：所有构建在/tmp隔离输出，精确JS/d.ts和browser/API/extension资产逐文件原子替换；未清dist，未触碰.local原有数据，未重启5432。最终检查发现并行Canvas新增导出导致活Vite缓存旧manifest；由其owner改走既有browser导出热修，5432恢复实际页面和Runtime，模块HTTP200。

明确边界：跨域不做代理读取/上传/凭证转移；双方安装与精确origin或扩展网站授权必需。脚本和父级访问都禁用、浏览器限制页、closed Shadow DOM不可绕过。opaque子页只可独立运行。工具位于目标iframe内并受其viewport裁剪。截图仍受跨域图像/字体/受保护内容策略；浏览器禁止持久存储/剪贴板/下载时使用现有提示/手动复制/内存保存，不伪装成功。
