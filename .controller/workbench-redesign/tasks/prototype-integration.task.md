---
schema: task
status: completed
agent: lope
description: 启动原完整Workbench产品原型，并通过公共插件和React入口接入独立真实DancingAI评审服务。
---

用户追加要求“之前的产品原型也运行起来，同时把dancingai接入”。保留原6198静态对照及其dist、原场景和证据，原源码`workbench/prototype`沿公共`dancingAI({service})`与`DancingAI`组件在独立6213提供检查、采集和真实反馈；服务监听0.0.0.0，明确局域网publicOrigin，独立项目`workbench-prototype`与临时持久数据目录。

本任务由lope直接作为prototyper实施。原型业务fixture、内存保存与重置语义不改成真实服务；真实工具的反馈与采集持久保存在独立服务，不能声称刷新/重置样本会清除工具资料。复用原canonical组件，无新检查壳或新协议。不重建共享包或重跑43项旧业务走查；执行受影响类型/隔离构建与有限实际浏览器检查、采集、一次反馈提交及独立客户端回读。不读取截图；必要视觉判断保持专业owner。

实际服务入口、运行参数、PID、读回证据及限制写回原型README。本Task与[正式Workbench自接入](self-integration.task.md)并行，各有独立listener/数据和写入身份。

## 交付与实际观察

原型接入版`http://192.168.2.178:6213/#/contexts`已固定生产预览，实际listener PID2879036、launcher PID2878933，监听0.0.0.0；日志与状态在`/tmp/dancingai-workbench-prototype-6213-preview.log`和`/tmp/dancingai-workbench-prototype-6213-state.json`，独立数据目录仍为`/tmp/dancingai-workbench-prototype-6213`。原6198/PID3657943及dist保留。

原型strict types和独立构建通过。生产暴露了与6211相同的React初始化顺序缺陷，zelamo修公共插件classic renderer prelude后，原型只重建自有`dist-inspected`，实际85组件与ContextCatalogueLayout树恢复，不用诊断initScript或本地假树。

实际UI采集1440×1000 WebP及原JSON，native submit完整保存一条会话/评论；独立SDK读回正文和字节一致的图像、JSON，原request `d3539feffd1228c3260ee01c211fafbe`查询found。UI亦打开同服务原反馈。后续仅复用这条回执做只读核对，未重复发送。Context→Feedback同Document路由切换产生新scope，保留单一canonical工具owner，390px可收起至可达入口，页面脚本错误为0。

决定性证据：原型[evidence/self-integration/report-all.json](../../../workbench/prototype/evidence/self-integration/report-all.json)、[publication.json](../../../workbench/prototype/evidence/self-integration/publication.json)、[submission.json](../../../workbench/prototype/evidence/self-integration/submission.json)和原型[README](../../../workbench/prototype/README.md)。原始失败证据继续保留，包含旧driver选择隐藏tab/未等过渡等与已修生产初始化缺陷；不把它们改写为通过。

业务九页仍为原产品候选与内存样本，原模拟Context目录没有改为真实catalogue；真实工具将本次截图和Context JSON作为原反馈资源保存。本任务未做新的视觉还原评审，也未声称所有业务已接真实服务。


## 2026-11-17 用户要求更新6213的Inspection

varemo按用户直接要求从当前共享包重新构建并替换6213固定预览。新candidate `/tmp/dancingai-workbench-prototype-6213-latest-20261117`，当前PID3938720；原 `dist-inspected`、6198 `dist` 和原6213数据目录保留。当前runtime receipt `/tmp/dancingai-workbench-prototype-6213-state.json`；旧receipt保留为 `/tmp/dancingai-workbench-prototype-6213-previous-state-20261117.json`。

TypeScript与生产构建通过；真实Chrome在用户LAN origin验证反馈页真实Runtime、FeedbackWorkspace、当前Studio分区、contexts/feedback路由scope更新及单一owner，errors=[]，无反馈/材料写入。新证据 `.local/workbench-prototype-6213-latest/report.json`，未覆盖原固定提交和历史publication证据。运行入口 `http://192.168.2.178:6213/#/feedback`。本轮不更改原型业务语义，也不宣称旧原型全面业务走查重跑。
