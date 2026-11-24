# 代表性工作区

按 [系统方向](product.design.md) 组合真实public UI。九入口名称来自认可原型；场景只有反馈完整组合，其他导航仅发意图。数据是明确标识且可重置的展示夹具，不导入prototype/src，也不调用原生服务。

切换对象保留各主体草稿；搜索无匹配可清除；窄屏证据关闭返回草稿；phase控制只读、pending、error、partial和unknown。提交只增加本地意图数，不插入伪造业务回复、不自动清空。unknown只显示原回执查询。主题/密度由系统Provider切换，保持相同DOM。实际九入口、授权和效果消费属于正式应用coder。

## 实际Feedback → Context流程

`feedback-flow` 内嵌[当前 Feedback 受控场景](../../../workbench/feedback-preview/README.md)：使用正式 Frame、Feedback、Context 与 Recovery 组件和 `workbench-feedback-native-v2` 供给。选择场景或重置时重载 iframe；不触发真实写入。

该场景默认使用 6267，可指定受控预览地址。父 UIUX 不接管 iframe 内路由或草稿。旧壳和 6212 专业对照仅作历史证据。

最终整页与披露专业判断见[Feedback专业记录](../../evidence/feedback-native-v2-review-20261116.md)；实际iframe场景观察见[scene记录](../../evidence/feedback-native-v2-professional-20261116/scene-observations.json)。场景操作与真实服务效果分开，已有primitive反馈场景不替代此全页入口。
