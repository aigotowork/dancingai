# Browser 公共资源实际证据

2026-10-07，owner `native-browser-bole`；[Task](../../../../products/.controller/dancingai-file-feedback/tasks/resources-browser.md)、[F10–F12](../../../../products/.controller/dancingai-file-feedback/scenarios.md)、[使用](../../docs/file-feedback.md)。原 [Browser accepted](../file-feedback-evidence/README.md) 保持不变。

[accepted/result.json](accepted/result.json) 是完整通过的真实 MV3/API/CLI 增量运行。`visible` 使用同一候选再记录图片和失败材料所在滚动位置，弥补 accepted 的部分截图未将错误行滚入可见区；两份原始运行均保留。各目录的 `driver.mjs` 固定实际脚本，`candidateHashes` 固定实际 Worker、sidepanel、content、capture 和 manifest；`saved-files` 是临时根的原 `.icomments`，含真实 Annotation、Resource、回复、PNG、WEBP 和一般二进制。

运行 Node 24.21.0、真实 Chrome MV3 隔离 profile、当前公共 API 本地 listener、正式 CLI 与真实 Inspection/Vite。无安装用户 profile、Feedback Project 初始化或 Runtime Issue 重复主数据。命令：

```sh
cd apps/browser
BROWSER_RESOURCE_EVIDENCE=/absolute/new/directory npm run test:resources:browser
# 可选：BROWSER_FILE_ARTIFACT=/absolute/packaged/extension
```

| 验收 | 原始证据与独立效果 |
| --- | --- |
| 图片独立意见 | `image-only-320` / `image-selection-320` PNG+JSON：真实文件picker、空正文c100；仅自动截图时Save禁用；公共readResource取得与选择PNG完全一致的bytes |
| 一般文件独立意见 | `file-only-390`、`file-root-switch`：7字节二进制c101、空正文、原名字与实际浏览器媒体类型；切根保留选择但禁写，显式重采后原根保存；320/390无横向溢出 |
| CLI追加与回复outputs | `cli-import-reply.json`、`cli-reply-attachment`：原页关闭，正式CLI import/attach与无正文reply --attach；Browser按两个owner分别列举，列表不预读bytes；真实下载文件与原字节完全一致 |
| 关闭与重开 | `closed-page-reopened-panel`：原网页已关闭，sidepanel reload后重新读 canonical 关系和图片；数据不靠live页面或UI临时URL |
| missing/changed/detach | `changed-resource` / `missing-resource` PNG+JSON：修改和删除原bytes后，刷新撤回旧图；显式读取报原失败；CLI detach后列表立即移除该关联 |
| Runtime保持 | `runtime-draft.png` / `runtime-saved.png` / `runtime-materials.json`：真实InspectionChild、reviewCount=7、src/App.tsx、component/parent/page三角色WEBP，统一Resource可读；独立storage查得0 Issues，意见c102 |
| unknown无重放 | `unknown-resource-save` PNG+JSON：实际保存后丢Chrome reply，仅一条c103；reload继续unknown禁写；session草稿只含原digest/长度/选择，不含base64 |

每个普通UI checkpoint JSON保留当时viewport、可见文本/控件value/disabled/geometry与Chrome AX；截图是真实渲染，保存、下载与关系另由API/CLI/物理文件断言。Runtime原组件/图像采集沿原runner真实链路，仅新公共资源事实另存JSON。`run-1`/`run-2` 是runner过早读取下一份picker；`run-3` 暴露busy刷新时意见行可点击但操作被丢弃，已禁用；`run-4`最后unknown步骤未先选文字，前五场景通过。失败证据保持原值。

两份实际运行之后API #185901补充unknown mutation必须携带originalRequest，Browser对丢Chrome回包与Session恢复补齐原reply/status输入；此限定恢复字段改动另跑9项文件状态检查（recovery-tests.log）与typecheck/build，不重复完整资源场景。最终dist身份单列final-build.json，不把先前真实Chrome哈希伪称为最后构建。

本次受影响检查：[typecheck.log](typecheck.log)、[focused-tests.log](focused-tests.log)（23项）、[build.log](build.log)。未重复无关原50项大范围验收。实际截图已核对图片/文件输入、回复下载与错误状态；未声明辅助技术全覆盖。下载验证的是临时profile实际输出文件，不是仅点击按钮。

元数据列表complete仅说明描述读取，不等于bytes完整；一般文本query保留图片unsupported/partial诊断。PNG/JPEG/WebP支持预览，其他文件只下载，URI不自动联网。Browser回复入口仍是文字回复；上传回复/后续关联/解除可用正式CLI或Workbench，Browser可读其canonical outputs。Runtime附件草稿属于当前侧栏；普通草稿关闭仅保留紧凑选择，必须重新选择或明确移除丢失bytes的材料后继续。

每次finally关闭本次Chrome、Vite、普通HTTP、API及所有provider，drain完成后移除临时根/profile；result.cleanup逐项true且errors为空。无存活测试服务，无安装/锁改动。

## 最终固定路径首次截图的有限跟进

Controller #186491 针对集成 `examples/harness/.local/file-feedback/browser-resource-artifact/result.json` 重绑，不重跑附件全套。用当前最终 `examples/extensions/browser/dist` 原路径加载到临时Chrome，没有重新打包或改写候选。

[首次诊断](capture-readiness-1/result.json)真实复现同一拒绝。只在临时content isolated world包装原生MutationObserver以记录原调用和geometry，未修改DOM或截获结果；[提取的原时间线](capture-race-analysis.json)显示：HTML screenshot observer起始818×1271，15.6ms后原页resize和visual-resize为814×1271；697.9ms后takeRecords为空，仍814×1271。此前原页从1200宽连续缩小，具体条件是Chrome原生侧栏展开末段的页面viewport变化，不是猜测sidepanel Emulation或资源存储故障。Document检查正常拒绝变动中的pixels。相同进程等待稳定后的新观察得到PNG；该诊断runner末尾误将成功status断言成captured而非available，保留原fail结果和全部trace/bitmap，未改历史结论。

修复仅属于driver readiness：[capture-readiness.mjs](../../test/capture-readiness.mjs)在原页面load complete/fonts loaded，DOM与实际layout/visual viewport连续1200ms无变化后返回，5s有限deadline。不改页面DOM，不修改生产capture guard，不自动重复采集或任何save。完整资源driver在最后ordinary.screenshot后、首次点击采集前调用相同helper并记录ready值。

[无instrumentation的首次采集确认](capture-ready-final/result.json)直接使用最终包：helper观察到3次geometry变化，1281.6ms后满足连续1201.4ms静止；随后唯一capture得到真实814×1271 PNG，wire只有connect/select/capture，没有任何save。原生像素 [first-ready-pixels.png](capture-ready-final/first-ready-pixels.png) 已打开查看。最终artifact哈希、extensionId、ready采样与cleanup均在结果中，所有资源退出。两次有限运行没有CLI/附件写入或整套场景重跑。

复现/确认命令：

```sh
cd apps/browser
BROWSER_FILE_ARTIFACT="$PWD/../../examples/extensions/browser/dist" \
BROWSER_CAPTURE_EVIDENCE=/absolute/new/capture-evidence \
node test/file-capture-readiness.mjs
# 诊断模式可选 BROWSER_CAPTURE_TRACE=1，额外先做一次无ready的原始观察，是否遇到动画取决于时序。
```

结论：正常且必要的上下文变化拒绝，driver此前只等panel mounted，没有等原页几何稳定。无需生产源码/依赖/dist刷新；集成采用同一显式ready条件即可继续，历史失败保持。
