# Run the Docker project service locally

Use a prepared service candidate on Node 24.21 or build its Docker image. The source checkout's `service/README.md` documents how to prepare the candidate. For Docker, the service listens on container port 8822; bind the host port to loopback by default. The user's HTTPS Tunnel supplies the exact public origin for clients and page origins.

Copy [projects.example.json](../projects.example.json) to a private file and choose the origin and project IDs. Create one distinct random secret for each configured `submit`, `manage` and optional `publish` role, then save their names and values in `/private/project-secrets.json` with mode `0600`. Keep secret values out of the project manifest and Compose environment. For local HTTP, set `INSPECTION_CENTRAL_HOST=127.0.0.1` and use an origin such as `http://127.0.0.1:8822`.

With a fresh isolated data directory and the service stopped, configure the project manifest and start the candidate:

```sh
node run.mjs configure-projects /private/projects.input.json
node run.mjs serve
```

The global Workbench is at `/ui/`; each project's Workbench and service endpoint are rooted at `/projects/<projectId>/`. The runner uses the configured project manifest until accounts are enabled. Native Inspection is optional and uses separate operator/client credentials. Follow [managed project administration](projects.md) for exact configuration, authorization and rotation rules.

`node run.mjs smoke` runs the disposable managed-project product scenario. It requires an available loopback port 8822; it does not read or change the configured private instance.

## Data paths and backup

Under the data root (`/data` in Docker), `accounts.sqlite` stores account/project access and credential digests when enabled. Feedback, original attachments, Context and private Source Maps live together under `projects/<storageId>/`. Imported projects keep their existing directory; newly created projects have a separate storage ID. Native Inspection remains in `service.sqlite` and `private-assets/`. Use a private local filesystem that supports hard links and file/directory sync.

SQLite remains the authority for records and native workflows. Clients upload attachment and Context image originals as binary and submit resource references. Account adoption retains existing v5 storage; it does not migrate attachments from earlier protocol versions or begin accepting inline attachment bytes.

With every writer stopped, `node run.mjs backup BACKUP_ID` copies the account and Native databases if present, the complete project data trees, and available project/Native configuration. Keep operator, project and optional project token key secrets separately with the same recovery point. The `complete` marker means the stopped copy finished. Rehearse restoring the matching databases, bytes and configuration to separate paths; retain the original. Pruning account state after admitting account writes cannot undo those writes.

## Rehearse account adoption

Select private copies using absolute `INSPECTION_CENTRAL_DATA` and `INSPECTION_CENTRAL_PRIVATE` paths, or mount both copies in a separate Compose project. Keep the pre-import backup aside. Run `node run.mjs inspect-account-migration --closed-copy` before starting the copied service. The command reports the planned project IDs, storage IDs, statuses, origins and roles, or conflicts. It does not prime the account database or print secrets. A valid manifest without a bootstrap password has `readyToImport: false`.

Pass `DANCINGAI_ADMIN_PASSWORD` privately to the copied server's first start (for Compose, include it in the copied service's environment override). Keep its original manifest and credentials. Once signed in as `admin`, open an existing project and check original attachments, Context, request receipts and any private Source Map. For Native projects also check the original client authorization. Stop the copy, confirm the account migration report, then restart it with the bootstrap setting and old manifest secrets removed. Keep the same public origin, base path and server ID with `"projects": []`. For the rollback rehearsal, start a third isolated instance from the pre-import backup and original config and repeat the reads. A real rollout needs its own stopped recovery point and data-owner authorization.

An old Inspection file or SQLite snapshot has a separate offline reader. Run `node inspection-storage.mjs --help` from the staged candidate.

## Existing-listener composition recipe

The source checkout's `service/recipes/embedded.mjs` is a separate public Node binding for an already-owned listener. It uses an explicitly selected dedicated Feedback workspace; it does not register managed projects or enable the standalone Docker service.
