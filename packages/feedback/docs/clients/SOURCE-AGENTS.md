---
schema: document
description: Portable Client contracts, parsing, single-call boundaries and bridge consumption.
links: [../AGENTS.md, ./README.md, ./.xmeta.yaml]
---

# Feedback Clients

The active bridge surface is pure `BridgePeer/BridgeLimits/BridgeScope` on `/bridge` and `/bridge/contracts`; complete Project Client sessions are retired. Root DTO/query/receipt codecs remain active for original Packet and intent-history reading; the CLI owns its narrow borrowed read-client type. Use the selected package test/build scripts; do not select archived bridge recipes or restore writer runtime to satisfy a type import. See the [public retirement Task](../../../products/.controller/inspection-feedback-experience/tasks/feedback-public-retirement.md).

Read [Feedback guidance](../AGENTS.md), the [README](README.md), and the currently bound root Task. Use the [local map](.xmeta.yaml) and [public entry](src/index.ts) for contracts and implementation. For current service and host ownership read [application usage](../application/README.md); original-intent reading uses the public [intent-history entry](../application/src/intent-history/index.ts). The earlier [composition](../application/.docs/.archive/composition.md) describes historical Project workflows only. Local [.controller](.controller/README.md) and phase plans retain historical evidence; they do not assign current work.

Consume Core through its public entry. Clients owns portable DTO/result validation, fixed Packet readers and the pure bridge peer/limit/scope contracts. Current application services own current file operations; the historical ProjectClient contract does not retain a live writer session. Durable journals, provider selection, process lifecycle and authentication belong to their actual host/application owners. Preserve original mutation identity and committed/rejected/unknown results; timeout, cancellation and bridge close do not prove rollback or child exit.

For managed Task metadata, follow the root [shared structures](../../../.agent-guides/refs/xschema/common-schema.md); read Controller structures only when the assignment explicitly owns those records. Use matching project scenario guidance for the actual change. Record incompatible public semantics or a real shared-write conflict in the bound Task and notify its declared controller. Compatible repairs remain within that Task's authority; this guide does not authorize delegation, secret management or historical campaign reruns.
