---
schema: task
status: active
description: 让反馈面板和工具栏可检查项目设置弹窗，并隔离选取手势。
agents: [{"scope":"/home/long/works/longwork/dancingai/.agentx","generation":"037ed251-09f3-4f72-ada7-9b152f0b25df","participant":{"canonical_name":"nami","incarnation_bits":4745319167174385912}},{"scope":"/home/long/works/longwork/dancingai/.agentx","generation":"037ed251-09f3-4f72-ada7-9b152f0b25df","participant":{"canonical_name":"gire","incarnation_bits":4745319214715401369}}]
---

# 页面最上层的反馈工具和安全选取

用户报告正式 DancingAI Workbench 的「项目设置」模态框盖住反馈工具栏/面板，不能选取弹窗内容。要求工具 UI 保持可操作的顶层；进入点选后，点目标只选中，不触发按钮、输入、链接或页面行为。先用 AgentX 原生 Plan，只读检查官方 dev 的实际 Workbench/页面发布候选，定位原生 dialog、popover 的浏览器 top layer 与普通 z-index 的关系，以及各选取器的事件覆盖。正式 dev 禁止读用户反馈或修改项目配置，必要的写入和可验证业务按钮都用独立合成项目/fixture。计划完成通知上级，切 Default 后实施。

两项结果都要交：在真实 Chrome 打开 Workbench 项目设置，期间能使用 DancingAI 的 bar/面板，启动选择并取得弹窗内实际 DOM 或组件；测试点击不执行项目设置内的真实业务动作，也不误关弹窗。工具栏/面板按产品规则可交互，焦点、Escape、弹窗本身键盘行为和页面其它模态语义保持正确。不能靠堆叠更大 z-index 或取消 Workbench dialog 原生语义掩盖根因；核对浏览器上原生 top layer 的可操作范围、目标 body 与 active modal 受限区域，覆盖既有/后打开/叠加/关闭的 modal 和 panel 生命周期。对普通应用弹窗及公开浏览器入口使用共享现有宿主能力，不臆造跨域能力。

检查真实 HTML/React/CSS/Canvas 等受支持的点选入口是否复用正确手势边界。信号入选前验证鼠标、pointer、触屏/兼容事件和业务默认行为；抑制足以激活页面的完整手势，禁止 click、双击、提交、导航、输入/焦点、拖拽等由选取误触发；定清 hover、键盘和点选完成/取消的恢复时机，保留工具内部动作、Escape 和退出后的正常使用。测试不可拾取点击、成功选取同一手势后不向页面漏放、以及重复启停和清理，不以 CSS 覆盖层代替事件和业务结果证据。已有 iframe/多文档边界按产品支持范围验证。不要截获用户整个浏览器的系统按键。

从官方 dev 独立检出；#27 CLI 交接和 hule 的后续 CLI 测试独立，协调修改相同 release CI 文件及合入窗口。新测试需要在原构建复现，修复候选和隔离 Chrome 通过；用其中一条真实 Workbench 旅程接入发布验证，正常 PR 合入 dev、确认实际部署，不推广生产。子主控可以按需再分派。
