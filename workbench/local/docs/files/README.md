# 文件来源与导航

原 Governance Workbench 已合并为[根工作台](../../../README.md)的文件功能，不再独立安装或启动。使用根 `pnpm workbench --config FILE`，配置 `version:1` 与明确的 `sources`。原 source id 和 `#workbench/v1/` 深链保持可读；目录更换应使用新的 id。

实现位于 `local/ui/src/files`。保留正文、回复、附件、目录/子树/目标查询、返回焦点与滚动、原草稿和未知结果；来源撤回会使旧 grant 失效。Journey/JourneyX 不恢复。当前真实 provider 与浏览器验收见 `local/test/source-profile.test.mjs`。
