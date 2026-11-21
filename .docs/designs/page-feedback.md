---
schema: document
status: active
description: 顶层页面与 DOM ID 的精准反馈入口；实现和执行证据见关联交付。
---

# 原页面反馈

[提案](../../.controller/proposals/page-feedback.md)与[交付](../../.controller/page-feedback/page-feedback.delivery.md)。本次用户选择的精准入口不要求接入方新增属性。

## 身份与材料

锚点是 {pageUrl, domId}，仅来自当前顶层 HTTP(S) Document 明确选中的、具有唯一原生 id 的元素；shadow、iframe、无ID、重复ID均无锚点，不找祖先、不解析selector。pageUrl为浏览器完整地址，保留端口、query顺序和hash，拒绝含用户名密码的URL。URL最长4096字符、id最长256字符且无NUL/HTML空白；无法容纳则省略可选锚点。稳定性由应用负责，同ID的语义变化由用户关闭旧反馈，不做自动判定。

snapshot.feedbackAnchor冻结采集时身份，随材料和每条意见保留；提交从明确引用提取去重的pageAnchors。结构材料含其他节点不会增加锚点；截图角色为父级/页面也只描述原选中对象。没有选择的全页材料不生成锚点。旧记录不回填，不从JSON附件反向索引。

## 数据与调用

```mermaid
flowchart LR
  DOM[明确选中原生 DOM ID] --> Snapshot[冻结 snapshot.feedbackAnchor]
  Snapshot --> Comment[新意见 pageAnchors]
  Comment --> Annotation[Annotation metadata.feedbackService]
  Page[顶层完整 URL + 当前服务空间] --> Query[有界 page-feedback 查询]
  Annotation --> Query
  Query --> Match[当前 Document 唯一 ID 命中]
  Match --> Marker[状态圆标]
  Marker --> Reader[原意见 reader / 管理深链]
```

原生合同：[Context](../../packages/inspection-contracts/src/context/contract/schema.ts)、[portable Feedback](../../packages/api/src/feedback-service/schema.ts)。锚点是定位信息，不是新反馈实体/权威状态；提交、partial/unknown和恢复保持原合同。

查询只在已授权服务空间和配置目录，按确切URL+serverId+spaceId筛选含显式锚点的Annotation后限200条。files复用已观察元数据的SQL视图；SQLite在SELECT中使用参数化json_each条件，不修改数据库格式、不读附件。返回完整度，不宣称超限/无效/缺失记录的全集；逐条重读入选记录再核对服务归属和锚点，处理并发变化。不保证跨查询快照。

## 页面与生命周期

反馈编辑器底部操作区的「定位本页反馈」小按钮开启查询和观察。它不占顶部工具条，也没有状态筛选。仅显示状态为 `open` 的待处理意见，其余状态仍可在原反馈记录和管理页查看。按元素聚合，同一个圆标计数只包括待处理意见。单条意见直接打开详情，多条先列出待处理意见，从详情可返回原列表项。

详情复用公共 Dialog、状态徽标和反馈记录的列表样式。标题与状态、元素 ID、提交日期分层显示；正文保留换行，附件单独呈现；页脚打开对应的反馈管理页。正文和附件可在窄屏内部滚动，关闭详情返回圆标焦点。

该入口由[统一Studio](inspection-studio.md)提供。顶层 Document 的内嵌与浮动 Studio 都可使用已准入的反馈服务和当前空间；同一个 Document 后开启的定位会关闭先前的定位。内嵌圆标渲染在文档的页面标记层，避开宿主裁剪并保持在浮动工具控件下方。无Runtime插桩时仍借用原新建/记录按钮到同一反馈标题栏；连接配置收纳于标题图标，已确认成功的journal重载不渲染为待核对。验收覆盖完整写作面板和历史返回。

开启 → 读取 → 展示/部分/失败；换URL立即隐藏旧结果并取消请求，新的结果必须符合原URL与服务身份。服务/空间变化卸载旧投影。页面导航事件配合1秒导航检查；开启期间30秒刷新状态、窗口重新聚焦和本页保存后刷新。MutationObserver/ResizeObserver/scroll/resize合并到动画帧，只在DOM身份变化时重做ID对应。目标不可见/被删除不挂标；重复ID宁缺勿错。单独关反馈编辑区可以腾出页面查看圆标；关整个 Studio、收起工具条或再次切换按钮则关闭定位。选择目标期间暂停圆标。状态来自原Annotation，不以圆标作为第二个writer。

本地Workspace沿用既有精确URL作用域：SPA换页会暂停工具栏并撤回服务准入，用户重新连接后再开启本页反馈。圆标不绕过这个边界自动续用旧Client。公共Runtime则由原宿主的服务生命周期决定何时可重新读取。

当前支持HTML明确选择，以及React观察器/Runtime确认只有一个原生DOM根时的组件采集，共用公共Workspace展示。Runtime仅有组件句柄、多根或根列表不完整时没有DOM锚点，不把组件ID视为DOM ID；Canvas/iframe/shadow、历史回填和模糊定位未交付。
