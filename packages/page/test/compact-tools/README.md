# 页内高度与保存位置回归

实际执行：jx-runtime-compact-fane（2026-10-08，Asia/Singapore）。本目录属于 [compact-runtime Task](../../../../tools/journeyx/.controller/browser-delivery/compact-runtime.md)，只记录本次宿主 UI 修正。

使用原公开 Vite/Runtime、Inspection binding、local Feedback API 与既有 closed-shadow probe，真实 Google Chrome 154.0.8037.98（headless）、Node v24.21.0。测试生成自己拥有的目录、Document、文件根、动态端口及临时浏览器 profile。没有提交 Feedback，没有创建 Issue，也没有选录制能力；不证明真实保存或 examples 已采用。

```sh
# apps/inspection-page 内；公共依赖已准备
node_modules/.bin/tsc --noEmit
npm run build -- --out-dir .artifacts/runs/compact
# 仓库根
COMPACT_PAGE_BUILD="$PWD/apps/inspection-page/.artifacts/runs/compact" node apps/inspection-page/test/compact-tools/browser.mjs
```

`COMPACT_PAGE_BUILD` 必须显式指定本轮构建的绝对目录，例如 `$PWD/apps/inspection-page/.artifacts/runs/compact`（仓库根执行）。没有默认旧任务目录。公共 `dist` 及 examples 的最终打包归主控。

## 当前结果

[最终执行](evidence/2026-10-07T16-11-38.125Z-dist-compact/result.json) 通过，15 个 PNG / geometry+状态 JSON / ARIA checkpoint。每个截图前等待两帧且确认仅一个当前挂载 shell。已直接复审实际截图。

| 场景 | 实际结果 / 证据 |
| --- | --- |
| 桌面起手与上下拖动 | 总高 780→781（首像素）；随后向下 65px：781→846，向上 90px：846→756，上边一直为 24px；[截图](evidence/2026-10-07T16-11-38.125Z-dist-compact/03-resized.png) |
| 最小值 | 480px；正文有至少 140px 滚动区，实际滚动后点击继续编辑；[正文](evidence/2026-10-07T16-11-38.125Z-dist-compact/04b-minimum-draft.png) |
| 移动后 resize / 最大值 | shell 移到 x676/y184，下拖 75px：480→555，y184 不变；最大 height904，底边1088，1100px 视口留12px；[几何](evidence/2026-10-07T16-11-38.125Z-dist-compact/05-moved-maximum.json) |
| 手势生命周期 | 真实 mouse up 后继续移动不改高度；触发 pointercancel / releasePointerCapture 后继续真实移动不改高度；上下键与手柄所在边方向一致 |
| 390 / 320 宽底部停靠 | 顶部手柄下拖缩小、上拖增高，底边保持844；上下键同方向，最大顶部12，最小高480；[390](evidence/2026-10-07T16-11-38.125Z-dist-compact/390-resized.png)、[320](evidence/2026-10-07T16-11-38.125Z-dist-compact/320-resized.png) |
| 目录默认 / 展开 / 关闭 | 单行37px（含分隔线），Enter/Space 切换；Esc 只关目录且保留面板。长原根路径及子目录换行，无水平溢出；[320 展开](evidence/2026-10-07T16-11-38.125Z-dist-compact/320-directory-expanded.png) |
| 只读 | 实际 writable=false API binding；收纳时仍显只读，展开给原根和 `.`；[收纳](evidence/2026-10-07T16-11-38.125Z-dist-compact/09-readonly-collapsed.png)、[展开](evidence/2026-10-07T16-11-38.125Z-dist-compact/10-readonly-expanded.png) |
| 极短视口 | 390×400 内 shell 高388；正文可滚动并点击，提交可滚动到达；[截图](evidence/2026-10-07T16-11-38.125Z-dist-compact/07-short-viewport.png) |
| 原任务持续 | 全程原 selectionId、正文不变；收起后业务按钮可点击，展开仍保留原草稿；[保留结果](evidence/2026-10-07T16-11-38.125Z-dist-compact/08-draft-preserved.json) |

[typecheck/独立构建结果](validation.json)、[源和输出 SHA256](evidence/2026-10-07T16-11-38.125Z-dist-compact/build.json)、[清理记录](evidence/2026-10-07T16-11-38.125Z-dist-compact/cleanup.json)。每轮自有 Chrome、Vite、API 都已关闭，临时目录移除；用户4496/5430/5432/6430等服务未操作。

## 保留过程证据

- [旧 dist 复现](evidence/2026-10-07T16-05-34.445Z-dist/failure.json)：首次下拖1px从836跳到891，高度量纲不一致，PNG/geometry 与旧字节摘要保留。
- [第一版修复](evidence/2026-10-07T16-05-50.592Z-dist-compact/failure.json)：已过方向/边界等检查，截图发现最小面板正文挤压，随后修复；只读 fixture 额外 query 导致 exact 激活未发生，改 pathname，未修改生产激活合同。
- [首轮通过](evidence/2026-10-07T16-09-38.640Z-dist-compact/result.json)：14 checkpoint 全过；只读首次截屏出现 viewport resize 的瞬时残影，最终 runner 等两帧并断言单挂载，再验证新增的最小高度正文点击。旧截图未改写。
