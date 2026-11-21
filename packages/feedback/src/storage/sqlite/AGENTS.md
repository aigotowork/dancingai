# SQLite Feedback binding

This module implements the Core ordinary document/byte ports with Node24 `node:sqlite` and owns its connection. Read [the contracts](contracts.ts), [the task](../../../../../../my-harness/capabilities/feedback/.controller/storage-composition/sqlite.md) and [the shared design](../../../../../../my-harness/capabilities/feedback/.docs/service-storage.md). Do not import Application, file encoders or archived providers; business validation and complete use-case coordination belong to the shared Service.

The `/sqlite` public export is independent from historical databases. Only new/zero-byte files or this module's exact versioned schema may open. Preserve opaque keys and JSON extension fields, literal prefix filtering before finite pagination, exclusive creates and actual BLOB limits. Single-operation transactions do not promise atomic multi-call Service workflows. Unknown effects never permit replay. Keep close idempotent and reject later operations.

Tests use temporary databases. Coordinate development dist publication with the bound integration owner; temporary builds and source-only typechecks need no shared dist write.

Current maintenance and acceptance belong to the [migration task](../../../../../.controller/tasks/inspection-feedback-migration.md); original task links above are historical context.
