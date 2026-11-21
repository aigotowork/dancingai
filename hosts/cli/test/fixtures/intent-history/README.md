# 原 CLI 意图的闭合样本

`retained/` 是一次真实公共 producer 执行后的原字节，不是手工构造的持久格式。Node24.21.0 下使用 Feedback application/journal、SQLite/filesystem provider、Capture delivery SQLite、Sources JSON prepare/apply 生成四组有界资料；完整来源观察、原路径和生成时间在 `retained/observations.json` / `manifest.json`，223个文件SHA-256在manifest。producer recipe由归档owner维护，正常测试不导入或运行它。

原 source root 明确为 `/`（生成过程只访问自有临时文件），原 backend/dataDir/full Actor/key/plan/sidecar保持原样。原临时provider路径已删除。测试只能把资料复制到新的临时目录，通过 `--history-source` 选闭合副本；不能更改原plan/location/config冒充新的原操作目标。Capture SQLite副本和Sources JSON批次使用各自的公共reader。

`integration/intent-history.test.mjs` 先校验完整文件清单与SHA，再复制测试。它验证原unknown/dispatched与历史recorded收据分列、精确head/version、分页、Packet导出/核验、错完整Actor、预算、缺文件、WAL/lock/损坏字节拒绝及原文件hash不变。所有反例只写临时副本。正常测试不加载旧application/provider/journal；当前批量导入测试是独立的新服务消费。

这些是受控合成样本，不代表用户历史资料或任意存储代次都可读取。不要刷新样本、重签plan或在日常测试中恢复producer来掩盖reader差异。

原生成器已作为[历史源码快照](.archive/producer.mjs)归档，SHA与原样本的manifest记录保持。manifest中的原路径是生成时的身份，不改写为当前归档位置；该快照不作为可运行脚本。
