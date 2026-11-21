# Unified command application

Read [host guidance](../AGENTS.md), [usage](README.md) and the [consolidation task](../../.controller/tasks/host-consolidation.task.md). Root workspace installs dependencies. `@dancingai/cli-host` owns the `dancingai` executable and compatibility `icomment` entry. `src/cli.mjs` dispatches public contract commands to `src/remote`, and file/history commands to `src/local`. Public domain contracts and behavior remain in packages.

Preserve existing local grammar, ENV precedence, output and exit codes, explicit original config/actor/physical target and unknown-effect identity. `src/contract/command.ts` delegates the compatibility service prefix to the same remote implementation. Contract help/catalog derive from canonical metadata; use SDK connections, never duplicate HTTP routes or private storage. File commands use the official client, CurrentFileResources and shared reading recipe. Help/offline imports acquire no providers. Imported entries are inert; main invocations own cancellation and await cleanup. Borrowed clients remain borrowed.

Original history/intent readers are independent and read-only; never replay old operations, parse private journals or create recovery sidecars. Packet offline publication retains checksum-verified original content and gap/integrity semantics. Source import/inspect remain preview-only. Preserve closed fixtures byte-for-byte. Use temporary stores/listeners and root build/test commands, with no deployment, system registration or user-data access.

`test` owns local scenarios; `test:remote` owns public API/watch/receiver; `test:integration` selects current files and retained-history integration. Receiver-specific constraints stay in `src/remote/receiver/README.md`.
