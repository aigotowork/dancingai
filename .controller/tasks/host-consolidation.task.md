---
schema: task
status: completed
description: Consolidate optional workbenches and CLI applications into their actual consumers.
---

# Host consolidation

Owner: tuba. Direct user authorization: implement the preceding host review to its final usable state. No delegation, system registration, publication, live data writes or process replacement.

## Target and relocation map

- `hosts/feedback-cli` + `hosts/remote-cli` → `hosts/cli` (`@dancingai/cli-host`). `dancingai` owns contract, receiver/watch, local files and original-history commands. `icomment` remains a compatibility executable using the same local implementation; contracts/SDK/domain ownership remains in public packages.
- `hosts/feedback-workbench` → `workbench/local`: explicit local Node configuration/lifetime and ordinary browser source. Single root dependency/build owner, no host package or separate release.
- `hosts/governance-workbench/src` → `workbench/local/ui/src/files`: internal file-scope feature retaining exact source hashes, history navigation, draft/unknown recovery and directory grants. Its server is replaced by the local Workbench lifetime. Review/sharing, history and recovery are separate screens of the same local application.
- Main `workbench` owns both service and explicit local profiles. Root scripts build both profiles and Node launcher. Browser/Editor/Native/offline design hosts remain independent platform consumers.

## Contracts and checks

Preserve original fixtures byte-for-byte, stable source identities, same-origin admission, readonly defaults, unknown effect identity, and awaited shutdown. No index matched this checkout in prior investigation, so current source/manifests own dependency claims.

Cases: unified CLI offline help/catalog + local help + remote command and provider close + existing local file/history suites; local Workbench inert imports/help/config precedence + actual two-root/readonly provider boundary + original history/recovery fixtures; browser production closure excludes Node and preview modules, preserved direct links/navigation and selected real browser interactions. Verify frozen root installation, selected builds and host packaging after updating manifests/lock.

Source rollback snapshot (maintained source only; excludes runtime/private data and build results): `/tmp/dancingai-host-consolidation-tuba.tar.gz`, mode 0600. Old paths inside immutable fixtures, source maps and historical planning/evidence remain historical. Preserve private inbox and running data during relocation.

## Progress

Implementation, actual consumer integration and scoped verification are complete.

## Validation in progress

Unified remote/watch/receiver 14 cases passed; local CLI 27 cases passed (including both binary symlinks). Local Workbench original process/history/browser 14 cases and UI boundary/locator/production exclusion 5 passed. New source-profile case passed actual readonly/directory/attachment/revocation boundaries plus desktop/mobile deep-link selection/return/refresh. Existing Packet source test suite still imports removed legacy createPacket fixture builder; cannot run as-is. Actual immutable normal/gap/corrupt Packet bytes pass through CLI; corrected accidental source-path producer name in the Capture parser and writer without rewriting fixtures.

Another ongoing workspace change replaced the default dev composition with embedded Reading Room; this work preserves that latest composition and its service-mode Workbench.

## Final result and verification

Five host manifests remain: `cli`, `browser`, `vscode`, `feedback-native`, `inspection-design-browser`. Workbench has one root-owned application with service/local profiles; local files use a single navigation shell, source toolbar and responsive list/detail workspace. Root commands and lock, source guidance, metadata and maintainer map refer to the new owners. Historical task/source-map strings are not rewritten. The receiver inbox moved with its owner; private runtime/recovery/data and existing services were not cleaned or restarted.

- Root frozen dependency check passed; sixteen workspace projects. All five hosts build, including browser profiles and standalone offline design assets. Local Node/strict browser build passed.
- Unified CLI: 27 local cases, 14 contract/watch/receiver cases, 30 actual file/SQLite/history/review/packet/resource integration cases passed. Final binary symlink/inert import checks 3/3; root `pnpm cli file --help` and `pnpm workbench --help` usable.
- Root core `node scripts/check.mjs` passed 56 Node and 28 Vitest cases. An earlier shell run was externally terminated with SIGTERM; the owned-session rerun completed successfully and is the final result.
- Workbench current process/history/navigation and real Chrome checks 15/15 plus browser closure/locator checks 5/5 passed. After removing the duplicate file sidebar, rebuilt UI and repeated the actual source-profile desktop/mobile case successfully. Tests cover source switch/back/refresh, readonly source, original body/reply/attachment bytes, denied traversal/foreign origin/revoked grant, history, unknown outcomes and fixed review submission.
- Relocated 235 fixed fixture files matched the pre-change archive byte-for-byte.
- Main public packages packed to `/tmp/tuba-host-consolidation-packages`; five host tarballs to `/tmp/tuba-host-consolidation-hosts`; independent npm install + native rebuild, both CLI help entries and resource presence passed. No registration or publication.
- Evidence: `/tmp/tuba-core-final.log`, `/tmp/tuba-cli-tests.log`, `/tmp/tuba-cli-remote.log`, `/tmp/tuba-cli-integration.log`, `/tmp/tuba-workbench-final.log`, `/tmp/tuba-source-final.log`, `/tmp/tuba-all-hosts-build.log`, `/tmp/tuba-hosts-verify.log`; UI captures in `/tmp/tuba-focused-browser/files-desktop.png` and `files-mobile.png`.

Limits: the standalone historical Capture `packet-bundle.test.mjs` cannot load its removed legacy `createPacket` fixture builder. It was not counted as passing; actual immutable normal/partial/corrupt Packet input is covered by the passing CLI suite. Source writer/parser producer identity was repaired from an accidental source-import string back to canonical `@icomment/sources`, without changing historical fixture bytes. Browser builds retain an existing large-chunk warning. Browser/Editor/Native system installation and deployment were not performed.

Final artifact refresh: latest CLI source/help documentation repacked and independently installed again; `/tmp/tuba-hosts-verify-final.log` passed. Final manifest contains exactly the five retained hosts and excludes all four retired package identities. Root `pnpm cli --help` / `file --help` and `pnpm workbench --help` are the maintained entry points.
