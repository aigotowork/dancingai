> Historical Browser Journey evidence. Active composition was retired on 2026-10-30. Runnable source/configuration is retained at `../.archive/page-first-journey/journeyx-handoff/`; commands below describe the original campaign, not current Browser support. Evidence and original records remain in place.

# 原执行交接体验验收

[体验Task](../../../../tools/journeyx/.controller/execution-handoff/experience.md)由 `jxc-ui-kelo` 完成；Worker专项文件由koma维护。[最终真实片](evidence/2026-10-10T17-26-41.433Z/result.json) `passed`、errors空、进程exit0。原reuseall用户入口启动两个业务Run，各自建立独立observed Run；原MV3、原页面、原API和原Runtime共同验收。30张PNG已逐张查看，包含22张界面截图和8张原资源导出。候选 `apps/browser/.local/journeyx-handoff` 保留，不覆盖前版 `journeyx-execution`。

## 实际路径与效果

管理台新建原Run、创建/核对/显示再隐藏一次连接资料，由原consumer拥有的Chrome/Page和原native action接入插件。注册后在原Flow rev1的 `edit-profile/before` 申请保持；原owner实际held后，管理台竞争next被拒绝。独立观察的前提和sequence1结构化关联保存后才显示可操作。

可返回片在同一原页面编辑后恢复姓名、切换folio/studio、进入overview再返回account，未产生业务更新。采集原consumer遮罩PNG，结束观察并核对原stop/seal后显式归还。原owner恢复open，原scope仍ready、仍是同一边界、updateAttempts仍0；不依赖合同未承诺的 `root.paused` 标志。用户再明确点击“运行所选范围”，原运行完成，五项原Check全部passed。

不可返回片实际点击产品保存，产生一次updateAttempt、HTTP update、repository update和commit，原成功回复保持pending。观察采集及封存后，归还停在blocked rev4，原因为“人工区间出现业务写尝试或未知请求，须结束原运行”。随后真实reload撤回旧live，真正停止MV3 Worker后新Worker无grant/connection，原owner仍blocked。最终按主控#243848从管理台点击“取消运行”，原consumer关闭Chrome。插件“结束原自动运行”出口实际显示并拍图，本主片没有点击它；其机制测试归Worker owner，不能写成本主片实点。

人工区间由真实Playwright操作原产品页面，不代表真人首用。控制界面覆盖桌面和390宽，原产品页面保持1360×1000，不代表产品移动布局验收。所有公开PNG走原consumer遮罩规则；`component-state`明确missing：`This finite page source has no Inspection component-state admission`。该事实保持可见，不声称组件内部Inspection已接入。

## 原始身份、收据与留存

| 路径 | automatic（source `reuseall-workbench-e2e`） | observed（source `core-workspace`） |
| --- | --- | --- |
| 可返回 | `6f247ea9-60bb-4224-a290-1e2bf63e0b65:d6531d96-9cd6-4852-8888-4151916161b3` | `run-ed38f250-2951-4670-85e8-cb806dfd2842` |
| 人工有写 | `6f247ea9-60bb-4224-a290-1e2bf63e0b65:069f5a00-808f-43ad-b903-8a69f1f29d2f` | `run-6a7a1ef6-3e2c-4b8a-92ae-93288e1ff1ee` |

原automatic和observed有独立producer、记录和资源。每个observed的第一条事实是 `journeyx/execution-handoff@1` 结构化来源，包含原自动source/run、hold、boundary和Document；两份观察均ended/not_evaluated、0 Check，不能代替原自动Check。完整身份和association见[result.json](evidence/2026-10-10T17-26-41.433Z/result.json)。

可返回片的五类丢回复均在请求真正发往原服务后注入：hold、观察start、masked capture、stop、release各发送一次，再以同一原ID查询/恢复，未重放业务。两片合计hold/start/capture/stop/release各2次；原control lookup共2次，start.lookup、recoverCapture、lookupStop各1次。hold收据finished与owner held、release收据finished与owner open分开核对。

同Document的SPA证据为 `05-native-*.json`：原 `E447FE729B09586ADE9F56B5DB27E742` 贯穿四次loading/complete导航。真实reload的 `17-native-before-reload.json` / `17-native-after-reload.json` 显示 `BB17757BA89B9171B4D5EE66CBC5CB38` 变为 `F17C8586488A79B00AF51419D6D13093`，随后旧live撤回。`18-worker-replaced-retained-origin-only.json`记录实际 `ServiceWorker.stopWorker` 后的无授权状态；只保留无凭据原身份，不恢复旧执行许可。

关端后读回四份原Run，均sealed、gaps/deviations空，8份image/png原bytes共683309B。原始目录是本片下的 `product-history` 与 `observed-workspace`，`*-offline.json`保留离线投影。主控另做了[独立冷HTTP验收](../../../../tools/journeyx/test/execution-handoff-integration/evidence/cold-2026-10-10T17-29-04.900Z/result.json)：四Run、八资源HTTP bytes与原文件一致、原目录未变、consumer acquisition0、只读listener已关闭。

| 最终计数 | 可返回后明确继续 | 人工有写后管理台取消 |
| --- | --- | --- |
| signUp | 1 | 1 |
| updateAttempts / HTTP update | 1 / 1 | 1 / 1 |
| repository updates / committed | 1 / 1 | 1 / 1 |
| saveClicks（原driver计数） | 1 | 0（人工UI点击不增加该计数） |
| lostReplies | 0 | 1（关闭时原gate丢弃pending回复） |
| closed / closeCount | true / 1 | true / 1 |

## 逐图范围

以下文件位于[最终证据目录](evidence/2026-10-10T17-26-41.433Z/)。插件桌面1100×1000、窄屏390×1000，管理台1440×1100与390×844；fullPage截图可高于viewport。插件JSON同时保留DOM/AX与公开状态，管理台另存 `.aria.txt`。文件名表示检查点，不扩大位图实际可见范围。

| 文件 | 逐图确认与限制 |
| --- | --- |
| `01-desktop-ready-for-handoff-first-preserved.png` | 最初桌面交接入口，保留首次渲染结果 |
| `01-desktop-ready-for-handoff.png` | 稳定后的桌面入口、原位置与主操作 |
| `01-desktop-ready-for-handoff-repeated.png` | 重复渲染观察，三张01未见位图缺陷 |
| `02-hold-original-unknown.png` | 原hold回复未知，保留核对原收据入口 |
| `03-management-held-desktop.png` | 平台held与禁用推进；竞争拒绝另见 `03-original-platform-competition.json` |
| `04-start-original-unknown.png` | 原start未知检查点；部分恢复控件在viewport外，实际点击和状态见同名JSON |
| `05-narrow-observation-ready.png` | 390下独立观察就绪、原页面可以操作 |
| `06-narrow-masked-observed-png-unknown.png` | 原masked capture未知及原请求恢复 |
| `06-narrow-masked-observed-png.png` | 390实际读取原遮罩PNG，缺失来源事实保留 |
| `07-stop-original-unknown.png` | 原stop未知检查点；部分恢复控件在viewport外，实际操作见同名JSON |
| `08-observed-sealed-before-return.png` | 原观察封存后，明确请求归还 |
| `09-release-original-unknown.png` | 原release未知，核对原控制收据 |
| `10-returned-awaiting-explicit-next.png` | 已归还，等用户明确推进；没有自动继续 |
| `11-original-five-checks-after-return.png` | 位图显示终态完成；五Check完整行在同名DOM/ARIA、原snapshot及冷HTTP投影中，不全在位图内 |
| `12-management-held-390.png` | 管理台390的held与禁用自动推进 |
| `13-manual-write-pending-masked.png` | 实际保存仍pending的原遮罩现场 |
| `14-narrow-return-refused.png` | 滚动位置在blocked原因下方，只显示原收据“等待原状态确认”、已封存尾部和归还区。拒绝原因已在同名JSON的DOM/AX及原状态中，不是状态迟到，也不声称位图显示原因 |
| `15-management-blocked-390.png` | 位图清楚显示blocked业务写/未知原因，以及禁用next/run |
| `16-browser-end-exit-visible.png` | 位图显示可用结束出口与结束后原页面关闭的说明；本片没有实点插件end |
| `17-reload-withdrawn-hold-remains.png` | 滚动位置在撤live提示下方，显示仍可读的原观察PNG及禁用旧控制；撤权由同名DOM/AX和原native ID/状态证明 |
| `18-worker-replaced-retained-origin-only.png` | 新Worker无授权，显示连接资料表单、未选native页面的禁用连接和保留原身份提示 |
| `19-original-ended-with-two-records.png` | 管理台取消后的原终态；两份资料身份与关端投影在同名状态及原文件中 |
| `returned-automatic-1.png` … `returned-automatic-5.png` | 五份原自动生产者公开PNG，均逐张核对遮罩与相应产品现场 |
| `returned-observed-1.png` | 无写走查后的独立观察PNG，原资源90268B |
| `written-automatic-1.png` | 人工有写路径注册后的原自动PNG，原资源89425B |
| `written-observed-1.png` | 人工保存pending的独立观察PNG，原资源86303B |

## 源码、执行与清理

体验源码在 [handoff](../../src/v2/journeyx/handoff/AGENTS.md)，原execution组合其生命周期并复用SnapshotItems。typed Worker channel承载观察操作，原execution模型承载hold/release收据；没有新增HTTP旁路或第二runner。session storage仅保留无凭据身份和未知尝试，新Worker不恢复grant；原资源blob随撤权、替换、dispose释放。

已通过专属strict UI TypeScript、最终完整Browser TypeScript、唯一v2候选Vite build、两份harness语法检查和真实主片exit0。原候选在最终主片前构建，收尾只改文档，未为其他后续源码重新覆盖它。以下从 `apps/browser` 运行，正式重验须有新Task并使用新的证据目录；已接受的候选/目录保持原样。

```sh
node node_modules/typescript/bin/tsc -p test/journeyx-handoff/tsconfig.ui.json --noEmit --pretty false
node node_modules/typescript/bin/tsc --noEmit --pretty false
BROWSER_UI=v2 node node_modules/vite/bin/vite.js build --outDir "$PWD/.local/journeyx-handoff"
node --check test/journeyx-handoff/browser.mjs
node --check test/journeyx-handoff/panel.mjs
node test/journeyx-handoff/browser.mjs
```

`browser.mjs`默认使用新时间戳目录；`JOURNEYX_HANDOFF_EVIDENCE`只能指向新的独立目录。依赖原[启动入口](../../../../tools/reuseall/.tools/journeyx/execution-handoff/README.md)、已准备依赖及macOS Chrome；它真实建立业务资料。代理只在原请求后丢回复，不替换原业务、Runtime或Chrome状态。连接资料和grant不写证据。

全局acquisition/release为2/2，两原Chrome与管理Chrome关闭；53345应用、53351丢回复代理、53416/53518原surface均验证关闭。临时目录和workspace vite-cache已清理；原Run、8资源、30PNG及两次失败证据保留，旧服务/候选/其他profile未动。本Task源码、测试和候选写域已释放，无自有运行中资源。

两次前置失败片保留，不算完整接受：

- [17-16片](evidence/2026-10-10T17-16-13.250Z/result.json)：SPA同Document被native loading过度撤权，Worker owner修正为准确Document核验；注册1/更新0、acquire/release1/1、closeCount1，61526/61625/61717及Chrome已关。
- [17-25片](evidence/2026-10-10T17-25-27.955Z/result.json)：真实归还已open且原scope ready，但harness误断言 `root.paused=true`；只修正合同外断言后最终片通过。注册1/更新0、acquire/release1/1、closeCount1，52180/52192/52230及Chrome已关。
