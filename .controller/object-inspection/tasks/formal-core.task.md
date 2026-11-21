---
schema: task
status: completed
agent: lazu
description: 收敛正式对象内核与现有runtime/扩展接入，不改UI和Notes。
---

承接用户明确的新优先级。正式入口放在现有 Inspection 包的 objects 子路径，不新增包。复用 Canvas registry/四库适配器、React observer 及 DOM roots；自定义 provider 与原生对象使用同一注册和借用寿命。标准检查能力与原生JS访问分开；describe 不包含 execute 闭包或 read/invoke RPC。跨执行 retain 显式指定 owner，已交付引用不可撤回。

关键场景：原生实例相等与链式调用、动态Canvas注册/删除/注销、React类实例与函数组件无实例、DOM工具排除、重复安装和租约、句柄跨scope/generation拒绝、describe不触发getter、异步截图期间注销、保留句柄release和owner替换。先建立公共声明，再桥接，最后使用真实框架与包外声明验证。现有5432/5460/5462不重启。

## 当前实现与检查

- 已收敛公共 `objects` 纯内核和 `objects/browser` 文档组合入口；contracts.ts 拥有准确合同。标准观察与native访问分离，native成功get不触发属性快照。
- 原Canvas适配器只新增可选getObject，四库共用内部原生ID映射；动态桥接原场景registry。React公有ref规则从operation driver提取成同一个实现；DOM复用原roots/tool排除规则。已有adapterContext publicApis只读投影为来源，native实例替换时旧handle不可用。
- InstalledDebugToolsInstance懒加载objects/objectInspection；退出释放自己的Document借用，普通枚举不安装观察器。无新增UI、Notes或网络协议。5462原生访问已变为正式内核的薄ref字段兼容。
- 源码与现有contracts/dist曾整包严格编译通过；并行反馈源码随后增加新RPC，dist处于替换中，使用临时source-alias+绝对typeRoots对当前Inspection全包编译到/tmp/dancingai-lazu-source-check再次通过。没有写共享dist；kanoza为当前共享build owner。
- 正式内核7项、React observer7项、原React operation provider23项通过；独立实验15项通过。
- Chrome formal-runtime.browser.mjs通过真实Konva/Fabric/Pixi/Three原生===、实际方法/属性修改、4库PNG、class公开ref/imperative ref、无ref拒绝、重复Document借用、删除/注销/owner失效、工具DOM排除和真实Client扩展API访问。使用source aliases避开并行contracts替换，关闭watch，临时回环端口。证据.local/object-inspection/formal-runtime-report.json。
- Chrome原native-access和native-panel两项迁移后通过；原对象链Potion3→2→1、原Konva移动、选择性JSON、retain/release、旧面板交互保持可用。
- 真正包外临时consumer使用本次编译产物和正式package exports：Node原生调用与core/browser公开声明消费通过，证据.local/object-inspection/public-consumer-report.json。没有以源码路径假冒包外import。
- 额外尝试历史install-debug-tools suite发现其旧public包mock与当前相对source imports不匹配；临时对齐后仍有旧RPC数量/Overlay mock等10项失败。未把这些历史场景列为本轮通过，也未保留无关mock改写。新Runtime消费由真实Chrome验证。

最终共享build owner已完成Inspection产物（#23851）。实际workspace的objects、objects/browser、client公共import通过；Chrome正式验证也已切换为直接消费公共包并全部通过，不再只依赖source aliases。新UI和Notes整合不在本轮范围。正式Canvas桥接目前为bounds与明确scene范围的captureScene；实验的局部截图、透明导出、高亮暂不迁移，缺失项不得冒充可用能力。详见.docs/designs/object-inspection/core.md。
