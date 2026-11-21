---
schema: task
status: completed
description: Simplify workspace ownership, remove obsolete build identities and verify usable maintainer paths.
---

# Workspace maintainability

Owner: beni. Controller/receiver: luna. User authorized full necessary cleanup; no delegation. Consumers: maintainers, public package consumers and existing host applications. Governing model: [migration design](../../.docs/designs/inspection-feedback-migration.md). Coordination and protected recovery ownership: [coordination](workspace-cleanup-coordination.task.md).

## Diagnosis and decisions

Source baseline is entirely untracked; no Git rollback exists. Before source mutation, snapshot `/tmp/dancingai-source-beni-safe.tar.gz` captured explicit maintained source/config/docs, excluding node_modules, dist, .local, agent runtime and private recovery. An earlier broader snapshot included changing agent runtime; that superseded beni-owned archive was discarded. The retained source snapshot is mode0600.

Methods: project coder/implementation, systematic diagnosis, architecture quality review, engineering structure/contracts, scenario cases, TypeScript and Web build guidance. CBM list_projects returned only unrelated `/home/long/works/longwork/xpm`; package manifests, imports, build scripts and actual source own this review. Read-only piko inventory confirms orphaned nested configs were unselected; preserve inboxes/examples and real history readers/fixtures.

- Retain ten public packages: actual independent consumers and environment/dependency boundaries; explicit rationale and dependency direction in the maintainer map. Internal domain subdivisions stay ordinary directories.
- Fold Feedback-only browser UI into its parent host: remove nested manifest; parent owns valid workspace dependencies, Node + UI build, tests and dev/Storybook commands; root lock owns installation. Preserve browser routes and same-origin/provider separation.
- Repair cwd-relative trusted-host test imports with public package resolution/import.meta.url and temporary fixtures.
- Restore four frozen fixture provenance JSON files byte-for-byte from original read-only sibling source; never update pinned hashes to bless rewritten history.
- Strengthen service candidate preparation assertions around real portable lock/public tarball closure, profile, resources and refusal to overwrite. Preparation verification is distinct from installed/native smoke.

## Shared resource boundary

No .local/recovery writes/deletes or demo process control. dodo owns urgent HTTP demo source/runtime correction and current README access docs. dodo reports force frozen install recovered dependencies; no duplicate shared install. During demo repair, shared writes were reserved to dodo and cleanup checks used an isolated copy. dodo released the window in message3508; luna confirmed the minimum shared integration in request3526. No broad artifact deletion.

## Completion

Source/docs/residue disposition, isolated delivery checks and actual shared integration are complete. No remaining cleanup work or delegated writes. Current maintainer entry is [maintenance map](../../.docs/maintenance.md); exact verification and limits are in [evidence](evidence/workspace-maintainability/verification.md). Controller luna receives the result; independent HTTP/LAN demo acceptance remains with dodo.

## Exact residue disposition

The prior 36 orphaned nested configs/metadata and this pass's seven obsolete snapshot files are enumerated in `migration-source-map.json#maintainabilityCleanup`, with hashes for snapshots removed in this pass. Removed the nested UI manifest after moving dependencies and all commands to its parent. `packages/vite-plugin/scripts/host-provenance.mjs` was already absent in the received source baseline and is not counted as this cleanup. Original migration records remain historical.

## Verification progress and case diagnosis

Fresh store install and full root build in `/tmp/dancingai-beni-verification` passed. All nine hosts build, including dedicated UI; its previously uncompiled preview used obsolete `coverage.scope`, corrected to canonical `coverage.selection`. Dedicated host five tests passed with real Chrome (`CHROME_BIN=/usr/bin/google-chrome FOCUSED_BROWSER_EVIDENCE=/tmp/beni-focused-browser`), including actual normal bin, original history/deep link, current submission, owned reader close. UI five boundary/locator/production-exclusion tests and Storybook build passed. Root checks passed 78 Node +28 Vitest. Main package external install/strict declarations/SSR/assets/files/SQLite and browser closure4430 modules passed. Service preparation test passed exact closure/tar resources/portable production lock/SQLite13 selection and existing-directory preservation; intentionally bundled xschema dependencies are allowed, private runtime data is not.

Initial core check started before MCP host was built and failed missing dist; after its required host build, core check passed. No source defect inferred from that sequencing error. An accidental first Vite-path test run used the shared checkout during dodo's build and hit missing artifacts; all affected cases use isolated built outputs for final evidence. Two Vitest jsdom harness causes were corrected: Vite rewrites static new URL(..., import.meta.url) to HTTP assets, so filesystem imports derive Node paths from import.meta.url; dynamically generated modules stay in scoped test temp dirs compatible with the runner. Trusted entry10 and React ordering1 now pass; no native import callback shim remains.

Page scoped configs previously pointed to nonexistent apps/capabilities roots. Once runnable, failures revealed current test-adapter drift: internal package paths no longer intercept source-internal imports; incomplete overlay mocks omitted constants/setCompact; current highlight requires owned disposable lease, never legacy unreleasable RPC; actual launcher/header aria labels and lazy action menus changed; runtime panel is now an injected render port; CSS editor is row-local with explicit apply. Updated those adapters and user-action assertions; added jsdom CSS.supports stub for lifecycle-only cases. Final scoped results: service27, frames34, portable116 and CSS13 passed; no failures excluded or relabeled as historical.

Current host parent guidance now lives in `hosts/AGENTS.md`; old host “apps guidance” parent links resolve to the actual workspace owner. `hosts/README.md` names all nine consumers without duplicating install flows. Root `check:page` and `check:feedback-workbench` make corrected current checks discoverable. `.gitignore` now ignores Storybook generated output.

## Final shared integration

After dodo3508/luna3526 released the resource window, `pnpm install --frozen-lockfile` passed and installed the parent UI dependency closure (105 packages). Its warnings identified missing feedback-cli dist from the prior accidental deletion, so the actual minimum build was `pnpm build:hosts feedback-cli feedback-workbench`; both passed, including parent UI strict typecheck and Vite production bundle. No root full build ran. The already-existing icomment bin wrapper became usable after its target compiled; `pnpm --filter @dancingai/feedback-workbench exec icomment --help` passed, as did inert import of the emitted Workbench public entry.

All four active API bundled files have exactly the same SHA256 before/after integration. Protected original Node1161061 and current HTTP1776930 remained alive. No .local, recovery, current bundled asset or demo-process write/delete/control was performed by this owner. Shared logs: `/tmp/beni-shared-install.log`, `/tmp/beni-shared-host-build.log`, `/tmp/beni-shared-cli-help.log`; retained source snapshot mode0600 at `/tmp/dancingai-source-beni-safe.tar.gz`. Actual browser evidence lives in `/tmp/beni-focused-browser`. Existing large chunk notices remain build warnings, not failures or a performance acceptance. No Git add/commit, publication, deployment or system registration was performed.
