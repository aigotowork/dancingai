# 分支与云端发布

日常从 `dev` 拉出工作分支，提交 PR 合入 `dev`。GitHub Actions 校验候选，`dev` 更新后部署到 [dev 工作台](https://dancingai-dev.aigotowork.work/ui/)；也可在 Actions 手动重跑 dev。工作台、浏览器插件 ZIP 和私有源码映射来自同一个候选。

发布生产时，先确认要发布的 **dev 提交**已经成功完成 dev 部署与线上验收，再开同仓库 `dev → main` 的 PR。等「Release branch」和「Validate Worker」通过后，使用 GitHub 的 **Create a merge commit** 保留分支历史。生产只由已合并的发布 PR 触发，基于该 PR 的 merge commit；直接推送与主工作流的手动运行不会触发生产。首次 PR close 事件未派发时，生产协调者可按[生产恢复操作单](../deploy/cloudflare/README.md#recover-a-missing-production-closed-event)使用独立恢复入口。生产发布后，下一批工作开始前从 main 快进 dev 以同步合并提交。回滚也先在 dev 验证，再通过同样的发布 PR。

每个开发 clone 启用本地防误推：

```sh
git config --local core.hooksPath .githooks
```

仓库管理员在 GitHub 中对 `main` 配置分支保护：要求通过 PR 合并、要求上述两个检查、规则同样适用于管理员，并禁止强推及删除。若当前私有仓库套餐禁用了 Branch protection 和 Rulesets，需要先开通支持私有仓库保护的套餐，再应用 [分支保护配置](../.github/main-protection.json)。在服务器规则启用前，本地 hook 和生产发布检查仍有效，但没有 hook 的客户端仍可能推送 main。保持仓库私有。
