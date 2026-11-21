---
schema: task
status: complete
agent: lazu
description: 仅显示实际检查来源，并让Canvas及React截图进入当前DancingAI反馈会话。
---

用户确认目标是DancingAI内部想法/反馈对话，不是Codex聊天。范围：发现有真实对象的React/当前Canvas来源，撤销时及时隐藏；四种画布与本地React的读取截图、原图预览、截图到反馈，经原Notes原生图片资源存储和恢复；完整Runtime复验原ProviderCopyActions路径。无对象范围/失败时明确报错，不用JSON里内嵌PNG冒充已发送图片。

复用[Canvas模型](../../../.docs/designs/canvas-inspection.md)、原Notes.addResource raster材料和完整Runtime截图服务。lili拥有统一objects合同/客户端/生成入口，本Task提供只读captureCanvasImage和captureLocalReactImage共用采集；rune拥有visual freshness的工具排除修正，本Task不改其规则。

已交付共用截图预览/下载/发送操作、Canvas原图与local React采集helper、原Notes.addResource接线与raster默认预览；实际来源发现用于入口与切换。源码和对应dist已同步，browser ESM/global与API托管产物已由lili从最新源码统一原子发布。

验证：Page staged tsc通过；Canvas9项通过。真实Chrome四库读取/预览/发送、PNG原字节导出、刷新恢复与注销；无插件React component模式读取/预览/发送及原图字节；纯HTML无React、空Canvas隐藏、动态填入、单来源省切换及撤销通过。增强Runtime原截图入Notes由rune完成真实临时服务原字节GET核对（.local/playground-feedback/1794774697886/report.json），本任务保留该路径。

边界：Canvas为整画布，不是单对象裁剪；local React为当前视口可见后代DOM范围；跨域/超限/失效明确拒绝。5432 Reading Room已只读复验页面200、React入口与组件树正常，无页面错误，未重启或写入反馈。共享browser bundle由lili负责，跨iframe外层面板由hero后续维护，均不属于本Task另行重构。

后续运行修复：iframe统一外层面板并行重构期间 `frames/workspace.ts` 漏掉原 `allowFrameOrigins` 导出，`browser/index.ts` 静态导入导致入口整体 SyntaxError。已补回同语义导出（先校验exact origins，再委托当前Peer.allowOrigins），通知hero保留。真实Chrome复验LAN5460/5432均200、业务正常且无pageerror，未重启实例；dist原接口已存在，无须发布重构中的frames产物。
