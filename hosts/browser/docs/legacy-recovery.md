# 旧资料与原操作核对

当前源码构建统一采用目录原生反馈，默认 `build` 仍输出 `dist`，显式 `build:v2` 输出 `dist`。从设置选择「旧资料与原操作核对」打开扩展自身的 `file-feedback/legacy-recovery/index.html`。页面只读原扩展 origin 下的 `harness-browser-capture-v1`，不创建新数据库、不删除记录、不采集新页面、不发送旧命令。

原记录显示原正文、profile/API origin、provider/store、Project、完整 Actor、mutation key、捕获事实和本地 delivery 状态。原附件在显式阅读时返回有限字节；缺少图片保持缺口。不同安装 ID/profile 的 IndexedDB 仍在原处，空列表不证明旧操作未执行。

Worker 使用 Capture 的 `openBrowserIntentHistory`，缺库及并发删除后的创建事务都会中止；不调用旧可写 store opener，不请求 storage.persist。原 intent 事实和字节与 producer 共享纯校验。其他 action reference 只保留引用，缺原 Product plan/signature 时不能推断执行结果；其完整只读核对由原 Native/Product 恢复入口负责。

要核对旧未决结果，先由本机 host 明确授权原资料副本和当前扩展 Origin，使用 [`createBrowserRecoveryBinding`](../../api/docs/page-review-current.md)。它借用独立 `@dancingai/feedback/history-reading/node` reader，不开启旧 provider。输入服务地址后，只有完整原 profile+target 匹配的已配置源才能绑定；新目录 grant、相似正文或同名 Actor 均不能替代原权限。

「按原身份核对回执」读取原完整 key；结果缺失仍是 unknown。取得原回执后可「阅读原已保存意见与材料」，沿原 Annotation 版本和 evidence ref 读取。回执观察与原 IDB 状态分别呈现，读到回执也不会重写、清除旧 unknown。只读页没有重新提交按钮。

Worker 重启只恢复读取能力；current 的 root/Document/capture 权威全部重新准入。`harness.file-draft`、`harness.file-mutation`、`harness.file-parked`、`harness.file-feature-attempt` 属当前功能，本页不读写这些 key。

原 Native profile 由 Native owner 独立承接，固定 release 不因源码改接而被修改。旧 capture 内容脚本、截图呈现和相关纯 helper 仍被 current 文件捕获复用，不能整目录归档。

真实验收和限制归 [Browser retirement Task](../../../products/.controller/inspection-feedback-experience/tasks/browser-retirement.md)，其 evidence 包含实际 native action/Document、current 文件效果、原 IDB/history read、Worker 停止/重启及每个临时资源的清理。安装中的用户 profile 没有被改动。
