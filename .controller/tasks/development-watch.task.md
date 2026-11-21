---
schema: task
status: completed
agent: lobe
description: Make pnpm dev prepare and continuously update workspace package outputs while preserving stable pages and data.
---

# Development updates

User authorized implementation of the development update design. Consumer: root `pnpm dev`, Playground and Reading Room. Current command/configuration contract: [development](../../.docs/development.md), [maintenance](../../.docs/maintenance.md).

Model: one workspace watcher owns serialized builds; each package keeps a TypeScript incremental staging directory. Validated outputs publish through a rollback journal without deleting live dist. A failed batch restores changed outputs and leaves the server running. A disk-backed publication journal also recovers uncommitted bytes after a terminated publisher; committed output is distinguished before journal cleanup. Pending edits queue another batch. Frontend-only output changes retain the process and open document; server/config changes restart an owned child process after successful compilation so Node cannot reuse stale ESM modules. Manual browser refresh remains the default.

Technology: Chokidar 4.0.3 (already used transitively by Vite, now declared directly), TypeScript incremental compiler and existing package scripts. Native fs.watch hit EMFILE on this host; Chokidar supplies standard polling and atomic-editor-write handling, with an automatic polling fallback. Production build/pack commands remain independent. Incremental staging is derived data under node_modules/.cache, never .local. Single-writer lock prevents competing watcher sessions in one checkout.

Cases: initial preparation; changed dependency plus dependents; new exported module; failed compile retains prior bytes; correction retries; source deletion removes its output; changes during build queue; frontend update keeps browser identity/draft; backend restart changes process and behavior while preserving files; config restart; clean shutdown. Tests use temporary workspaces/isolated ports and never submit feedback to the user's service.

State: implementation and developer documentation complete. `pnpm check:dev` passed 5 tests, including a real Vite/Chrome temporary-workspace scenario. It verified queued edits, last-good publication on a broken downstream type, correction/retry, source deletion, new exports, fresh startup with no unnecessary build, missing live/staged output recovery, source map locations, stable page identity/input, Node/config restart, persistent sentinel and shutdown lock release. Deliberate TS2322 output belongs to the passing rollback case. An additional actual SIGKILL publisher test verified recovery from the disk journal.

Root verification: a full real-workspace incremental preparation completed without clearing live dist. Real Chrome opened Playground and Workbench on isolated 6238 with no page errors, failed module requests or Vite error overlay. Vite hit the host's native watcher limit; its worker reported the limit and the supervisor restarted it with 500ms polling. The passing fixture also injects EMFILE and verifies recovery. Raw-source CLI syntax failures retain the service, and fixing them restarts the loaded Node module.

`node scripts/build.mjs page` refused while the watcher owned the shared lock. After the isolated watcher stopped, `node scripts/build.mjs service-contract` completed normally and released the lock. The 6237 listener is now launched through `pnpm dev` using the original process's explicit origin, data-directory and HMR environment. Warm startup reused prepared outputs; its Vite polling fallback completed and the service remains running. No user feedback was submitted or stored data removed. Source/tool syntax checks and scoped git diff whitespace checks passed.

Reading Room shares the coordinator, uses stable manual refresh, and rebuilds its bundled Workbench at startup. Its separate application profile was not browser-tested in this run; default Playground/Workbench and the real temporary Vite profile were tested. Production full build/pack and optional hosts were not rerun; the production package-build entry and same-writer refusal were exercised.
