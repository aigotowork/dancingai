# 原 buffer 与 Git 双侧反馈

在受信任的本机 Code 窗口内，选择文字后执行“添加评论”，或对文件执行“评论整个文件”。独立保存会保留动作开始时的完整 buffer、版本、dirty 状态与选区；不保存或改写源文件。Markdown 默认独立保存沿原 Comments 流程；选择“文件内”仍走原 buffer 编辑合同。

未保存文档可以直接评论。先选择评审目录（单工作区默认该目录），原文保存为 Resource，意见以该 Resource 为目标。Untitled URI 只是当次来源描述；没有文件路径、不会执行 Save As，也不把同名后续 Untitled 当成原文。用“查看全部意见”再次打开，执行“查看保存的原材料”读原文。

## Git

1. 运行 `iComment: 打开 Git 比较`，选择实际工作区仓库根，分别指定旧侧/新侧的 commit 引用、index 或 working-tree 及仓库相对路径。明确确认两条路径代表同一预期资源；允许已确认的改名路径。
2. 在该比较内运行 `iComment: 评论 Git 双侧与 hunk`，明确选择旧/新侧和有文字的 hunk。任意外部 diff 不被推断为该比较，纯新增/删除的空侧不可选择。
3. 在原生 Comments 写正文并保存。两侧原文分别成为标准 Resource，来源包含独立 commit/blob/fingerprint、side、原 hunk 与双方行范围。commit 引用在打开时解析；index/working-tree 不冒充不可变提交，两侧顺序观察也不冒充原子快照。
4. 重新打开意见后，用 `iComment: 查看保存的 Git 双侧` 打开只读原材料 diff，或“查看保存的原材料”分别查看原文。读取只用保存字节与完整性检查，不重新执行 Git。来源详情随材料选择项提供，可在原 Resource 文件/CLI 中完整读取。

当前目标与原材料分开：file target 是当前候选路径，唯一 exact/context 匹配才定位；未找到/多处匹配显示保留引用，不跳到同侧或另一侧的猜测行。原 Git 旧侧和当前内容不同是正常情况。源移动或消失仍可查看材料；文件重命名不隐式改变身份。

## 保存和恢复

每个 buffer 最大 1 MiB，Git 双侧遵守 Capture 的合计 1 MiB 原预算。原材料按顺序导入，再创建意见，这些是分开的文件效果。成功导入地址保留在原草稿；后续已知正文失败可以明确重试正文，不重复导入。材料 partial/unknown 或 IPC 回复丢失会保留步骤/原范围并停止，禁止重发；先读取对应文件核对。未知 draft 的拒绝和原地址只在原窗口寿命内保存，不建立另一个持久队列。正文以只读评论保持可见，可用“复制原草稿与保存结果”保存正文、原范围、已知材料步骤供人工核对；复制不授权重放。原历史私有队列和恢复命令保持原样，由历史承接 Task 负责。

其它宿主通过公共 `resources(owner)` / `readResource(resource,{owner})` 读同一材料。CLI 用 `file get RECORD` 读意见、`file materials RECORD` 看关联、`file resource get RESOURCE` 看来源/完整性，再以 `file resource export RESOURCE --output NEW_FILE` 导出原字节，均传同一 `--workspace`。不用创建旧 Project/Actor。

实现与实际证据归 [本次 Task](../../../products/.controller/inspection-feedback-experience/tasks/editor-adoption.md)。开发验证只使用 disposable profile；没有安装或更换用户扩展。
