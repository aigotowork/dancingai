# Events capability

Read the [capability entry](../AGENTS.md), [delivery model and adoption](README.md), and [public declarations](src/delivery.ts). The [migration task](../../.controller/tasks/v1-migration/event-capabilities.md) owns execution evidence.

For object-event and SQLite subscription design, read the [design entry](.docs/README.md), then restore the [local controller](.controller/controller.md) and its current Task. The user has requested design discussion before further implementation; keep the [dispatcher prototype](.sketches/object-dispatch/README.md) outside the production package until the direction is settled. Follow the [module catalog](.xmeta.yaml) for owned research, architecture and planning resources.

Keep generic delivery transitions here. Producers own event identities, payloads, schemas, business facts and transactions. Hosts own persistence, networking, scheduling, authorization and lifecycle. Do not import a V1 or inspection private source, change a domain record/wire shape, or claim durability from these pure functions. Coordinate producer edits with that domain's owner.

Use `npm test` for the public transition checks. A consumer change also needs the affected domain's real repository tests. Package exports are the public boundary; `src/delivery.ts` is private implementation reached through `src/index.ts`.
