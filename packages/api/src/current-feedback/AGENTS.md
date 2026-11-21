# Current-file discussion binding

Read the [API entry](../../docs/SOURCE-AGENTS.md), [usage](../../docs/current-feedback.md) and [current Task](../../../../../my-harness/products/.controller/dancingai-improvements/tasks/current-discussion.md). `contract.ts` declares executable Zod/oRPC operations and borrows canonical Feedback schemas. Public types and source validators derive from those declarations. Build API before running `scripts/generate-current-feedback.mjs` or its `--check` mode to project protocol documents; validators are not generated.

The API binds only an explicitly supplied current-file workspace, scan and writer to one project generation. Do not initialize a Project, infer author authority, accept client roots, widen scan for a reply, or treat current content as an original receipt. Stop and drain the discussion binding before disposing its explicit provider. Unknown writes retain the original intent and never authorize replay.

Use fresh temporary projects for HTTP/provider tests. Workbench owns route state, rendering and return navigation. The finite Node factory and browser SDK are separate package entries; browser code never imports providers.

Current maintenance and acceptance belong to the [migration task](../../../../.controller/tasks/inspection-feedback-migration.md); original task links above are historical context.
