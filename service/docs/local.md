# Run the Docker project service locally

Prepare a public package candidate as described in the [service README](../README.md). Run it on Node 24.21 or use its Docker image. For Docker, the service listens on container port 8822; bind the host port to loopback by default. The user's HTTPS Tunnel supplies the exact public origin for clients and page origins.

Copy [projects.example.json](../projects.example.json) to a private file and choose the origin and project IDs. Create one distinct random secret for each configured `submit`, `manage` and optional `publish` role, then save their names and values in `/private/project-secrets.json` with mode `0600`. Keep secret values out of the project manifest and Compose environment. For local HTTP, set `INSPECTION_CENTRAL_HOST=127.0.0.1` and use an origin such as `http://127.0.0.1:8822`.

With a fresh isolated data directory and the service stopped, configure the project manifest and start the candidate:

```sh
node run.mjs configure-projects /private/projects.input.json
node run.mjs serve
```

The global Workbench is at `/ui/`; each project's Workbench and service endpoint are rooted at `/projects/<projectId>/`. The runner opens only configured projects. It creates per-project SQLite databases and filesystem byte stores below `/data/projects/<projectId>/`; Native Inspection is optional and uses separate operator/client credentials. Follow [managed project administration](projects.md) for exact configuration, authorization and rotation rules.

`node run.mjs smoke` runs the disposable managed-project product scenario. It requires an available loopback port 8822; it does not read or change the configured private instance.

## Data paths and backup

Under the data root (`/data` in Docker), each project stores Feedback in `projects/<projectId>/feedback.sqlite`, original attachments and Context bytes as immutable entries in `projects/<projectId>/bytes/`, and its empty inspection workspace beside them. Native Inspection service state, when configured, remains in `service.sqlite` with its existing `private-assets/` store. Private source-build artifacts remain under `source-builds/`. Use a private local filesystem that supports hard links and file/directory sync.

SQLite remains the authority for records and native workflows. Clients upload attachment and Context image originals as binary and submit resource references. Start this release with an empty data volume and a fresh private directory. Keep existing installations and their volumes unchanged; this release does not migrate historical attachments or accept inline attachment bytes.

With every writer stopped, `node run.mjs backup BACKUP_ID` copies the Native database if present, the complete project data trees (including SQLite sidecars and local files), source builds if present, and available project/native operating configuration. Keep operator and project secrets separately with the same recovery point. The `complete` marker means the stopped copy finished. Restore the database and its matching `bytes/` tree together.

## Existing-listener composition recipe

[`recipes/embedded.mjs`](../recipes/embedded.mjs) remains a separate public Node binding for an already-owned listener. It uses an explicitly selected dedicated Feedback workspace; it does not register managed projects or enable the standalone Docker service.
