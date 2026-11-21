# Inspection client connection

Read [Inspection](../AGENTS.md), [usage](README.md), [authentication/lifetime](docs/authentication.md), and the [bound Task](../../../.controller/tasks/v1-migration/inspection-page-host.md).

`src/contracts.ts` owns the public required transport/error port. `src/websocket.ts` owns its browser implementation and cleanup. `src/message-reader.ts` owns bounded ordered decoding; `src/authentication/` owns trusted input and correlation validation. `src/index.ts` alone publishes the deliberate package contract. Do not add UI, Client/Runtime lifecycle, selected-session authority or application discovery policy here.

Keep existing public names/Error identity and canonical Protocol validation. Preserve bounded queues/deadlines, no automatic mutation replay, exact authenticated scope, safe failure messages and terminal cleanup. Existing transport/authentication regression suites and actual page host are consumers; run affected checks only. Host approval and authentication setup remain external responsibilities.
