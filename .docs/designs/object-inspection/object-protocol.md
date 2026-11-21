---
schema: document
status: active
description: 通用describe与AI原生对象访问；标准化UI能力独立保留。
---

# describe与原生对象访问

按用户最新决定，体系分为两条职责：

1. **标准化UI检查**：对象发现、结构投影、数据读者、高亮、截图/透明导出、材料与方法表单。现有实验内核服务这些一致化交互。
2. **原生对象开放**：AI通过句柄取得原始JS对象，自行读取属性、调用方法、遍历和组合结果。通用describe帮助理解对象；不强制经read/invoke执行业务行为。

此前describe/read/invoke作为统一Agent必经协议的方向被这一决定替代。原方法表单的适配执行与测试保留作为UI内部实现，不是新的Agent公开主入口。

## 当前可用入口

5462显式提供 `window.objectInspection`，正式接口归 `@dancingai/inspection/objects`（[接入与边界](core.md)）；`examples/object-inspection/core/native-access.ts` 仅保留旧实验ref字段的薄兼容，不再维护第二套原生访问实现。应用关闭时释放实验入口，不替换正式Page全局。

```js
const api = window.objectInspection;
const handle = api.find({ type: 'Character' });
const hero = api.get(handle);            // 原业务对象，===真实实例
const description = api.describe(hero); // 也接受已知句柄
const bag = hero.getInventory();        // 原方法，原返回值
const potion = bag.getItem();           // 不要求物品实现检查协议
potion.use();
return { remaining: potion.quantity };  // 调用者选择最终返回JSON
```

get没有返回Proxy或副本。方法原this、原参数、Promise、异常与业务副作用保持原JS语义。Agent可以使用正常JS条件、循环、await、批处理，不需每个行为向工具发送一次invoke。中间对象不序列化、不自动注册为新句柄。

find在多个匹配时拒绝歧义，清单截断也不假装已完整搜索；list供调用者选择具体句柄。来源必须显式提供getObject，只有快照而没有真实对象的来源会明确拒绝，不能把JSON快照冒充业务实例。现已供给真实Character和Konva节点。

## describe的职责

通用方法接受原对象或句柄，优先复用对象显式inspection Symbol元数据；剥离execute闭包，只返回说明、字段描述、方法名、effect、input/output说明等可携带元数据。UI与AI可以共用描述信息，但业务方法不必只能从描述清单调用。

普通对象无需实现协议：降级浅层属性descriptor与有界原型方法枚举，不调用getter、不展开值、不递归对象图。只能看到JS事实时，方法参数、效果和返回类型保持“未声明”，不猜测。显式描述是可信业务供给，调用它本身仍执行应用代码，必须只读；不是任意对象沙箱。

方法schema在当前实验是说明/UI元数据，不声明实现了完整JSON Schema验证。原生方法的输入检查与业务约束由方法自己拥有；对象描述不能替代它。

## 跨次执行的可选保留

只有脚本结束后还想继续使用对象时，显式retain，不默认保存每次方法返回值：

```js
const bagHandle = api.retain(bag, handle); // 明确借用角色所在来源的寿命
return { bagHandle, itemCount: 1 };
// 后续脚本：
const bag = api.get(bagHandle);
const quantity = bag.getItem().quantity;
api.release(bagHandle);                  // 仅释放工具借用，不销毁bag
```

owner参数是刻意显式的：系统无法从任意JS方法返回值可靠推断所属应用/Document/来源；错误地自动绑定会使对象在不合适的寿命继续存活。保留句柄有本入口scope+owner代次，重复保留同一对象与owner复用身份；上限200，release后旧句柄拒绝，后续再保留为新句柄。根句柄由原注册lease撤销，release不注销根来源。

owner注销后get拒绝根及保留句柄。**已交出的原生JS引用无法撤回**，工具dispose也不使原对象失效。因此不能同时承诺直接原生访问和统一拦截每次调用/原子revision/unknown回执策略。原生脚本及业务对象承担正常JS语义；需要隔离的远程宿主应另选权限/执行边界，不能把此同进程能力直接称为隔离RPC。

## 执行与序列化边界

本实验没有eval/new Function执行器。浏览器Agent可使用已有page.evaluate宿主运行正常JS，调用window.objectInspection；对象API本身不接受代码字符串。脚本最终自己构造需要的JSON。直接返回原生实例、循环图或函数会受宿主自身序列化限制，不能自动deep或偷偷变成句柄。

将来可以提供带明确环境的JS执行宿主、Proxy远程适配或工具接口，但这些不应重新要求所有业务动作经过自定义read/invoke。正式Page Zod/oRPC检查合同继续服务标准化UI/工具能力；不把原业务方法强行翻译成全部RPC。

## 验证与现状

独立tsc；15项核心/结构/对象与native测试；真实Chrome `native-access.browser.mjs` 在两次脚本里直接访问角色→背包→药水，药水实际3→2→1；原生moveTo更新Konva到160/120；native Konva对象===原节点。中间对象未自动注册；显式retain/release生效；describe浅读不触发getter且循环不递归。报告`.local/object-inspection/native-access-report.json`。

仍为5462隔离实验，不改正式runtime；原Notes、其他引擎getObject、跨Document/远程执行宿主待实际接入。原生访问的业务约束和执行结果由对象/脚本拥有；UI标准操作仍保留其原作用域和失败语义。
