# 共同命令宿主

`@dancingai/cli` 是 `dancingai` 与 `dancingai service` 共用的命令实现。它消费 Foundation 从真实 oRPC/Zod router 派生的 descriptors，生成命令树、字段选项、位置参数和帮助，按 descriptor.path 调用注入的官方 Client。包中没有 API、Provider、存储或 HTTP 路由依赖；入口装配 `@dancingai/api/sdk/node.openApiClient`。

本包发布 `.mjs` 与 `.d.mts`，无需构建。`./current-files` 是浏览器可用的读取命令 recipe，CLI、Editor 与页面直接消费 `@dancingai/cli/current-files`。

```sh
dancingai catalog
dancingai --origin https://central.example feedback list
dancingai --origin https://central.example --project PROJECT feedback records read --address notes/note.md
dancingai service --origin https://central.example --project PROJECT feedback records read --address notes/note.md
```

`catalog` 输出操作身份、Client path、命令、输入/结果 JSON Schema、权限提示与参数元信息。帮助与 catalog 不读取配置、输入、stdin 或创建连接。字段由 schema 投影为 `--kebab-case`；对象/数组字段接受 JSON，整数与布尔选项保留原类型。与宿主选项冲突的业务字段使用 `--arg-NAME`。`--input JSON|@FILE|-` 接受一个 JSON 对象，上限 20 MiB；位置参数或字段选项与 JSON 同字段冲突时拒绝。

Inspection 的 `cli.inputField:params` 元信息保留原来的扁平 JSON 文件，例如 `{operationId,discoveryRevision,args,confirmed}`，并形成原生 `{sessionId,params}`。显式 envelope 也可使用；冲突值拒绝。字面量包含点的 wire key 按完整 Client 属性访问。

## 本地与远端

`--connection local|remote` / `DANCINGAI_CONNECTION` 选择调用方式。`--connection-config FILE` / `DANCINGAI_CONNECTION_CONFIG` 读取 API 公共配置，兼容 `@FILE`；相对路径从当前目录解析。凭据来自 `DANCINGAI_TOKEN` 与独立的 `DANCINGAI_NATIVE_TOKEN`，或通过 `--token-env` / `--native-token-env` 选择变量。远端配置可用 `tokenEnv` 指定 Feedback 变量，显式 `--token-env` 优先。

本地配置示例：

```json
{
  "mode": "in-process",
  "feedback": {"cwd":"/work/review","workspaceRoot":"/work/review","configFile":false,"storage":{"kind":"files"}},
  "portable": {
    "server":{"id":"local-review","name":"Local review"},
    "space":{"id":"review","name":"Review","directory":"."},
    "actor":{"id":"reviewer"}
  }
}
```

```sh
dancingai --connection local --connection-config @connection.json feedback list
dancingai --connection local --connection-config @connection.json feedback records read --address notes/note.md
```

`portable` 用于原 space/request 语义命令；完整原生 `feedback records/...` 不需要它。Context 复用同一个 Feedback Provider；实时 Inspection 需要调用方显式注入活跃 request port，纯 JSON 本地配置没有该能力时明确报告不可用。

远端可给 `--project` / `DANCINGAI_PROJECT`、`--space`、`--client-origin`。API Client 负责准入以及从真实 discovery 唯一匹配 space/project；歧义拒绝。宿主借用 `connection.prepareInput(path,input)`，不复制作用域选择规则。

非根挂载使用 `--endpoint` / `DANCINGAI_ENDPOINT`，例如 `https://central.example/team/tools/inspect/`；`--origin` 仍明确选择根挂载。地址来源从高到低为地址参数、`--connection-config` 选择的文件、地址环境变量、`DANCINGAI_CONNECTION_CONFIG` 选择的文件。较高层替换整个 endpoint/origin 选择，同层两者同时出现会拒绝。项目 ID 按相同来源次序选择。连接配置中的 `endpoint` 交给原 API parser 校验，不自行拼接 API 路由。

每个命令只调用一次，最后等待 `close()`。领域 refused、partial、unknown 结果原样输出；输出 JSON 不代表业务写入成功。解析或调用异常由入口报告非零退出码；关闭失败为 3 并保留已经取得的结果。没有自动重试。

有限命令继续输出一次 JSON 结果。`@dancingai/cli/watch` 的 `currentWatchCommand(commands,{loadWatch})` 从真实 `portable.feedback.observeCurrent` 描述增加显式 `feedback watch`，由可执行宿主注入公共 SDK loop 和进程 signal。它保留每页原身份/coverage，等待 stdout 写回调后才读取下一页；stderr 承载 reset/读取诊断。共享包本身不注册进程 signal 或打开 API/Provider。可靠持久接收由显式 receiver 负责。

`dancingai file` 保留正文/文件输入、文本展示、退出码与多步骤效果适配，全部业务调用通过同一 API Client；[现行语法](../../../hosts/cli/docs/current-files.md)。历史 reader、Packet 导出、固定 share HTML/asset 和 Sources 只读预览保持独立分组。

## 验证交接

`test/command.test.mjs` 覆盖输入投影、冲突、离线帮助、唯一调用与关闭结果；`test/reading-recipe.test.mjs` 覆盖远端 recipe。真实 local/HTTP 同命令往返位于 `../remote-cli/test/contract-access.test.mjs`。测试由最终验证专员执行；实施记录及未决项见 [CLI Task](../../products/.controller/inspection-contract-upgrade/tasks/cli.md)。
