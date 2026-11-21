# xschema 私有供应包

`icomment-xschema-0.1.0.tgz` 是本仓消费的裁剪供应物，保留 Feedback/VSCode 所用的 schema、查询、Context、诊断、读写与 Node CLI；不是上游原包的逐字副本。没有修改兄弟源码，没有公开发布或新增许可证。

来源：独立维护的 `../xschema/capabilities/xschema`，原 owner 构建后 `npm pack --ignore-scripts` 的 `@icomment/xschema@0.1.0`。原归档 SHA-256：`f2ea407565688c7fe27f9206bb7235f9d76ac4e2a87d6485d8e288eb60927d57`。

本仓裁剪：删除 `./mcp` export、`dist/hosts/mcp`、Node CLI 的 MCP 命令、MCP schema 元数据/专属投影与文档、内嵌旧命令的 standalone 可执行文件，以及两个 `@modelcontextprotocol/*` 直接依赖。保留普通 HTTP/Node 服务；可选 HTTP adapter 不再默认挂载 `/mcp`。原 manifest 的上游 build/prepack 脚本不随二进制供应物分发。内部 bundled service-contract 同步去掉专属 MCP 投影，保留 CLI。

当前归档 SHA-256：`33936b218d1b3a55fd4d71c8bfd5867ded84bcd4a44e507c238a1e55d56a5cdd`。根锁记录新 npm integrity；根安装、tarball 和服务候选都直接消费此包，无二次 override。更新供应物时重新核实实际消费者、裁剪及包外安装，不能把新字节冒充历史 fixture。

上游 manifest 为 `private: true`，没有许可授权；保留其原 bundled license 文件。来源摘要用于追溯，不要求永久保存未使用的旧产品文档或旧可执行文件。
