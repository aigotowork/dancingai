# Original CLI import batch reader

`@icomment/sources/cli/history-reading` exports `openCliImportHistory({directory,target,limits,verifyReceipt})`. This reads only the separate `icomment.cli-import/1` plan, `icomment.cli-delivery/1` progress and exact frozen bytes. It does not parse Product action plans or Capture SQLite. The original producer still consumes the single extracted `journal-reading.ts` parser.

The batch encodes Project and complete Actor, but does not encode provider backend/dataDir. The host must supply that original target from original configuration. Results explicitly label `targetEvidence: 'host-supplied'`; the copy directory never becomes provider identity. `maxEntries/maxBytes/maxFileBytes` are finite and required.

`inspect()` returns original plan/state; `bytes(index)` returns checked frozen bytes; `observe(index,{target,lookup})` verifies the original command receipt with the host-bound canonical verifier. Graph normalization/redaction facts are preserved, and the original manifest's digest/length/representation/mediaType are compared exactly. Local unknown and provider recorded are separate observations. `close()` revokes admission and drains borrowed lookups.

Existing writer.lock, unknown files, mismatched envelopes/keys/full Actor/graph/bytes or budgets fail without modifying originals. No apply, resume, new key, writer acquisition or sidecar mutation is exposed. Actual old producer and CLI consumer tests cover frozen bytes and retained receipts.
