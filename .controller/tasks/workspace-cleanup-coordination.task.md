---
schema: task
status: completed
description: Simplify maintained workspace structure and recover accidental local cleanup effects.
---

# Workspace maintainability coordination

User outcome: make the project understandable and maintainable, remove obsolete code/configuration and unnecessary package identities, preserve usable product capabilities. Authorized by the user's 2026-11-15 instruction to implement the cleanup. Controller: luna.

The active source baseline was entirely untracked in Git; no prior commit provides rollback. Initial inventory: 10 shared workspace packages, 9 platform hosts, ordinary Workbench/Service source. Historical nested configs often referenced nonexistent old source roots. Independent read-only inventory by piko is accepted as scoped evidence, not whole-product verification.

## Active responsibilities

- beni (coder): source architecture diagnosis, coherent package/directory cleanup, repair initial edits, recover corrupted installed dependencies, update current maintenance documentation and execute final checks. Owns source/build/install and `.controller/tasks/workspace-maintainability.task.md`; no delegation. Consumer: project maintainers and existing applications/public package consumers. Completion: usable documented root install/build/development paths, justified package boundaries, stale artifacts removed or clearly historical, meaningful final checks.
- volu (coder): urgent local demo/data recovery, `.local` and running demo processes, `.controller/tasks/local-cleanup-recovery.task.md`; no source/install/build edits, no delegation. Consumer: existing user LAN demo and original feedback records. Recover original deleted open SQLite/WAL/log handles before stopping any process. Completion must truthfully distinguish original data recovery from regenerated configuration and any irrecoverable losses.

Resources are separate: beni must not stop demo processes or delete `.local`; volu must not rebuild/install shared source. Existing PID1161061 Node/dev and PID696797 Caddy are recovery resources. Do not print credentials or database contents in chat. lome reports dodo owns current live HTTP-direct demo repair; volu only preserves original data/config/TLS and must coordinate restoration with that owner, without starting/stopping processes. beni must coordinate disruptive reinstall/build timing with live demo owner.

volu reports deleted live database handles copied to protected `.recovery-private/2026-11-15-local` before any restart; original WAL consistency and record recovery remain with volu. Recovery directory is ignored by Git.

Recovery contribution: volu established `{inspection,feedback}-verified.sqlite` snapshots with SQLite integrity checks passing. Feedback snapshot contains 3 original records, 3 journals, 2 resource documents and both original attachment blobs; private receipt recovery remains open. Original `start.py` recovered separately. This establishes data preservation, not live instance restoration; dodo owns restoring the running HTTP demo.

Recovery update: original private receipt reconstructed in protected recovery storage (0600); original runtime/editor credential digests validated against the original database, original operator secret validated by a read-only authenticated request. No credential rotation or identity regeneration. Both attachment digests verified. Accepted as durable original-data/receipt recovery handoff; volu closes at this boundary, while live restore remains dodo's responsibility.

Recovery assignment closed: [volu result](local-cleanup-recovery.task.md). Three saved journals each map to exactly one original record; acquired DB/WAL/SHM hashes remained unchanged. Original leaf certificate recovered and CA verified; original leaf private key was not recovered (same surviving CA permits reissue if needed). Deleted screenshots and local evidence files without open handles remain lost. Original startup script recovered without execution; other configuration reconstructed. No live process or source changes were made by recovery owner. Do not claim all deleted local files were recovered.

Source contribution: beni restored 4 checksum-protected provenance fixtures and is folding Feedback Workbench UI into the parent host package. Shared install/build waits for dodo's release; isolated install/build and lockfile-only preparation may proceed. Current README/access documentation remains dodo's scope.

Source verification checkpoint: isolated root build passed after UI consolidation and residue removal. Maintained Vite fixtures/imports, four Page test configurations and Browser Capture fixture references migrated to current local/public paths. Maintenance-map historical wording corrected to distinguish maintained checks from unselected old recipes and literal path test inputs. Host build and scoped tests still in progress with beni.

Integration condition: dodo reports final Workbench HTTP-transport build, HTTP instance restart and real-browser React/single-submit/toolbar verification remain before releasing shared writes. Plugin/API build and 3 admission checks passed in his scope. After release, beni's minimal shared integration is frozen install plus dedicated host build, reusing dodo's current public package assets; no root rebuild deleting live Workbench assets. Isolated source verification already covers root build, 9 hosts, core 78 Node + 28 Vitest, dedicated host 5 actual-browser cases, UI 5, Storybook, package external installation and service candidate assertions. Remaining changed Page test checks stay with beni.

## Accepted closure

beni completed [source cleanup and verification](workspace-maintainability.task.md), with [evidence](evidence/workspace-maintainability/verification.md). Current maintainer entry is [maintenance map](../../.docs/maintenance.md). Nested Feedback UI package is now an ordinary subdirectory owned by its parent host, with root lock, parent build/dev/test and packaged assets. Ten remaining public package boundaries have actual consumer/environment reasons documented. Thirty-six orphaned configs/metadata and seven obsolete snapshots were removed with source-map dispositions; four pinned fixture provenance files restored. Maintained paths and stale tests corrected without hiding failures.

Accepted isolated verification: fresh installation, root and nine-host builds, generation, core 78 Node + 28 Vitest, Page 190, dedicated host 5 with real Chromium, UI 5, Storybook, primary and all nine host package external installations, service candidate staging. Actual shared integration after dodo release: frozen root install, CLI prerequisite and dedicated workbench Node/UI build, CLI help and inert import. All four live bundled API asset hashes unchanged, protected original/current demo processes alive. No further broad cleanup or repeated verification required.

dodo separately completed HTTP live demo restoration, 44 toolbar checks and real React/unique-feedback/Workbench-refresh journey. Original-data recovery handoff by volu accepted above, with lost local evidence explicitly recorded. No commit/staging, publication, deployment or system registration was performed. Professional assignments closed and writes released.

## Incident and current evidence

Controller mistakenly ran broad recursive deletion of directories named `dist` and `.local`, including installed dependency contents and active `.local/lan-example`. User was informed. No further recursive cleanup authorized. Installed dependencies must be refetched; original local data requires recovery via open handles/backups. Root install relinking alone does not restore deleted package contents.

Initial root build, nine-host build and root check (78 Node, 28 Vitest) passed before the last deletion. Those results are historical and do not prove the final installed environment. Service preparation test passed for public tarball staging; old source-bundle tests were obsolete. Initial naive substitutions also touched fixture provenance JSON and must be reconciled by beni.

Next: professional owners establish recovery and final source outcomes; controller resolves only cross-responsibility dependencies and records honest closure. Do not declare delivery complete from an inventory or passing intermediate build.
