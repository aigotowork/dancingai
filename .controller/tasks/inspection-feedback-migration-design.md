---
schema: task
status: completed
description: Design a simpler maintenance home for Inspection and Feedback with justified package boundaries.
---

# Inspection / Feedback migration design

User outcome: move maintained Inspection and Feedback functionality from `../my-harness` into this repository with a simpler structure and development/use workflow. A directory or domain does not automatically justify an npm package. Current request is to investigate and recommend how to migrate; source relocation is not underway.

Professional owner: nori, launched and ready under `domain-contracts`; controller/receiver: lome. No further delegation. Owner writes only `.docs/designs/inspection-feedback-migration.md` and this task. Source repositories are read-only for this assignment. Do not install, build, start services, change locks, copy data or alter fixed artifacts.

Basis: source root `.xmeta.yaml`, `capabilities/inspection/AGENTS.md`, `capabilities/feedback/AGENTS.md`, `apps/workbench`, `apps/api`, `products/inspection-central`, `.tools/common-development`. Existing package names include @dancingai, @icomment and @harness. Inspection has multiple browser/runtime packages; Feedback has an npm workspace; shared tooling joins npm and pnpm boundaries.

Contribution: own the architecture/package recommendation, backed by manifests and representative actual consumers. Identify current functional chain, necessary adjacent dependencies, genuinely externally consumed packages and host/environment constraints. Explain which packages should become ordinary internal directories, which retained outputs need export subpaths versus separate packages, and what remains unresolved. Do not make the prior assistant's proposed apps/modules/integrations tree a requirement.

Result: concise Chinese design with evidence links, target tree distinguishing ordinary directories from package roots, import/dependency direction, old-to-new grouped mapping, unified development recommendation with costs, migration sequence and bounded acceptance criteria. Preserve current domain contracts, data identity/recovery, browser/server separation and production instrumentation guarantees. Prioritize everyday maintenance simplicity; no arbitrary package quota. Clearly distinguish checked facts from proposed decisions. Real consumer closure matters more than directory names. Send one completion message to lome with artifact and material caveats.

Receiver integrates the professional result into a user-facing recommendation; implementation remains future work.

## Result

Owner nori completed the read-only investigation on 2026-11-15. The [migration design](../../.docs/designs/inspection-feedback-migration.md) separates checked source facts from target decisions, maps the 34-package main set, and proposes one development workspace with consumer-driven package roots and internal responsibility directories. It traces Reading Room, ui-preview's direct Runtime/file-storage consumers, the embedded service and packaged Workbench assets, native/portable SDK contracts, and identifies the remaining platform consumers from manifests/current product guidance.

Material obligations: preserve browser/Node closures, native identity and unknown-request recovery; explicitly supply external xschema; retain separate native runtime/deployment profiles; change old package imports in finite batches with bounded compatibility adapters only if needed. local-trace is present in old preparation but its current main-set dependency was not established. Optional platforms and installed users were not exhaustively audited or executed.

Verification boundary: manifests, representative imports/implementations, current product/module models, development and packaging scripts were read. No install/build/service/source relocation/data access was performed. Only this Task and the requested design were authored. Next action belongs to lome: integrate the recommendation and select any future implementation scope; Task completion does not imply migration acceptance.
