> Historical Browser Journey evidence. Active composition was retired on 2026-10-30. Runnable source/configuration is retained at `../.archive/page-first-journey/journeyx-execution/`; commands below describe the original campaign, not current Browser support. Evidence and original records remain in place.

# Browser 同次 E2E 体验验收

[体验Task](../../../../tools/journeyx/.controller/browser-execution/experience.md)已完成真实MV3桌面/390验收。[主片结果](evidence/2026-10-10T16-41-00.972Z/result.json)与[有限视觉补片](evidence/visual-2026-10-10T16-46-30.918Z/result.json)均为 `passed`、`errors: []`。Worker机制测试由同目录的独立owner维护。

验收使用[原用户启动入口](../../../../tools/reuseall/.tools/journeyx/browser-execution/start.mjs)、reuseall product-e2e唯一作者、consumer拥有的带插件Chrome及原Page。扩展连接平台已创建的同次Run，直接消费原Worker channel与Controller；没有fake chrome或替代业务结果。已验候选保留于 `apps/browser/.local/journeyx-execution`，不覆盖其他候选。后续共享源码、hold/release_hold新合同与交接体验不属于这份候选的接受范围。

## 实际路径与结果

原native action选择页面 → 场景工具“执行”选择“同次 E2E” → 输入一次 `{origin, invitation}` 连接资料 → 核对原Document → 原next/pause/run/cancel → 公开采集与原PNG读取。原平台邀请区在桌面与390均实际执行创建、核对原邀请收据、显示、读取和隐藏连接资料；截图与ARIA在隐藏令牌后保存。

| 原Run（source均为 `reuseall-workbench-e2e`） | 结果 |
| --- | --- |
| `00e29967-ed48-464a-96b0-20e0e672231c:435ea646-78a1-44bc-839c-e7d0ac0697ac` | 成功，5个Check全部passed；saveClicks、updateAttempts、HTTP update、repository updates/committed均为1 |
| `00e29967-ed48-464a-96b0-20e0e672231c:971ba593-876f-4570-85bf-b1a13917a4b9` | 原注册Check通过，写入前显式取消；以上保存/更新计数均为0 |

主片额外证明：

- 同URL的第二个真实native Document被拒绝；URL相同不能替代原Page证明。
- 真实代理在原submit派发后破坏其回复，UI显示未知并核对同一request。`7095c6d2-e1ab-4caf-8ed6-117a4a61b509`只有一次submit，没有重放。
- Story/E2E来回切换保留原E2E连接。录制、参考、Feedback草稿保持原挂载结构；本片未重新验收这些独立业务。
- 取消Run注册后显式reload，旧live撤回且原PNG仍可读；新邀请绑定同一Run的新Document。真实 `ServiceWorker.stopWorker` 后新Worker没有原grant；重新native选择与邀请后显式取消。
- 两个Run关端后均由原文件reader读回，均sealed、gaps/deviations为空，原PNG字节仍可读，见[成功离线投影](evidence/2026-10-10T16-41-00.972Z/success-offline.json)与[取消离线投影](evidence/2026-10-10T16-41-00.972Z/cancelled-offline.json)。

Runtime在终态按原run-scope寿命关闭consumer Page/Chrome，因此侧栏也关闭。终态5 Check与取消结果由原管理台及关端文件读取展示；没有为截图延长环境寿命。公开现场沿原producer规则遮盖敏感区域；component-state source明确不可用，未用DOM冒充组件内部状态。自动化证明实际操作，不证明真人录制、人工排他接管或产品页面移动端适配。

## 截图与时间边界

控制侧栏桌面为1100×1000，窄屏为390×1000；管理台视口1440×1100与390×844，截图可为整页。原产品Page视口1360×1000，`cancelled-original.png`整页高1180。每个侧栏checkpoint保留JSON中的公开状态、ARIA、可见文字和几何信息，以及实际Chrome PNG；管理台另存 `.aria.txt`。

主片18张PNG和补片5张PNG已逐张查看。下表20张支持对应可见结果；后列3张原异常/时间不匹配截图保留，但不作为通过证据。

| 场景 | 可见证据 |
| --- | --- |
| 原邀请桌面 / 390 | [桌面](evidence/2026-10-10T16-41-00.972Z/02-management-desktop-invitation.png) / [390](evidence/2026-10-10T16-41-00.972Z/11-management-narrow-invitation.png) |
| 错Document拒绝 / 准确连接 | [拒绝](evidence/2026-10-10T16-41-00.972Z/02-wrong-document-refused.png) / [连接](evidence/2026-10-10T16-41-00.972Z/03-desktop-connected.png) |
| 390下一步位置 / 未知原收据 | [位置](evidence/2026-10-10T16-41-00.972Z/04-narrow-next-position.png) / [核对](evidence/2026-10-10T16-41-00.972Z/05-unknown-original-request-390.png) |
| 公开采集 / 原留存PNG | [采集](evidence/2026-10-10T16-41-00.972Z/06-narrow-original-capture.png) / [PNG](evidence/2026-10-10T16-41-00.972Z/07-narrow-retained-png.png) |
| 一次保存后暂停 / 终态5 Check | [暂停](evidence/2026-10-10T16-41-00.972Z/08-desktop-single-save-paused.png) / [Check](evidence/2026-10-10T16-41-00.972Z/09-desktop-five-checks-after-original-close.png) |
| 取消前 / reload撤回 / 旧PNG / 取消终态 | [取消前](evidence/2026-10-10T16-41-00.972Z/11-narrow-control-before-cancel.png) / [撤回](evidence/2026-10-10T16-41-00.972Z/12-narrow-reload-withdraws-live.png) / [旧PNG](evidence/2026-10-10T16-41-00.972Z/13-narrow-revoked-original-png.png) / [终态](evidence/2026-10-10T16-41-00.972Z/15-narrow-cancelled-no-save.png) |
| 原产品PNG | [成功](evidence/2026-10-10T16-41-00.972Z/success-original.png) / [取消](evidence/2026-10-10T16-41-00.972Z/cancelled-original.png) |
| 补片稳定桌面入口，两次字节一致 | [首次稳定](evidence/visual-2026-10-10T16-46-30.918Z/02-settled-entry-desktop.png) / [重复稳定](evidence/visual-2026-10-10T16-46-30.918Z/03-repeated-entry-desktop.png) |
| 补片390 Worker失效前 / 渲染后 | [原连接](evidence/visual-2026-10-10T16-46-30.918Z/04-before-worker-loss.png) / [撤权界面](evidence/visual-2026-10-10T16-46-30.918Z/05-worker-withdrawn-rendered-390.png) |

明确排除：

- 主片[01首帧](evidence/2026-10-10T16-41-00.972Z/01-desktop-story-e2e-choice.png)与补片[01首帧](evidence/visual-2026-10-10T16-46-30.918Z/01-first-surface-preserved.png)在CDP改为1100宽后的首张截图拼贴原native360宽surface，DOM是单份布局。依[原surface探针](../journeyx-interface/surface-probe.md)，先保留首图，再等待32个RAF并连续采两张稳定图；未改产品代码掩盖截图问题。
- 主片[14 Worker原图](evidence/2026-10-10T16-41-00.972Z/14-worker-replaced-no-live.png)的Worker状态已撤回，但截图在下一次1秒UI轮询前，仍呈现旧控件。它只支持原Worker撤权事实，不支持“UI当时已撤回”。补片等待实际邀请表单出现且“下一步”消失，证明最终渲染状态；轮询有观察延迟，不承诺瞬时视觉撤回。后续重现runner也加入此条件。

补片原Run `f3271e0e-2995-4d5c-a4ef-1c860f2499a3:e378b4ba-61ab-45f8-826e-da33fe489b4d` 仅执行enter-account，signUp/updateAttempts/committed全部0。它没有重复两条已接受业务，也没有覆盖原失败截图。

## 检查与重现

已通过专属strict TypeScript、完整Browser TypeScript、唯一v2候选Vite build，以及 `browser.mjs`、`panel.mjs`、`visual-followup.mjs` 语法检查。完整类型检查在原共享依赖owner修复导出后通过；此结论对应本片完成时的源码，后续新增公共合同须另验。主片和补片实际进程均exit0。

使用Node24、已准备的当前JourneyX/reuseall公共导出与原Chrome，在 `apps/browser` 下执行。构建会更新指定候选，应先取得该输出目录当前写权；本次已验候选应保留，不因其他并行源码变化重建。

```sh
node node_modules/typescript/bin/tsc -p test/journeyx-execution/tsconfig.ui.json --noEmit --pretty false
node node_modules/typescript/bin/tsc --noEmit --pretty false
BROWSER_UI=v2 node node_modules/vite/bin/vite.js build --outDir "$PWD/.local/journeyx-execution"
node --check test/journeyx-execution/browser.mjs
node --check test/journeyx-execution/panel.mjs
node --check test/journeyx-execution/visual-followup.mjs
node test/journeyx-execution/browser.mjs
```

`browser.mjs`默认创建新的时间戳证据目录；可用 `JOURNEYX_EXECUTION_EVIDENCE` 指定新的独立目录，不指向已有证据。可选的 `node test/journeyx-execution/visual-followup.mjs` 只做上述零注册/零写入补片；`node test/journeyx-execution/channel-probe.mjs` 为独立零业务native channel探针。

## 清理与保留的失败

主片acquisitions/releases为2/2，每个环境closed且closeCount1；原自有Chrome和管理Chrome关闭，临时目录移除。64334应用、64336原回复丢失代理、64392/64592产品与surface端点均证实关闭。补片acquisitions/releases为1/1，环境closed且closeCount1，Chrome关闭、临时目录移除。候选、原history文件和本轮成功/失败证据保留；未处理其他服务、用户profile或既有证据。

| 保留记录 | 原因与边界 |
| --- | --- |
| [16:22](evidence/2026-10-10T16-22-50.598Z/result.json) | harness遗漏 `?view=execution`，零Run；已清理并修正 |
| [16:24](evidence/2026-10-10T16-24-14.978Z/result.json) | 原Page enter后Worker回复被通用listener抢占，未注册/写入；已清理 |
| [16:29探针](evidence/channel-2026-10-10T16-29-41.913Z/result.json) / [16:33探针](evidence/channel-2026-10-10T16-33-11.449Z/result.json) | 零业务真实MV3分别确认 `invalid-private-message` 与owner修复channel退让后的准确native state |
| [16:34](evidence/2026-10-10T16-34-44.077Z/result.json) | 错页邀请留下pending proof，下一邀请前未显式撤回；零注册/写入，harness已修正并清理 |
| [16:35](evidence/2026-10-10T16-35-52.206Z/result.json) | 已注册且仅一次更新，随后旧UI位置的pause被原 `position_changed` 拒绝；未重放，已清理。模型显式刷新改为等待在途读取后重新读取，harness等待真实显示revision；后续主片通过 |
