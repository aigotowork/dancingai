# Shared Feedback model

This directory owns the ordinary Annotation, Response, Review and Resource values, record/byte ports, validation and explicit review, sharing, decision and import contracts. Its public entry is `@dancingai/feedback/model` and its declared business subpaths. File and SQLite application bindings borrow one domain model.

Keep I/O, permissions, reference resolution, allocation, serialization and resource lifetime with their binding or application owners. `address.ts` and `CurrentCollectionWriter` retain deliberate file-carrier semantics; their presence does not make other model contracts file-only. Preserve authored fields, standalone logical keys, file/map identities and the distinct none/unknown mutation result semantics. Do not move historical Project/Actor pure values or inline contracts into this directory.

Use the enclosing [Core guide](../../../docs/model/SOURCE-AGENTS.md), [usage](../../../docs/model/README.md) and the task assigned to the affected subject. Public declarations own exact signatures; structure changes preserve the finite schema resources and their canonical export.

Current maintenance and acceptance belong to the [migration task](../../../../../.controller/tasks/inspection-feedback-migration.md); original task links above are historical context.
