# Development inspection

The host retains target registration, explicit component reads, saved Issues, audit, overlay and temporary screenshots. [Connection profiles](authenticated-connections.md) describes independent authenticated operator approval.

Select **Development inspection**, configure the local `/client` endpoint, discover the development page, then **Register and read**. A same-origin navigation may follow its registered tab under the selected policy; pinning requires explicit rebind after replacement. A worker restart clears the volatile registry. No connection/recovery notification automatically replays a business operation.

Component and Issue reads are bounded to 50 roots/children and 20 records per request. Captured Issue state is saved evidence; live state is read only on explicit request. Unknown Issue creation offers read-only reconciliation rather than another create. Screenshot capture separately requires the selected target to be active in its window and native action permission. It is temporary, bounded to 2,000,000 decoded bytes and cleared on target/operation change.

The common browser host's generic feedback tab stores ordinary Feedback Annotations. Inspection Issues remain inspection facts; importing them uses the page-review workflow contract.

## 整页发现与复查

已接入 Runtime 的页面在“更多检查工具”中选择“保留整页检查”。选择 SEO、结构或最佳实践发现后，“将所选页面发现保存为问题”明确调用原 canonical promotion；页面或 selector 来源不伪造 React 组件。成功后“打开原问题”使用实际返回的 Issue ID。Issue 的 `auditSource` 保留原 run/finding/rule 和比较准则，历史读取仍由现有 Inspection/retained API 提供。

“按基线准则新检查”产生不同 request/run，固定基线并分别显示仍失败、新增、不再观察到、不可比或不可用。最后一次观察缺失不会自动关闭 Issue，也不表示 Feedback 人工验收。同项目/URL/规则/视口和同 installation Document/组件定义代数（definitionGeneration）才可比；registryGeneration 只描述本次采集 freshness，普通 DOM 更新允许变化。新 session 本身不否定可比性，跨 Document 没有可信构建连续身份时显示不可比。截断、限制和过期保持可见。

本地旧“运行页面检查”仍是仅预览，无 Runtime 的页面不能借它获得保存权限。保留源是 Runtime 有界缓存；Worker 重启或页面替换撤销操作权限，未知提升不重放。实际场景入口为 `test/page-audit-browser.mjs`，必须指定独立候选与新的 `BROWSER_PAGE_AUDIT_EVIDENCE` 目录；不覆盖既有证据。
