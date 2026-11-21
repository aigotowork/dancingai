# Inline Markdown binding

Follow [Storage](../../../docs/storage/SOURCE-AGENTS.md), the [design](../../../../../../my-harness/products/.docs/inline-feedback.md) and [Task](../../../../../../my-harness/products/.controller/inline-feedback/task.md). This public pure entry owns Markdown context, compact syntax and UTF-16 source ranges. It performs no I/O. Preserve unknown attributes and untouched bytes; report incomplete or malformed input. Use source slices, not Markdown reserialization. Core owns values and Application owns operation policy.

Current maintenance and acceptance belong to the [migration task](../../../../../.controller/tasks/inspection-feedback-migration.md); original task links above are historical context.
