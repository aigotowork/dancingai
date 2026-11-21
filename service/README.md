# Central service composition

This directory selects the same public API, native authentication, Feedback/Context and version-matched Workbench used by root development. It owns deployment configuration and administration. Build ownership is in the root workspace.

```sh
pnpm install --frozen-lockfile
pnpm build:deploy
pnpm pack:all
pnpm service:prepare /absolute/new-candidate
cd /absolute/new-candidate
npm ci --ignore-scripts --no-audit --no-fund
npm rebuild better-sqlite3
node scripts/check-package.mjs
# Or build the Linux candidate from this prepared directory:
docker build -t dancingai-service:candidate .
```

Preparation refuses an existing directory, stages only the API's public package dependency closure plus xschema, and generates an actual portable npm lock. Source workspaces and sibling installations are not copied. Workbench assets come from `@dancingai/api/workbench/assets` inside the same API tarball. Do not pass a separate Workbench build.

The source Dockerfile, Compose file and build context rules live in [deploy/docker](../deploy/docker/README.md); preparation still places them at the candidate root. The central runner keeps Feedback records in the project's SQLite database and writes new attachment and Context bytes to its private data volume. See [data paths and backup](docs/local.md#data-paths-and-backup).

The production profile explicitly overrides `better-sqlite3` to **13.0.3**, independently of the root development lock's **12.4.1**. Docker compiles the addon under Linux Node24 before copying dependencies into the unprivileged runtime image. `scripts/check-package.mjs` verifies the lock, real native query and public Workbench accessor. The prepared candidate owns its generated package.json and package-lock.json; obsolete checked-in profile copies were removed to avoid a second install entry. Re-prepare after rebuilding/packing a changed source graph. Preparation does not publish or deploy.

For a new instance, start with [the project configuration example](projects.example.json) and follow [managed project administration](docs/projects.md). An independent deployment uses one Workbench at `/ui/` and one Feedback/Context endpoint at `/projects/<projectId>/` for each configured project. Native Inspection is optional and uses its own project credentials. Operator secrets, project credentials, databases and backups stay outside the build context.

Root `pnpm dev` now starts only Reading Room with its embedded public local service on port 5432. Page, API, Runtime and management UI share the original listener (`/dancingai/`, `/dancingai/ui/`); `DANCINGAI_DEV_HOST` selects a concrete private-network host. It no longer starts this independent service or the HMR Workbench. See [development](../.docs/development.md). Existing `.local/lan-http` and private receipts remain on disk. Independent service deployment and authenticated administration continue through this directory's production recipes.

If Docker Hub is unreachable, the tested image mirror can be selected explicitly: `docker build --build-arg NODE_IMAGE=docker.m.daocloud.io/library/node:24.21.0-bookworm-slim -t dancingai-service:candidate .`. It preserves the selected Node version; no older local image is substituted.
