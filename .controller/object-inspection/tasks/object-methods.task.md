---
schema: task
status: completed
agent: lazu
description: 对象自身描述/读取/方法调用及返回对象的链式检查实验。
---

用户授权角色→背包→物品可持续调用，并询问执行JS与协议的关系。使用显式Symbol对象协议（业务自己提供describe/data/method元数据并绑定原方法），独立provider暴露返回活对象，core验证scope代次后返回JSON句柄，不序列化原对象、不执行eval。现有操作仍保持兼容。UI使用相同方法描述和返回对象跳转，独立实验不改正式Page协议。

验证：真实方法链、数据变化、重复返回同一对象identity、provider注销撤销返回句柄、非协议数据仍是JSON、查询不触发写方法、UI递归检查返回值。输出schema为描述元数据，非JSON Schema通用验证器；输入和业务写点校验由对象实现负责。


已交付：对象Symbol协议、原方法description/input/output/effect与数据供给；createObjectProvider借用对象、WeakMap稳定身份、ReturnedObject标记转句柄；core describe/reference/invoke返回验证；UI可读说明与检查返回对象入口。真实Character→Inventory→Potion链，业务moveTo更新原Konva。

验证：独立tsc、12项核心/结构/对象协议测试通过；真实Chrome UI递归检查并使用药水，API结构化调用读取/执行/再次读取，重复背包返回同handle、实际药水3→2→1及原角色移动150/110。报告.local/object-inspection/object-methods-report.json。未改正式Page/原runtime。单对象结果支持，嵌套/数组活对象和正式判别联合/权限/回执/单句柄释放仍明确留给后续合同，不以任意JS反射伪装实现。
