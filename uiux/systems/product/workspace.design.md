# 代表性工作区

按 [系统方向](product.design.md) 组合真实public UI。九入口名称来自认可原型；场景只有反馈完整组合，其他导航仅发意图。数据是明确标识且可重置的展示夹具，不导入prototype/src，也不调用原生服务。

切换对象保留各主体草稿；搜索无匹配可清除；窄屏证据关闭返回草稿；phase控制只读、pending、error、partial和unknown。提交只增加本地意图数，不插入伪造业务回复、不自动清空。unknown只显示原回执查询。主题/密度由系统Provider切换，保持相同DOM。实际九入口、授权和效果消费属于正式应用coder。

## 实际Feedback → Context流程

`feedback-flow`保留上述primitive board，在同目录补实际全工作台入口：iframe直接消费独立6212的正式ServiceShell/ServiceWorkbench及合同owner的`workbench-feedback-native-v2` Mock。iframe隔离真实产品hash路由，避免UIUX catalogue路由被会话/评论切换劫持；不是另建一份页面或共享UI。场景可选择default/readonly/missing/unknown/partial/refused并重置整个受控文档，业务结果仍来自typed Mock；真实服务6211由coder独立接入，不能用此场景证明真实效果。

该场景依赖当前6212预览存活，失败/未启动时不能用旧primitive board冒充可操作整页。父UIUX主题不跨文档修改产品状态；iframe内沿正式外观和选择/draft生命周期。原反馈视觉参考、canonical消费边界和本轮专业范围见 [composition的Feedback流程](workbench-composition.design.md#feedback完整流程同源实现批次)。

最终整页与披露专业判断见[Feedback专业记录](../../evidence/feedback-native-v2-review-20261116.md)；实际iframe场景观察见[scene记录](../../evidence/feedback-native-v2-professional-20261116/scene-observations.json)。场景操作与真实服务效果分开，已有primitive反馈场景不替代此全页入口。
