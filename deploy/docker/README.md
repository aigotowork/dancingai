# Docker central service

Build the service and its matching Workbench from the repository root with Node 24.21+ and pnpm 10.33.0:

```sh
pnpm install --frozen-lockfile
pnpm build:deploy
pnpm pack:all
pnpm service:prepare /absolute/new-candidate
```

The new candidate contains the Dockerfile, Compose file, production lock and Node service. Build from that directory, which must not already exist when you run `service:prepare`.

The Compose recipe uses HTTP port 8822, a named volume at `/data` and a private bind mount at `/private`. Start this binary upload release in a new Compose project with an empty data volume and a fresh private directory. Keep previous installations, their image, volume and private configuration intact. For new projects, keep the bytes directory and matching SQLite database together.

```sh
cd /absolute/new-candidate
install -d -m 0700 private
install -m 0600 projects.example.json private/projects.input.json
```

Set the public origin, project IDs, allowed browser origins, and secret names in `private/projects.input.json`. Put the values of the named secrets in `private/project-secrets.json` (mode `0600`). The runtime container uses UID 1000; it needs access to the private directory and write access when running administration commands. For an HTTPS installation set the origin to the external HTTPS URL and configure the reverse proxy or Tunnel to preserve the public Host header. For local HTTP on Linux, set `publicOrigin` to `http://127.0.0.1:8822` and add `-f compose.yaml -f compose.loopback.yaml` to each Compose invocation. The override uses host networking and binds Node directly to loopback on port 8822.

```sh
export SERVER_IMAGE=dancingai-service:v5
docker compose -p dancingai-v5 build server
docker compose -p dancingai-v5 run --rm --no-deps server configure-projects /private/projects.input.json
docker compose -p dancingai-v5 up -d --no-build --wait
docker compose -p dancingai-v5 ps
```

Open `/ui/` on the configured origin, enter the project ID and manage credential, and submit and read a test attachment. Use the project endpoint at `/projects/<id>/` for Page and the SDK. Native Inspection is optional and needs [its own bootstrap and credentials](../../service/docs/projects.md#manage-independent-projects). Follow the [service runbook](../../service/docs/local.md) for administration and stopped backups.

To verify a prepared candidate on a local Docker Engine:

```sh
node deploy/docker/verify.mjs /absolute/new-candidate
# Optional mirror of the same version when Docker Hub is unavailable:
node deploy/docker/verify.mjs /absolute/new-candidate docker.m.daocloud.io/library/node:24.21.0-bookworm-slim
```

The check builds the image and uses a unique Compose project, an empty volume, disposable private configuration and a loopback-only port. It verifies project and Native access, binary bytes and original request/Map readback across account adoption, credential cleanup, rotation and rollback from a stopped copy. It sends the expected public HTTPS Host and Origin over the local HTTP listener, without a Tunnel or external TLS. Run it on the local Docker host as UID 1000, which owns the temporary private bind mount and is also the image's runtime UID.
