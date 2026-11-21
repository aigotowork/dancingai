# Manage independent projects

Copy [projects.example.json](../projects.example.json) to a private input file and set the public HTTPS origin. Include `basePath` (for example `/dancingai/`) when mounting below the origin. For local standalone testing, use `http://127.0.0.1:8822` and `INSPECTION_CENTRAL_HOST=127.0.0.1`.

Each project has an immutable lowercase `id`, `name`, optional `status` (`active` or `disabled`), and optional `allowedOrigins` containing exact page origins. `credentials.submit`, `credentials.manage`, and the optional `credentials.publish` name distinct secrets. Generate one random secret per role, such as with `openssl rand -hex 32`. Use environment injection or a mode `0600` `/private/project-secrets.json` object keyed by these names. Do not put secret values in the project manifest or browser assets.

With the service stopped, apply the manifest and then start the service:

```sh
node run.mjs configure-projects /private/projects.input.json
node run.mjs serve
```

In Compose, run the first command with the service's private and data mounts. Open `/ui/`, enter a project ID and its manage token, then add and switch between projects in the same window. Share the exact `/projects/<id>/` endpoint and submit credential independently with Page clients; the connection dialog accepts the token at runtime. CLI and SDK use the same endpoint with a bearer from a private environment variable. There is no public project listing or server-wide credential.

To change a name, origins or status, update the manifest and rerun `configure-projects` before restart. To rotate credentials, replace the named secrets and restart. The actor and project IDs stay stable, so the original actor can still look up its requests. Disabled projects retain their private data. Back up the `projects/` directory and manifest with the service stopped; keep the secrets in the private credential backup separately.

Feedback and Context do not require a native project. To opt in to Native Inspection on Docker, use `init`, `migrate` and `bootstrap` with the native bootstrap recipe and add the issued `projectId` to the project manifest with `inspection: true`. Give the native project the exact client and page origins it needs. Use the separate native credential and project-scoped ticket, `/runtime` and `/client` paths. If using a custom `basePath`, configure it before issuing developer connection files. Source map publication uses the project's separate `publish` credential with the same project endpoint.

The independent service uses the project addresses and v5 contract directly. Start with a new data volume; there are no old route redirects or historical data migration. Vite embedding remains a separate local entry and requires no registration or token.

协议 v5 保留项目 URL。独立服务、嵌入服务与客户端应使用同一版协议，并在新数据实例上启用；既有数据和回执不迁移。私有项目清单的状态控制整个托管项目。Native Inspection 的状态只影响该子能力，其他 Feedback 和 Context 路径按项目原有权限工作。
