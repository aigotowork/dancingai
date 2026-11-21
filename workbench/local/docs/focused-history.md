# Current work and original history

The root `pnpm workbench` launcher and local Node profile open current file roots and separately selected historical copies. Startup requires no old Project, Actor, initialization plan or write provider. No missing-service fallback loads the old bootstrap.

Run `pnpm build:workbench` from the repository root after preparing the public packages. Start using:

```sh
node workbench/local/dist/main.js --config /absolute/focused.json
```

The earlier `dist/focused/main.js` path is an alias of the same CLI. `--help` loads no configuration and opens no services. The configuration file is explicit and absolute; no discovery or default file exists:

```json
{
  "port": 0,
  "ui": "/absolute/workbench/local/ui/dist",
  "roots": [{"directory": "/absolute/current-workspace"}],
  "history": [{
    "sourceId": "original-release-copy",
    "backend": "sqlite",
    "dataDirectory": "/absolute/stopped-store-copy",
    "projectId": "original-project-id"
  }],
  "recovery": []
}
```

| Setting | CLI / ENV | Configuration / default |
| --- | --- | --- |
| Config path | `--config` / `ICOMMENT_WORKBENCH_CONFIG` | Required; previous `ICOMMENT_FOCUSED_CONFIG` remains a lower priority alias |
| Current roots | `--roots` / `ICOMMENT_WORKBENCH_ROOTS` | `roots` or version-1 `sources`, JSON array; `[]` opens no current service |
| Original history copies | `--history` / `ICOMMENT_WORKBENCH_HISTORY` | `history`, JSON array, default `[]`; `[]` opens no history source |
| Original action copies | `--recovery` / `ICOMMENT_WORKBENCH_RECOVERY` | `recovery`, JSON array, default `[]` |
| Built UI directory | `--ui` / `ICOMMENT_WORKBENCH_UI` | `ui`, absolute path; default root-built local UI |
| Loopback port | `--port` / `ICOMMENT_WORKBENCH_PORT` | `port`, integer 0–65535, default 0; 0 allocates a port |

Precedence is configuration < ENV < explicit CLI. Arrays replace lower values; they do not merge. CLI/ENV arrays use JSON strings. Invalid explicit values fail before services open. Example override: `node dist/main.js --config /absolute/focused.json --port 0 --roots '[]'`.

SQLite history must be a stopped checkpointed copy with no nonempty WAL/journal. Configure at most sixteen distinct history source IDs. A source ID is stable host configuration; a same-named project or later version is never substituted. The public reader has finite metadata and byte limits stated in its README. SIGINT/SIGTERM stops admission, drains accepted calls, closes intent readers/current services/history readers and reports `closed`. Startup or closure failure exits 1; clean shutdown/help returns 0.

`/current` retains exact file scope and discussion; `/reviews` composes public collection, detail, composer, human handling and `FeedbackSharingWorkspace` for review organization, explicit submission and fixed reading. The service reads fixed manifests before fetching selected attachment bytes. `/history` composes the same public historical client/UI as the common Workbench; it does not query current files, fetch external references or execute old commands.

Original `/projects/:project/{review,resources,verification,packets}` and `/projects/:project/packets/:packet` routes remain addressable. Source selection preserves project, Review/annotation/resource/revision filters and Packet item. Users choose exact saved versions; unavailable identities stay visible. `/history?...` can retain source + snapshot so a changed copy cannot silently replace the basis. A history-only configuration opens history at `/`; a recovery-only configuration opens original operations.

## Read an original unknown operation

Add a closed copy of the original Workbench action directory. This directory contains its original `.native.json` family, including adjacent dispatch/receipt/rejection files. `target.dataDir` remains the original provider identity; `directory` and the linked history's `dataDirectory` may be copied locations:

```json
{
  "sourceId": "original-actions",
  "directory": "/absolute/closed-workbench-journal-copy",
  "target": {
    "backend": "sqlite",
    "dataDir": "/absolute/original-provider",
    "projectId": "original-project-id",
    "actor": {"kind": "user", "actorId": "original-user-id"}
  },
  "historySourceId": "original-release-copy"
}
```

Supply the complete original Actor including any original fields, not a newly invented account. `historySourceId` is optional: without it the original plan and local outcome remain readable while provider observation is explicitly unavailable. The host configuration binds this history copy to the original target; browser input cannot choose filesystem paths. At most sixteen recovery sources, 3000 directory entries, 1 MiB per file and 16 MiB total per source are allowed; optional `limits` may lower these bounds.

Open `/recovery`, then select the exact reference. The URL retains source/reference/digest; a changed original plan refuses the old digest. Local dispatch/outcome and the provider receipt are separate observations. Missing receipts remain unknown. No prepare/execute/resend, recovery sidecar write or conversion to a new current request is provided.

The same page can explicitly read/export the original browser's retained Review commands/drafts and discussion input. This bounded local view leaves keys and raw values unchanged and does not upload them or treat them as receipts. Browser storage belongs to its original origin/profile; session input also belongs to its original tab. Keep that origin when reading it. A different origin cannot discover or migrate it.

Old `icomment.local/1` files and `--session`/`--journal` are rejected as normal launch inputs with new usage guidance. Original fixed products/configuration/data remain unchanged. Their earlier implementation tests and evidence retain their original scope; they are not normal default consumers.

Validation: history tests compare actual provider copies and existing stopped stores. `test/default-process.test.mjs` runs the actual manifest bin under a loader that rejects the old mutable runtime, tests real closed journal copies/receipts, restart and signals. `test/focused.test.mjs` verifies original bytes/deep links, public sharing and common API composition. Set `FOCUSED_BROWSER_EVIDENCE` to an absolute owned directory for actual Chrome. All temporary providers/listeners/browser contexts close in cleanup hooks.
