# Platform hosts

Read [root instructions](../AGENTS.md), [maintainer map](../.docs/maintenance.md), and the selected host's manifest and local AGENTS.md. These directories belong to one root pnpm workspace. Install from the root; `pnpm build` prepares public packages and `pnpm build:hosts [name ...]` builds hosts in consumer order. Do not install nested apps separately.

Each host owns platform composition and resource lifetime; domain contracts/behavior remain in packages. Use public package exports. The root Workbench local profile's `ui/` is an internal browser directory with parent-owned commands and dependencies. Browser/VSCode extension manifests and isolated test fixtures retain their native platform/test roles; they are not additional development workspaces.

Original-owner docs, recipes and links to former `products/`, `apps/` or `.tools/*-development` retain historical context. They do not select current installs or establish a second source owner. Preserve applicable authority, ownership, unknown-outcome and recovery constraints. Actual current check entrypoints are the root scripts and host manifest scripts; do not claim unselected recipes as passing tests.

Preserve .local, private recovery files and active demo processes. Use explicit temporary test data and own the processes you start. Packaging never implies permission for system registration or deployment.
