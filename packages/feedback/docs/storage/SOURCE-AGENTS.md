---
schema: document
description: Feedback files/SQLite bindings and shared fixed-share bytes; historical configuration remains pure types.
links: [../AGENTS.md, ./README.md, ./.xmeta.yaml]
---

# Feedback Storage

Read [Feedback guidance](../AGENTS.md), [usage](README.md), and the bound Task. File binding uses `/files`, its [public entry](src/files/index.ts), [usage](.docs/current-files.md), and [Core model ports](../core/src/model/ports.ts). Preserve explicit workspace authority, direct single-writer YAML/Markdown CRUD, pure placement helpers and visible partial/unknown effects. Known schemas remain discoverable across the selected query scope. Do not add historical generations, receipts, locks, stable IDs or an initializer to files.

Use `/sqlite` for the independent Node24 record/BLOB binding; read its [guide](src/sqlite/AGENTS.md) and [contract](src/sqlite/contracts.ts). Shared `/sharing` borrows an explicit byte store and owns one manifest/asset encoding and validation implementation. It does not choose a backend. `/files/sharing` exposes the file-facing share-store name; `/files` owns the actual file binding. Application owns common business rules and selects providers through `/node`; Storage must not depend on Application or emulate SQLite through temporary YAML.

The root and `/options` publish only pure original configuration/handle types. Retired historical SQLite/filesystem writers are outside active exports, compilation and tests; never import `.archive` to recover an old factory or confuse them with the independent `/sqlite` binding. Original data is read through the independent Application history/intent readers. Core's original pure values and validation remain valid. Preserve original data, fixed releases, and historical evidence.

Use the selected package build, file/SQLite tests and strict public typecheck. Build pruning may remove only exact retired artifacts in this package's development dist after replacements exist; preserve recovery bytes for moved outputs. Installation, copied dependencies, shared build windows and actual xmv archive follow the owners named in the bound Task; no permanent module ownership is implied. Local `.controller` and old provider docs retain historical evidence, not current assignments.
