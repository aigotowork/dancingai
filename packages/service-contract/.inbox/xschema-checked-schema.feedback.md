---
schema: feedback
status: resolved
description: Allow strict owner-defined schema conversion while preserving shared native projection.
---

Xschema's canonical `contracts/protocol.ts` uses checked `z.custom` nodes registered with exact `jsonSchema`/`jsonSchemaSource` metadata. The default official converter rejects these nodes, so the shared describeContract/projectMCPOutput chain could not project the canonical contract without relaxing validation.

Resolved in `SchemaProjectionOptions.convert`: optional, environment-neutral, invoked for complete input/output/error/envelope schemas, and exceptions remain error diagnostics. Default strict Zod behavior is unchanged. Xschema passes its existing projectServiceSchema and bundles only protocolDocuments references. Focused evidence belongs to `test/converter.test.mjs` and Xschema daemon Task mcp.
