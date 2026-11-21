# Prepare a managed-project deployment

The Controller owns remote build and adoption. This recipe prepares a new isolated candidate; it does not publish it, register external resources, alter an existing deployment or migrate historical data.

1. Build and pack from the root workspace, then run `pnpm service:prepare /absolute/new-candidate`. Preparation refuses an existing directory and places the Docker recipe, public package closure, bundled Workbench and SQLite13 production lock at the candidate root.
2. Build on Linux with Node 24.21.0. The [isolated verifier](../../deploy/docker/README.md) builds a temporary image and uses unique Compose resources. It checks project authorization, restart, backups and Native WebSocket independently of existing installs.
3. Choose a new private directory and data volume. Copy `projects.example.json` to a private input manifest, create distinct credentials for every project role, and provide the secret-name values in a mode `0600` `project-secrets.json`. The private directory must be available to container UID/GID 1000.
4. With the service stopped, run `node run.mjs configure-projects /private/projects.input.json`, then start Compose using the candidate image. The project service endpoint is `/projects/<projectId>/`; the shared Workbench is `/ui/`. Native Inspection is opt-in per project and retains its independent credentials and SQLite service database.
5. Verify the exact external HTTPS Host/Origin through the user's Tunnel, project-specific submit/manage admission, feedback and Context reads, Native roles when configured, clean SIGTERM, restart and a stopped backup before directing clients to it.

Managed deployment uses `/data/projects/<projectId>/feedback.sqlite` for Feedback records and `/data/projects/<projectId>/bytes/` for original bytes. This release requires binary uploads and reference-only writes. Use a fresh Compose project, an empty data volume and new private configuration. Preserve the previous installation, its image, volumes and private configuration; there is no historical attachment migration.
