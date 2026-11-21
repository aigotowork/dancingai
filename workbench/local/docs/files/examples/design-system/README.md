# 独立组件展示

`controls.preview.tsx` 与 `workspace-scenes.tsx` 中的 `CommentWorkspaceScene` 是普通 React 组件，直接消费生产设计系统；展示输入无 Feedback provider 或保存效果。当前文件评论组件保留正文、附件、列表、pending/unknown/conflict/partial 等有限呈现。

原运行阅读场景及依赖旧预览协议的检查已退役到 `.archived/journey-retirement/`。现有 `evidence/` 保留其原版本边界，不是当前启动命令。后续预览集成采用 Storybook 定义与体系；本任务没有新建预览框架或宣称已完成 Storybook 接入。
