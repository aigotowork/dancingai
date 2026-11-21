> Historical Browser Journey evidence. Active composition was retired on 2026-10-30. Runnable source/configuration is retained at `../.archive/page-first-journey/journeyx-recording/`; commands below describe the original campaign, not current Browser support. Evidence and original records remain in place.

# 原 Document 录制验证与人工试用

本目录的实际 Chrome 操作均由 Playwright/CDP 自动化驱动，不是人类录制验收。录制使用真实 MV3、原页面、JourneyX 公共 recording SDK/文件 host、原 Inspection producer/Server；临时 profile/listener/Inspection 根在 finally 清理，运行普通文件保留在每轮 evidence 的 workspace。

## 可重复验证

在 Browser 原依赖已经准备的仓库中，从根目录执行：

```sh
apps/browser/node_modules/.bin/tsc --noEmit -p apps/browser/tsconfig.json
node --test apps/browser/test/journeyx-recording/document.test.mjs
cd apps/browser
BROWSER_UI=v2 node node_modules/vite/bin/vite.js build --outDir /tmp/jx-recording-duro-candidate
cd ../..
JOURNEYX_RECORDING_EVIDENCE="$PWD/apps/browser/test/journeyx-recording/evidence-新名字" \
JOURNEYX_RECORDING_CANDIDATE=/tmp/jx-recording-duro-candidate \
node apps/browser/test/journeyx-recording/browser.mjs
```

不要复用已有 evidence 目录。以上保留当时机制脚本的运行方式，其中UI选择器对应旧布局；当前UI操作走[统一界面driver](../journeyx-interface/README.md)，不修改已固定的旧证据。Node24、系统 Chrome 与原 Browser Playwright/esbuild/jsdom 依赖参与执行；没有新 package/lock。测试脚本自动创建动态 loopback、隔离 Chrome profile、真实普通页/Inspection 页，不能指向用户 profile。`document.test.mjs` 是有界观察器/队列的受控补充检查；不替代实际 MV3 证据。

- [最终完整机制结果](evidence-20261007-final/result.json)：十项实际边界，包含可见性缺失、原 bytes/序号恢复、网络摘要、导航与 Worker 丢失、关端相同 PNG。
- [观察器寿命修正后的复验](evidence-20261007-lifetime/result.json)：同一实际路径，补入失联原尾部保留与 observer probe 后复验。
- 同轮 `saved-320.png`、`unknown-bytes-320.png`、`unknown-stop-320.png`、`navigation-320.png`、`worker-replaced-320.png` 保存侧栏状态；`retained-original.png` 是实际 captureVisibleTab 的原 bytes；`network-summary.json` 保存原网络摘要与 coverage；`offline-run.json` 来自关闭 Chrome/host 后的公共 reader。
- 早期 a/b/c 失败原目录保留：TCP直接断开触发 Chrome 网络重送的错误故障注入、敏感字段语义线索排除、sealed 拒绝的异常断言均已修正；不把这些轮次计为通过。

## 首次人工来源仍待用户试用

使用独立测试 Chrome profile加载当前候选 `apps/browser/.local/journeyx-b2`；不要替换现有用户安装。后续[界面优化](../journeyx-interface/README.md)已经提供统一场景工具工作区，以下步骤采用当前入口；本目录旧截图保留机制验收时的原布局。

1. 在工作台宿主明确选择自有工作区、空闲端口与该候选的准确扩展身份。原启动命令为 `node tools/journeyx/server/dev.ts --workspace <自有目录> --port <空闲端口> --extension-origin chrome-extension://<扩展ID>`。保留用户现有端口/目录。
2. 打开工作台“浏览器连接”，用途选择“一次录制”，显式签发并复制录制邀请。场景访问邀请与录制邀请是两种权限；不要把 B1 邀请用于录制。
3. 在目标网页点击原扩展图标；进入“场景工具”→“录制”，填同一服务 origin，粘贴一次录制邀请，再点击“开始录制”。邀请不会进入 storage；Worker 重启不恢复权限。
4. 由人实际操作页面。用当前片段旁的命名按钮编辑名称，再点击“开始命名片段”给接下来发生的操作命名，可“完成当前片段”。这不操作 Story，也不推导组件方法；普通输入事件不采字段值，不能原样回放。
5. 显式“采集当前现场”。PNG 是未遮罩可见原图，可能包含页面文字与输入显示。当前顶层 Document 才能归属截图；其他标签可见/无权限时标 missing。Inspection 网络摘要仅已有 fetch/XHR metadata 与 coverage，无正文、headers 或 HAR。
6. 点击“停止并保存”，确认最后保存位置、待送条数与实际缺失。未知开始/停止只“核对原意图”，未知资料只“补送原资料”，均不换 ID 或重采。无断言仍未检查。
7. 使用“在工作台查看截图与资料”进入准确 `/#view=runs&id=原runId`。导航/Worker丢失保留真实前缀和 gap；“开始新录制”后必须再 native 选页、签发新邀请。上次运行地址仍可只读打开。

请保留这次人类操作的原 runId、片段和普通文件，由主控确认后才作为 B3 整理来源。当前自动化 campaign 不能代替此步骤。

## 范围

只观察顶层 DOM click/input/change/submit 的时间与有限目标类型；没有 iframe 录制、键盘内容、字段值、组件方法反推或业务回放。数据采集不是组件完整内存快照。最多 64 条 Document 缓冲/64 项 Worker 待送、一个在途 frozen batch、8 MiB PNG；预算丢失明确记录 gap。正常停止与 Story 暂停/业务完成相互独立。

Worker 的非秘密最后运行地址只保留于 Chrome session storage，方便失联后打开工作台；token、Document 权限、资料 bytes、FrozenEvidence 不恢复。运行/资源由原普通文件公共 reader 读取，页面关闭后不重新采集。本目录旧侧栏截图只证明当时的机制入口；当前界面和关键操作验收见[新界面证据](../journeyx-interface/README.md)。
