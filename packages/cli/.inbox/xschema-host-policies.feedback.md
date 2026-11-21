---
schema: feedback
status: open
description: xschema requires finite streaming and result presentation hooks before the common CLI host can replace its trpc-cli adapter.
---

Consumer: [xschema CLI Task](../../../capabilities/xschema/.controller/service-contract/tasks/cli-distribution.md).

Reviewed public `src/command.d.mts` and implementation `src/command.mjs`. The current host always serializes one completed return value with `JSON.stringify`, returns 0 for successful calls, and reserves connection/auth flags plus `catalog`. xschema's existing host requires AsyncIterable NDJSON with backpressure/return(), coverage-derived exit 2, Markdown presentation, bounded YAML/stdin codecs, and domain-owned catalog semantics. A shared host can become usable through finite injected IO/result hooks and configurable host options; do not add xschema operation lists or change its native result envelopes.

The shared service-contract projector also requires successful JSON Schema conversion of existing complete native validators. Its strict diagnostics should remain explicit; xschema must not erase coverage/provenance schemas to pass projection.

Current implementation remains the accepted finite trpc-cli adapter while these public extension points are unavailable. No changes to shared host code are requested within xschema's worker ownership.
