# 当前检查

从仓库根运行 `pnpm check:workbench`：

- `default-process.test.mjs`：惰性导入、实际启动配置、原历史/未知操作、进程关闭与重启。
- `focused.test.mjs`：同源 current/history、精确 Packet/条目/版本和原证据字节、共享 API binding 与实际浏览器评审提交。
- `source-profile.test.mjs`：合并后的多来源配置、默认只读、正文/回复/附件、撤权、精确深链、切换返回与刷新。
- `source-files.test.mjs`：本机 Source 的原版本条件保存、冲突重读（失败和切换后迟到响应）、丢回包后的原 ID 核对及真实文件字节。
- `files/*.test.mjs`：来源模型、地址、导航、迟到读和恢复状态。
- `ui/src` 当前边界检查：浏览器依赖闭包、历史 locator、生产预览隔离。

设置 `FOCUSED_BROWSER_EVIDENCE=/absolute/owned-output` 和 `CHROME_BIN=/absolute/chrome` 执行实际浏览器分支；使用临时目录和固定 fixture 的关闭副本，绝不复用用户数据。

`fixtures/original-focused`、`closed-fixture.mjs` 与 `deny-legacy.mjs` 保留原始固定字节和禁止旧可写运行时的边界。`.archive` 中的旧实现/生产者脚本只作为历史证据，不作为当前通过项。
