# Feedback Native host

本应用通过明确配置的 Chrome native port 提供当前文件反馈，以及独立原意图只读核对。默认 `/stdio` 与 `/current/stdio` 直接使用准确现有目录，不需要旧 Project、Actor 或 journal。`/recovery/stdio` 只读取明确选择的原关闭副本，保留完整原目标。

- [当前目录会话](docs/current-native-session.md)：保存、读取、资源与原未知结果读回。
- [原操作核对](docs/original-recovery.md)：recovery v2 配置、原引用和历史 receipt，独立于旧可写应用。
- [浏览器公共入口](src/index.ts)：`createBrowserFileHostPort`、`createBrowserRecoveryPort` 及类型。
- [Node 公共入口](src/native/index.ts)：framing、当前文件与只读恢复组合，导入不打开资源。

```sh
pnpm build:hosts feedback-native
node hosts/browser/scripts/build-feedback-host.mjs /absolute/new-native-profile --native-current
pnpm --dir hosts/feedback-native test
```

从仓库根运行，先按[维护地图](../../.docs/maintenance.md#命令与验证边界)准备公共包。普通 recovery 测试复制已冻结的真实原 producer 样本，校验 SHA、原目标、字节、核对结果和只读闭包，不启动旧 writer。实际进程与隔离 MV3 验证脚本位于 `test/current` 和 `test/recovery`；组装见[独立 profile 构建](../browser/docs/feedback-host-build.md)。

固定 native host name、extension ID 与有限传输保持原身份。源代码不再导出旧 Project 写 host，也不接受旧配置作隐式 current 初始化。历史固定发行及其旧协议证据保持原范围。构建、直接 Node stdio 启动或测试 adapter 都不表示 Chrome native host 已安装或 lookup 已通过。
