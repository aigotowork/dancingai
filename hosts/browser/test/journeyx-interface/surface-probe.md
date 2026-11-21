# 首次390截图的右缘重复

neve #195339要求有限复核最终候选的[失败图](../../../../tools/journeyx/.evidence/ui-refinement-20261007/candidate-stable/recording-ready-390.png)。本次没有修改产品代码或重跑业务；[driver](surface-probe.mjs)只复制`apps/browser/.local/journeyx-b2`到临时目录，使用全新Chrome/profile、动态端口静态页和原扩展action打开sidepanel，没有Feedback连接、录制或Story调用。

原生sidepanel为360×1231。首次直接Emulation390×844后，DOM、visualViewport、根节点和内容宽均为390，`.v2`一个、任务tab三个；默认surface截图的右侧30列却与左侧30列逐像素完全相同（25,320/25,320）。[首次复现](surface-20261007-a/02-direct-390.png)、[原布局状态](surface-20261007-a/result.json)与[各图像素分析](surface-20261007-a/pixel-analysis.json)均保留。

| 有界试验 | 实际结果 |
| --- | --- |
| fonts.ready、2RAF、animations完成 | 首次仍重复 |
| captureBeyondViewport或显式全视口clip | 独立[clip-first](surface-20261007-clip-first/result.json)仍重复；混合序列稍后正常不能归因于clip |
| 先320再390，仅帧等待 | [resize-first](surface-20261007-resize-first/result.json)仍重复 |
| 先截图320，再390；setVisibleSize390 | [capture320-first](surface-20261007-capture320-first/result.json)首次仍重复，后一次才正常 |
| fromSurface:false | 返回原生360×1231，裁掉390布局右侧，不能作为390通过证据 |
| 首次截图后等待32个RAF，再连续截图两次 | 两个独立新profile均恢复完整390×844；每组后两张PNG的SHA256相同 |

可复用的最小采集步骤是：保留首次图，等待有界32帧，再取两张默认surface截图；仍核对图像/DOM，并目视右缘，不把“等待结束”自动当成通过。两次独立复测的[第一组正常图](surface-20261007-warmup-a/03-after-32-frames-390.png)、[第二组正常图](surface-20261007-warmup-b/03-after-32-frames-390.png)及各目录`result.json`保留；首图均仍复现失败。实际代码：

```js
await panel.screenshot(firstPath); // 留下首次输出，不覆盖失败证据
await panel.evaluate(`(async () => {
  for (let i = 0; i < 32; i++) await new Promise(requestAnimationFrame);
})()`);
await panel.screenshot(settledPath);
await panel.screenshot(repeatPath);
```

从仓库根复用（新证据目录必须不存在）：

```sh
JOURNEYX_SURFACE_EVIDENCE=新证据目录 JOURNEYX_SURFACE_MODE=warmup node apps/browser/test/journeyx-interface/surface-probe.mjs
```

证据支持CDP/native sidepanel截图表面更新滞后的解释，未定位Chromium内部根因，也不证明所有机器/版本32帧都足够。不能据此宣称原失败图视觉通过或产品CSS已修复。该页真实DOM无重复，失败条带恰好从原生360边界开始；现有产品无需为此改宽度或裁剪内容。

全部七轮独立Chrome、HTTP server、临时扩展副本/profile已关闭删除；每组`result.json.cleaned=true`。失败与正常PNG作为普通文件保留。用户Chrome、4496等现有宿主、历史run、其他Agent证据未操作。
