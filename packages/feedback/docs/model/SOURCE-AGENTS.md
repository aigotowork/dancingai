---
schema: document
description: Core module boundaries, public contracts, and role-based context routing.
links: ["../../AGENTS.md", ./README.md, ./.xmeta.yaml]
---

# Feedback Core

Use [Module artifacts](.xmeta.yaml) to locate this directory's resources and their purposes.

Read the [capability guidance](../../AGENTS.md) and this module's [README](README.md). Follow the bound Task and canonical [public entry](src/index.ts); local [.docs](.docs/README.md) describes the existing domain and persistence contracts. Local [.controller](.controller/README.md) retains historical contract evidence and does not assign current work.

| Role or need | Read and maintain |
| --- | --- |
| Worker maintaining an assigned Task | Read the [shared structures](../../../.agent-guides/refs/xschema/common-schema.md) and maintain that Task. Its assignment supplies the actual identity binding, authority, and reply target. |
| Authorized Controller maintaining module management records | Also read the [Controller structures](../../../.agent-guides/refs/xschema/controller-schema.md); declare only relationships supported by the actual assignment. |
| Contract or implementation work | Follow the canonical source declarations and relevant designs linked from the [README](README.md), plus the matching project scenario guidance. |

Keep runtime source independent of V1 and concrete hosts/providers. Preserve public package identity and explicit exports, domain versions, scope/Actor rules and receipt unknown semantics. Pure operations produce values and write sets; callers supply authoritative state and providers commit it. Do not add a second implementation or store. Record incompatible public semantics in the bound Task and notify its controller; compatible implementation and consumption repairs are authorized by that Task. Token, Keychain, and secrets management remain outside this capability.

The shared Feedback model lives in [src/model](src/model/index.ts) and is publicly consumed through `@icomment/core/model` and its explicit business subpaths. File and SQLite services use the same values and ordinary record/byte ports. Native `Current*` type names describe this single implementation; they do not select a file provider. Historical pure values stay at the package root, and inline keeps its separate entry. `model-schema/definitions.yaml` publishes the owned schema resource without changing its format; bundlers derive its physical location from the export.

Keep physical file address/collection helpers identifiable as binding-specific contracts inside the shared model. Do not add database I/O, application composition or provider switches here. Build cleanup may remove only the enumerated former `dist/current` leaves after successful model compilation and recoverable byte backup; never recursively delete generated history or fixed releases. The [layout Task](../.controller/storage-composition/model-layout.md) owns the actual xmv and compatibility evidence.
