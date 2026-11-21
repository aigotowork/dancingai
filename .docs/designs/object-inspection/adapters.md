---
schema: document
status: active
description: 适配器的建模、实现、注册与验收方法。
---

# 适配器方法

## 先建供给表

以真实应用对象为起点回答：对象如何识别、何时结束、能读取哪些数据、关系从何而来、有哪些原生能力、坐标属于谁。选用公开引擎API优先于私有字段；如果必须依赖私有结构，记录版本和缺口。

| 场景 | 对象与关系 | 可能能力 |
| --- | --- | --- |
| Cocos | Node、Component、资源；contains/has-component/uses | 原生世界变换、命中、调试标记和渲染截图，均需真实版本验证 |
| 自定义Canvas2D | 应用自己维护的角色、地图实体、配置；contains/located-in/uses | 应用明确供给hitTest、绘制范围和截图 |
| 普通绘制指令 | 可追踪的绘制记录 | 没有稳定对象模型时只作为记录，不伪造业务对象 |
| React + 自定义renderer | Fiber和场景对象分别识别；renders-as | 仅有真实映射才能跳转，不按同名猜测 |

这些是适配方向，不是已交付Cocos或自动绘制追踪支持。

## 最小合同

准确签名见[实验contracts.ts](../../../examples/object-inspection/core/contracts.ts)。provider必须提供自身摘要、有界list和read；对象read显式供给JSON数据及关系地址，可选提供几何、高亮、图片和方法。hitTest是来源级能力；不要求每个对象都实现。

```ts
const lease = inspector.register(createGameProvider(game));
const objects = inspector.query(lease.sourceId, 50);
const observation = inspector.read(objects.items[0].ref);
// 仅在observation.capabilities包含capture时展示截图入口。
lease.dispose(); // 只结束工具观察；不销毁game。
```

注册是显式且同步的。adapter包可以在自己的入口导出install，应用或受授权注入脚本调用；“自动注册”指被加载后通过公开注册接口加入发现，不承诺在没有加载任何代码的情况下发现任意引擎。不能为自定义框架继续往core追加switch(kind)。

同名来源重复注册拒绝；旧lease重复dispose无副作用，不能撤销后来的同名注册。热更新先dispose旧lease再注册。read/list只允许观察，不能调业务函数或改场景；调用方法必须经过operations。

## 方法定义

每个方法在同一个定义中携带id、标题、JSON参数schema、read/write效果及execute，避免文档和执行入口分裂。实验schema用于UI/说明，**不假设任意JSON Schema已经被通用验证器执行**；execute由adapter进行真实输入和expectedRevision校验。正式接入要从领域原生Zod/oRPC声明派生描述、调用与校验，不把实验元数据注册表升级为第二套RPC。

## 验收矩阵

- 两种独立provider通过同一个consumer使用，新增provider不修改core或UI分支。
- 同来源中有可视与非可视对象；非可视对象仍可read和沿关系导航，只隐藏不具备的能力。
- 共享引用与循环保留；不存在的关系目标显示缺口；读取和遍历有界。
- adapter真实hitTest、highlight、capture与操作改变可见应用事实，不能只验证mock调用次数。
- 删除、注销、同名重注册、foreign ref、截图等待中撤销、写入等待中撤销分别验证。
- 图片原字节、范围和时间可下载；接入正式Notes后再验证原会话资源的保存/恢复，不在实验里另建一份反馈存储。
