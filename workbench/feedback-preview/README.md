# Feedback / Context 旧 ServiceShell 验收预览

这是根 workspace 的历史开发/验收入口，不是产品默认 UI。它显式复用归档的 [旧 ServiceShell](../../.archived/workbench/README.md)、原生 Feedback client 与六侧面 Context reader；正式默认工作台见 [`workbench/README.md`](../README.md)。设计参考由 `FeedbackReference.tsx` 组合，数据唯一供给归 `service-feedback/feedback`。

受控入口：`http://192.168.2.178:6212/candidate`、`/reference`。两者使用 `workbench-feedback-native-v2`，Context 沿 `workbench-context-native-v2`；不是实际保存证据。场景由合同导出的 `FEEDBACK_MOCK_SCENARIOS` 提供，URL `?scenario=readonly|missing|unknown|partial|refused`；`?collection=annotations` 进入独立评论队列，默认有序会话；`?disclosure=evidence|handling|more|create` 准备真实披露。顶部重置会替换Mock lifetime/generation并恢复原供给。`window.__feedbackPreview.snapshot()` 只提供fixture、原client calls和当前路由观察。

```sh
CHOKIDAR_USEPOLLING=1 CHOKIDAR_INTERVAL=1000 pnpm exec vite workbench/feedback-preview --config workbench/feedback-preview/vite.config.ts --host 0.0.0.0 --port 6212 --strictPort
pnpm exec tsc -p workbench/feedback-preview/tsconfig.json --noEmit
node workbench/feedback-preview/verify.mjs
```

真实入口：`http://192.168.2.178:6211/`，正式 API binding + 新建自有 files provider，状态文件 `/tmp/workbench-feedback-real-state.json` 记录精确数据根、端点、PID、初始native IDs、原seed回执和独立client初读。`/readonly/ui/` 是同provider的真实只读准入，完整深链见状态文件。当前在服PID1992177，产物`/tmp/zelamo-feedback-current-20261116-e`，数据根`/tmp/workbench-feedback-real-NDfc7c`。生产Runtime长URL启动缺陷已按原生4096观察位置合同修复，19组受影响回归通过。六类真实UI写入及独立读回见`evidence/real/runtime.json`；不能把Mock或单独seed读回当作实际UI效果。

```sh
pnpm exec vite build --config workbench/vite.config.ts --outDir /absolute/new-empty-owned-output --emptyOutDir false
WORKBENCH_CANDIDATE=/absolute/new-empty-owned-output node workbench/feedback-preview/server.mjs
node workbench/feedback-preview/verify-real.mjs
```

server默认每次启动只创建新的临时根，绝不清旧根。更新产物而保留已有真实写入时，使用`REUSE_PREVIEW_STATE=/absolute/saved-state.json WORKBENCH_CANDIDATE=/absolute/new-output node workbench/feedback-preview/server.mjs`；该路径保留原origin/server/space和所有原ID，只重新打开原root并读回，不采集、不seed、不重放写入。先停止自己拥有的旧host，其他运行实例不动。真实八意见由合同owner `createFeedbackPreviewSubmission` 投影：首三条同Review，余五各单评论Review（native submit要求）；全部从真实初始open开始，不伪造原型作者或处理历史。真实材料由此host `/sample` 经Chrome实际DOM与PNG采集，并经正式Context import保存；不使用Mock示意图作真实截图。当前主mount已配置同listener local Runtime (`workbench-self`)，readonly mount仍无Runtime/写grant；本地Files/History provider未配置。验证脚本会真实写入本次自有根；再次执行前应启动全新根，不能将新请求自动当作原请求重放。

受控运行证据：`evidence/runtime/runtime.json` 初轮10通过及3个脚本定位失败原件；`evidence/corrected/runtime.json` 两项补测通过、Recovery链接定位失败原件；`evidence/recovery-final/runtime.json` 最后一项通过，合计13组。无pageerror。`evidence/final-supply/supply.json` 是修正后v2 candidate/reference完整fixture与client calls。失败原件保留，不能把旧initial报告当最终接受。

专业图与判断归tipi：`uiux/comparisons/workbench-feedback-native-v2.json`及关联evidence；实际UI写入/独立读回归`evidence/real`。新写入和Mock检查分开记录。保留旧6196/6198/6199/6202/6210及运行资料；不切换、重置或停止它们。

最终真实效果：reply→report(addressed)→人工confirm(resolved)→普通状态(open且Response数不变)→append两评论→new两评论；所有步骤由fresh public client读回，六个唯一UI写请求无重发，含seed七个原lookup均found，58个自有根文件（含采集原件）、0 pageerror。confirm的声明author单独填写，认证actor仍是同preview-user，不声称跨认证账号审查。首次启动白屏及一次脚本关闭按钮定位失败原件保留；续跑只执行未完成项。最终e只更新样式/marker，复用同root和原回执，后续publication检查只读。

专业对照与结论：[tipi报告](../../uiux/evidence/feedback-native-v2-review-20261116.md)。总体状态与各原件见`evidence/check-status.json`。


Workbench自用接入后的当前真实host PID2938460，固定产物`/tmp/zelamo-workbench-self-20261116-d`，仍复用NDfc7c根和原seed；6212 controlled host PID2953539。自用证据独立放在`evidence/self/`，不替换原Feedback流程证据。`verify-self.mjs`已有原回执时拒绝重发；只读复查用`node workbench/feedback-preview/read-self.mjs`、`verify-self-lifecycle.mjs`和`verify-self-boundaries.mjs`（后者还需自有6214 local受控入口）。[完整接入报告](../../uiux/evidence/workbench-self-integration-20261116.md)记录真实Context/原WebP附件身份、原请求、目的地、390截图和placement剩余项。
