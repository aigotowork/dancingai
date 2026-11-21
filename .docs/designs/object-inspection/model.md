---
schema: document
status: active
description: 对象洞察的领域模型、能力组合与生命周期不变量。
---

# 模型与不变量

## 对象及归属

| 概念 | 含义与owner | 必须保留的区别 |
| --- | --- | --- |
| Provider | 一个显式注册的应用对象来源，借用应用实例 | 注册工具不取得应用实例的销毁权 |
| ObjectRef | scope + source + generation + id | 来源重注册后即使id相同也是不同对象范围 |
| 对象摘要 | 名称、种类和来源中的本地id | 对象种类不等于provider或框架名称 |
| 对象观察 | 指定时间读取的数据、版本、关系、能力和缺口 | 活对象与冻结观察分离，旧快照不自动变为新事实 |
| Relation | 带类型、有方向的边 | contains不是uses，不把引用伪装成父子关系 |
| Capability | 当前对象可执行的特定检查行为 | 同一来源各对象可有不同能力，支持不保证每次成功 |
| Operation | 显式方法定义及参数、效果、执行入口 | 属性读取不执行方法，检查不隐式写入 |
| 图片观察 | 图像、对象归属、采集时间、范围与缺口 | 对象图、整画布、当前视口是不同证据 |

地图数据可以没有bounds、highlight或capture。角色可以同时引用地图和共享配置。React组件与Konva节点分别保留身份，用renders-as边联系；不得因关联而将两者合并成一个对象。

## 关系图与视图

底层允许多父节点、共享引用和循环。树是选择某类关系、某些roots及深度后的投影；循环需要以已访问对象引用结束，不能递归展开到耗尽资源。初版UI只提供平面对象列表和关系跳转，不要求先实现图布局。

对象数据是adapter明确供给的JSON值，不包含原DOM、Fiber、函数或整个引擎实例；不会通过JSON.stringify任意业务对象来“发现”数据。实验内核校验有限JSON并冻结返回值，拒绝循环、访问器和非JSON数据，不调用getter。数据量、对象数与边数需要有界，并明确截断或拒绝。

关系可以跨provider。初版adapter给出目标逻辑地址，**每次新观察**解析为当前代次的ObjectRef；目标缺失时保留地址并标记unresolved。已冻结观察中的ref不会因同名来源重注册而重定位。若领域需要指向特定历史实例，后续应允许直接提供固定ref，而不能继续使用逻辑地址。

## 能力

| 能力 | 输入/结果语义 | 不能推断的事 |
| --- | --- | --- |
| list/read/relations | 有界摘要、明确JSON属性和类型化关系 | 空列表不代表未安装框架，读取不承诺全局一致快照 |
| hitTest | 当前来源坐标空间内的点→对象 | 数据对象不要求有点命中能力 |
| bounds | 明确coordinateSpace的范围 | 无范围不代表对象无效 |
| highlight | adapter创建的可释放视觉标记 | 释放只能撤销自己的效果，不销毁业务对象 |
| capture / captureScene | 默认选中对象范围或显式整场景，实际图片、scope、时间、缺口 | 支持截图不保证跨域资源可读取，也不保证单对象裁剪 |
| exportObject | 独立渲染对象及子节点，PNG透明区域及明确purpose | scope=object不等于透明导出；没有引擎能力时不伪装 |
| operations | 原生显式声明的参数schema和效果 | 不从属性函数或TypeScript名称猜方法与副作用 |

capability discovery用于展示；执行前重新read与校验。取消、截图失败、UNAVAILABLE与STALE要区分；不能返回空白图或其他对象代替原目标。

## 生命周期与异步边界

```text
register → active → dispose
               ↘ object removed
same source register again → new generation
```

- scope属于一次内核实例，provider代次递增；拒绝foreign-scope、注销和重注册前的ref。
- 对象删除后read拒绝。adapter必须在该注册生命周期内保持id不复用，或为新实例分配新id；仅靠core不能识别provider伪装成同id的替身。
- 异步截图完成后重验原注册和对象；失效丢弃结果，已有冻结图不受影响。
- 高亮lease由调用方释放；core在注销时也撤销其追踪的lease。对象删除时由adapter/调用方负责撤销，后续事件协议再统一。
- 方法调用携带expectedRevision。core先查版本；adapter在实际写入点再次校验，拥有参数校验、原子性和幂等语义。发现方法不授予额外应用权限。
- 写方法一旦开始，超时或等待中注销不能证明未执行。实验返回OUTCOME_UNKNOWN，禁止自动重试；正式版本复用现有operation/request结果核对机制。
- 不同对象的读取不是事务；不声称图的全局快照一致性。后续revision/event协议应保留来源自己的语义。

图像purpose区分screenshot与object-export。默认capture/captureScene保留实际画面，exportObject只在adapter显式提供原生独立渲染时出现；精确语义及缺口见[整体检查](completeness.md)。方法表单保留首次编辑revision；轮询不静默推进其expectedRevision，变化后需明确核对。未知写入不能从当前数据相似推断成功，实验只锁定重试，正式恢复应接原request结果核对。

## 原生对象开放的职责分离

用户已决定AI以原生JS使用对象，describe为通用说明；read/invoke不再是AI的必经协议。以上UI读/写校验与冻结JSON规则适用于标准化检查内核，不限制原生业务对象访问。get交还原实例，方法返回值保持原生；显式retain才跨脚本保留借用。已交付JS引用不能撤回，生命周期/版本校验不能冒充对每次原生调用的拦截。当前精确规则与证据归[原生对象入口](object-protocol.md)。
