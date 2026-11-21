---
schema: document
description: Pure bridge peer/limit/scope declarations and original query codecs.
links: [../../AGENTS.md, ./index.ts, ./contracts.ts, ./query-codecs.ts]
---

# Bridge values and query codecs

Follow [Clients guidance](../../../docs/clients/SOURCE-AGENTS.md). Current `/bridge` and `/bridge/contracts` expose only `BridgePeer`, `BridgeLimits` and `BridgeScope`. [contracts.ts](contracts.ts) is their canonical source; [query-codecs.ts](query-codecs.ts) supplies pure query DTO validation used by retained readers. Neither entry opens a paired Client, channel or provider.

Historical registry/protocol/session implementation and its process tests are retired under the [public retirement Task](../../../../../../my-harness/products/.controller/inspection-feedback-experience/tasks/feedback-public-retirement.md). The [original paired-session Task](../../../../../../my-harness/capabilities/feedback/clients/.controller/host-client-session.md) remains evidence of that earlier contract, not a current execution or build instruction. Host process lifetime, original unknown effects and independent current/history services retain their actual owners. Do not restore the old session to satisfy a pure type import or normal reader.

Current maintenance and acceptance belong to the [migration task](../../../../../.controller/tasks/inspection-feedback-migration.md); original task links above are historical context.
