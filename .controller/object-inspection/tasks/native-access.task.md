---
schema: task
status: completed
agent: lazu
description: 拆分标准化UI能力与AI原生对象访问，describe为通用对象说明入口。
---

用户已明确移除read/invoke作为AI必经协议；对象句柄可取原生对象，自由链式JS，脚本自己选择返回JSON。保留标准化UI内核以承接树/截图/高亮及现有表单，不混同为Agent必须使用的对象RPC。

实现独立window.objectInspection，find/list/get/describe/retain/release；get必须显式provider供给原对象，返回后正常JS属性/方法/异步返回值。describe接受句柄或任意对象，优先显式对象元数据，否则浅层descriptor发现不读getter、不deep。跨执行retain指定owner生命周期，release只释放工具借用不销毁对象。原引用已交付后无法撤销；不能声称原生调用受统一revision/unknown策略保护。

验证原对象===、无read/invoke、链式原方法、选择性JSON、返回对象不自动注册、可选retain释放与owner注销、浅描述不读getter/循环不deep、同名find歧义拒绝。


已交付独立native-access.ts与window.objectInspection入口，业务对象/Konva provider显式getObject供给；原对象===身份、直接方法链、不自动注册中间对象、浅描述循环/getter、retain/release+owner注销均验证。UI左侧有真实JS使用示例；原UI表单保留兼容，不向AI暴露read/invoke。

独立tsc、15项测试、Chrome native-access.browser.mjs两次脚本验证：实际药水3→2→1，原Konva坐标160/120；仅返回自选JSON和显式bagHandle，原Konva get===实例。描述元数据改为native-object而非误称必须返回句柄，UI适配仍可把结果转换为检查链接。原文档重写为最新职责划分，不让旧read/invoke方向混淆主路径。证据.local/object-inspection/native-access-report.json。
