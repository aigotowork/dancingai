---
schema: document
description: Synthetic fixed Packet bundle v1 examples for complete, partial and corrupt offline inspection.
links: [../../.docs/packet-bundle-usage.md, ../../.docs/packet-bundle-v1.md, ../../test/packet-bundle-support.mjs]
---

# Packet bundle examples

Use the [versioned directory map](v1/.xmeta.yaml) for sample responsibilities and the closed-inventory exception that keeps metadata outside each bundle.

`v1/normal` is a valid complete read-view, `v1/gap` preserves a middle unavailable slot and capture-time missing evidence, and `v1/corrupt` deliberately changes the first attachment without rebinding its digest. Expected inspector exit codes are 0, 2 and 1 respectively.

These immutable synthetic samples use the public Core fixture builders with the current `packet/1` producer version. They do not contain user data, real credentials or provider evidence. The focused tests build fresh disposable copies for attack and mutation cases; do not repair the intentionally corrupt sample.

See the [helper usage](../../.docs/packet-bundle-usage.md) for actual public imports. Top-level Product command integration is a separate task.
