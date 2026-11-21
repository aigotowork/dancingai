# Closed Capture journal reading

Public `@icomment/sources/delivery/history-reading/node` exports `openCaptureHistory`; `/delivery/history-reading` exports its types. Supply an existing closed directory or consistent closed copy, the original complete `CaptureTarget`, explicit entry/byte/database budgets, and a host-bound canonical receipt verifier.

The reader opens `harness.capture-journal/1` through SQLite immutable/readOnly, validates supported tables, metadata, canonical intent digests, original command keys, full Actor/target, attachment bytes and local delivery state, then closes SQLite and pins values. Nonempty WAL/SHM/rollback files are refused. It never initializes, migrates, checkpoints, takes a writer lock or removes files.

`list` returns original references; `inspect` returns original facts; `observe(reference, {target, lookup})` borrows a separately admitted receipt-only source. A recorded provider receipt does not overwrite local unknown state. Missing/expired/unavailable receipts do not authorize resend. `close` revokes admission and drains pending observations without closing borrowed receipt resources. `source.directory` is the actual copy; `source.target.dataDir` remains original identity.

The pure original codec is shared with the retained writer in `../codec.ts`. Runtime dependencies are Node read APIs and public pure Core/Clients; no journal writer, coordinator or Feedback application runtime loads. Actual producer/copy/import-denial tests are `capture/test/history-reading/capture.test.mjs`.
