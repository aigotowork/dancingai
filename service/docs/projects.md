# Manage independent projects

Copy [projects.example.json](../projects.example.json) to a private input file and set the public HTTPS origin. Include `basePath` (for example `/dancingai/`) when mounting below the origin. For local standalone testing, use `http://127.0.0.1:8822` and `INSPECTION_CENTRAL_HOST=127.0.0.1`.

Each project has an immutable lowercase `id`, `name`, optional `status` (`active` or `disabled`), and optional `allowedOrigins` containing exact page origins. `credentials.manage` names the project token. Generate one random secret per project with `openssl rand -hex 32`. Use environment injection or a mode `0600` `/private/project-secrets.json` object keyed by these names. Do not put secret values in the project manifest or browser assets.

With the service stopped, apply the manifest and then start the service:

```sh
node run.mjs configure-projects /private/projects.input.json
node run.mjs serve
```

In Compose, run the first command with the service's private and data mounts. In manifest mode, open `/ui/` and connect with a project ID and its manage token. For an account-managed instance, sign in and select a project; follow the [closed copy rehearsal](local.md#rehearse-account-adoption) before first importing a v5 manifest. Both modes use the same `/projects/<id>/` addresses and project credentials for Page, CLI and SDK. There is no public project listing or server-wide credential.

New account sign-ins last 90 days by default. Existing sessions keep the expiry set at sign-in; sign in again for the new duration. Signing out revokes the current session, and changing or resetting a password revokes all sessions for that account. The feedback toolbar also remembers an account-managed project connection for 30 days using a revocable browser grant.

In manifest mode, update the manifest and rerun `configure-projects` before restart; rotate credentials by replacing the named secrets. In account mode, the account registry owns these changes; editing the old manifest does not modify an imported project. The actor and project IDs stay stable, so the original actor can still look up its requests. Disabled projects retain their private data. Back up the matching account database, project data and configuration with the service stopped.

Feedback and Context do not require a Native project. To opt in before account import, use `init`, `migrate` and `bootstrap` with the Native bootstrap recipe and add the issued `projectId` to the project manifest with `inspection: true`. Give the Native project the exact client and page origins it needs. Use the separate Native credential and project-scoped ticket, `/runtime` and `/client` paths. If using a custom `basePath`, configure it before issuing developer connection files. Source Map publication uses the same project token. Neither grants Native access.

After account import, stop the service and all writers before registering a newly bootstrapped Native project. Write a single project manifest entry with the issued `projectId` as `id`, set `inspection: true` and reference its distinct project secrets. Run `node run.mjs register-native-project /private/project.input.json` with the same data and private mounts, then restart the service. An existing account project cannot be replaced by this command.

The independent service uses project addresses and the v5 contract directly. An account import preserves v5 data; it does not migrate earlier protocols or add route redirects. Vite embedding remains a separate local entry and requires no registration or token.

协议 v5 保留项目 URL。启用账户可接收原 v5 项目，保留数据和回执。托管项目停用时关闭整个项目；Native Inspection 自身停用只影响该子能力，其他 Feedback 和 Context 路径按项目原有权限工作。

When upgrading the account schema, the existing project verifier and data remain in place. Browser sessions and sealed tokens created by earlier versions are removed. Reconnect with the project token, or rotate it in Workbench if the original is unavailable.
