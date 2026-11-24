/** @aiPurpose Keep original work and current authoring destinations explicit in the native recovery entry. */
export const recoveryHelp = `原工作只读恢复

选择本扩展原 capture-queue/v1、product-actions/v1，或完整关闭后的副本。
原请求、完整目标、派发与本地结果分别保留。没有回执不表示没有执行；这里不能重试、补写回执、清理队列或转投新项目。
原路径只说明历史身份，不会自动打开原 provider 或授予当前评审范围。

现在怎样继续工作

• 普通文件、dirty buffer、未命名文本：iComment → 添加评论。保存前固定选中文本与原 buffer，材料独立读取。
• Git 双侧 hunk：iComment → 打开 Git 比较 → 评论 Git 双侧与 hunk；保存的原材料支持双侧读取。
• 继续讨论：iComment → 打开意见与回复。终端可用 dancingai file edit RECORD --body-file BODY 或 dancingai file reply RECORD --body-file BODY。
• 评审成员：Workbench → 评审，或用 dancingai file review create ROUND、dancingai file review members ROUND --member RECORD、dancingai file review get ROUND。
• 固定分享：Workbench → 评审分享，或用 dancingai file share preview --review ROUND；固定后用 dancingai file share inspect FILE 核验。
• 处理与核对：Workbench → 处理与核对，或用 dancingai file handling observe RECORD --output BASIS 保存原依据。
• 已存历史：Workbench 历史入口使用原 source、project、kind、id、version；也可用 dancingai local --help 查阅终端的原历史读取与恢复命令。

当前文件操作显式选择 --workspace；离线核验固定分享只读取指定文件。
旧未执行或结果未知的操作，只能按原 key、requestSignature 和原 provider 的关闭副本核对。新工作不会恢复或替代它。
`;
