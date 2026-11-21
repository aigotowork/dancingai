/** Canonical user journeys consumed by both Playwright and the public scenario reader. */
export const scenarios = [
  {id: 'comment-roundtrip', title: '选取、评论与后台回复', goal: '围绕两个真实页面元素保存一条反馈，在后台阅读、回复并下载原材料。', preparation: '打开示例业务页；本次运行使用新的浏览器上下文和带 E2E 标记的反馈。', writes: '一次保存、一条后台回复；不会在结果未知时自动重试。', steps: [
    {id: 'select', title: '选择页面元素', action: '选择“团队项目”，再选择“创建项目”标题。', expected: '退出选取，正文包含两个对象引用，原对象仍可辨认。'},
    {id: 'compose', title: '填写意见与材料', action: '填写测试意见和标题，上传本次运行生成的文本材料。', expected: '两个引用、正文、标题和原文件同时保留。'},
    {id: 'save', title: '发送反馈', action: '在精简小面板点击“发送反馈”；已连接的唯一反馈空间直接接收。', expected: '明确显示反馈已保存，并提供同一条反馈的管理链接。'},
    {id: 'manage', title: '后台阅读原反馈', action: '通过保存结果打开后台原记录。', expected: '后台显示相同标题、意见、两个对象引用与附件。'},
    {id: 'reply', title: '回复并刷新', action: '填写回复，保存一次，再刷新原反馈。', expected: '刷新后回复仍存在，不重复创建原反馈或回复。'},
    {id: 'material', title: '下载与独立读回', action: '读取并下载原材料，用公开 SDK 读取相同反馈 ID。', expected: '下载字节与上传一致；SDK 返回同一正文和唯一回复。'}
  ]},
  {id: 'desktop-state', title: '桌面选取、退出与模式切换', goal: '操作工具不会误进入选取、遗留轮廓或丢失草稿。', preparation: '1440 × 1000，新的浏览器上下文。', writes: '不提交服务数据。', steps: [
    {id: 'cancel', title: '立即取消选取', action: '填写草稿，启动选取后立刻按 Esc。', expected: '选取停止，原草稿仍可编辑，业务页面可操作。'},
    {id: 'reopen', title: '关闭与重开', action: '取消评论，收起工具，再打开。', expected: '恢复同一草稿，不自动重新进入选取。'},
    {id: 'compact', title: '紧凑与展开', action: '进入标准模式，打开 HTML 检查，收起、选取、取消，再展开。', expected: '控件可点击且不重叠；退出后不显示选取状态。'},
    {id: 'lightweight', title: '返回精简模式', action: '切回精简模式，通过标题栏移动评论。', expected: '原正文保留；隐藏的检查面板停止绘制；标题栏内关闭按钮仍可操作。'},
    {id:'local-save',title:'断开后保存本地',action:'从小面板断开服务，点击“保存到本地”，重开已有想法。',expected:'同一正文保留在本地列表；不创建后台反馈。'}
  ]},
  {id: 'mobile-state', title: '窄屏评论与对象资料', goal: '390px 窄屏里仍能选取、切换、关闭并继续填写意见。', preparation: '390 × 844 浏览器视口；不代表真机软键盘测试。', writes: '不提交服务数据。', steps: [
    {id: 'select', title: '选取并填写', action: '选取“创建项目”标题，在精简评论框填写意见。', expected: '对象引用与评论同时可见，标题栏和关闭入口在视口内。'},
    {id: 'details', title: '检查对象与取消', action: '切到标准模式，打开 HTML 资料，收起并展开，启动选择后按 Esc。', expected: '窄屏控件可用，资料与选取状态一致。'},
    {id: 'restore', title: '返回并重开', action: '回到精简模式，关闭评论并重开工具。', expected: '原正文、对象引用保留，不重新进入选取。'}
  ]}
];
