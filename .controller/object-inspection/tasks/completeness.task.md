---
schema: task
status: completed
agent: lazu
description: 补齐隔离对象工作区的透明导出、材料保留、结构视图与能力/异常结果说明。
---

用户授权复查整体设计并补齐缺失。复用对象模型与UI方向，本批修改只在examples/object-inspection及其文档：Konva原生独立节点PNG（不修改活节点）、对象截图/独立导出/整图三种证据区分、逐对象多张材料及带对象观察的下载包、contains有界结构投影、方法未知结果禁止盲目重试。补完整体验，不扩成其他引擎/正式runtime迁移或第二份Notes存储。

原节点导出由应用显式提供businessId→native Node映射，桥接adapter不猜原adapter内部id或反射全局。scope与purpose分开：object截图保留场景背景，object-export只渲染所选节点子树，透明区域不保证整个PNG无不透明填充。导出后重验scope及节点。

验证：真实Konva透明alpha/无兄弟节点、组内容保留、变换/超画布独立导出、原场景属性与身份无副作用；三种材料并存并原字节导出；结构循环/共享引用有界；失效/未知结果；桌面/390px。


已完成本批：可选exportObject独立PNG、透明棋盘预览；capture/captureScene/exportObject三类材料并存，每对象最多12份；采集时绑定冻结对象观察、页面URL/标题/时间，下载材料包保留原字节；“材料”页签采集后打开。目录切换contains结构投影，循环/共享引用终止并预算限制。方法草稿记录首次编辑版本，live变化不静默更新expectedRevision；冲突显式核对后执行；unknown锁定再次调用。

验证完成：独立tsc；10项核心/结构测试；真实Chrome workspace/capture/export三脚本。LAN导出角色78×66，其中1172个全透明像素、无terrain背景；原截图同范围含1172个terrain像素；组导出保留背景child，变换及画布外节点独立导出有像素。stage.toObject与原对象revision导出前后不变。三个原图与材料包逐字节一致。旧工作区导航/筛选/参数/图片恢复及裁剪语义未回归。

桌面/390px已观察：材料页签直接呈现透明棋盘和当前原图、来源/范围/时间与下载，避免埋在长属性后；窄屏按内容换行，无页面横向溢出。证据.local/object-inspection/completeness-report.json、complete-desktop/mobile.png。5462保持运行，未改5432/5460或正式包产物。

整体设计补齐见completeness.md；剩余原Notes桥接/正式合同与宿主集成、其他引擎及复杂schema/规模/订阅等明确保留真实边界，不以空控件或第二份存储冒充已实现。
