---
schema: document
description: File-query distribution selected separately from XMD executable payloads.
---

# File-query runtime distribution

See `products/.controller/distribution/task.md`. UI Preview genuinely uses `createFeedback({storage:{kind:'files'}})` and xschema discovery/reverse queries. Those are retained. The generic xschema package also declares XMD's gpt-tokenizer and now includes prebuilt standalone executables containing their own dependencies. Copying the entire package puts unrelated CLI payloads inside every host.

`products/local-workbench/query-runtime.mjs` selects the original compiled query runtime/resources, removes the XMD export/tokenizer and standalone archives, and preserves query module URLs, worker files, schema, templates and definitions. UI Preview, Workbench, Feedback CLI/MCP, Native and Editor share this product rule. The source xschema package and other tools' distribution stay owned by their existing agent. This does not substitute a new query implementation or remove Feedback's persistence/query behavior.
