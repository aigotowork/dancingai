# Original Feedback history reading

`@dancingai/feedback/history-reading/node` opens one explicitly selected v1 provider copy with `openFeedbackHistory`. The portable `/history-reading` entry exports its canonical contracts. There is no dependency on old application handlers, `openFeedbackRuntime`, Storage providers, journal recovery or archived source.

The host selects `sourceId`, backend, absolute `dataDirectory`, and original `projectId`. It owns local read authority; an old Actor name does not authorize access. Use a stable trusted directory. SQLite must be a closed, checkpointed copy: nonempty WAL/rollback journal is refused. The reader uses immutable/read-only SQLite and closes its SQL connection before returning. Filesystem reading verifies the complete bounded commit chain and all selected generation checksums; it never falls back to an earlier valid commit.

```ts
const opened = await openFeedbackHistory({
  sourceId: 'original-r9-copy', backend: 'sqlite',
  dataDirectory: '/explicit/copied-store', projectId: 'original-project',
});
if (opened.status === 'available') {
  const history = opened.value;
  try {
    const page = history.list({kind: 'review', limit: 100});
    // Use a returned exact address; never replace a missing version with latest.
    const exact = history.read({kind: 'annotation', id: 'original-id', version: 2});
  } finally { await history.close(); }
}
```

Opening pins metadata with default finite limits (64 MiB total metadata, 20,000 rows, 10,000 commits). Listing has stable offset pages of at most 200 records. Reading requires kind/id/version. `head({kind,id})` or `list({versions: 'heads'})` explicitly reads the original provider head in this pinned copy: SQLite uses its stored heads table, filesystem uses its original maximum-version rule. This never selects a current live value or substitutes a head for a missing exact version. `review` preserves submitted order and missing version slots. Draft membership has only original IDs and does not invent frozen versions. Packet values retain original fixed items, source snapshot, discussion and capture gaps. Current thread versions and decision records remain separate historical facts. `evidence` requires reachability from an exact annotation, Packet or decision; bytes are read only on request (16 MiB default), with original binding, manifest, length and digest checks. External content is data, never fetched. Missing, unsupported schema, integrity failure and budget refusal are distinct results.

`receipt` observes only the complete original actor/operation/mutation key. Recorded payloads retain original signature and retention date; absent means unknown, never not-executed or safe-to-retry. The reader offers no execution method. `close` stops future admission and drains accepted evidence reads.

```mermaid
flowchart LR
  Host[Focused host / explicit source authority] --> Reader[history-reading/node]
  Reader --> Format[bounded v1 format decoding]
  Reader --> Core[public pure historical values and validators]
  Format --> Copy[original provider copy]
```

The retained Core dependency currently uses public `parseContract`, `canonicalJson`, JSON guards, `summarizeEvidence` and `validateEvidenceManifest`, plus historical value types. It is a pure compatibility dependency, not an archive permission for the Core package. A separate minimal value/validation leaf remains a coordinated Core ownership decision. No conversion to current feedback or new fixed shares is implied.

Verification: `node --import ./test/history-reading/deny-legacy.mjs --test test/history-reading/provider.test.mjs` after application build. [Pinned original fixtures](../../test/history-reading/fixtures/README.md) retain actual closed producer bytes and original facts with source/version/SHA provenance. Daily tests verify/copy those bytes and read or damage only disposable copies under a guard rejecting old mutable modules. The producer is no longer part of the test graph. This does not establish support for every retained fixed product path, external consumer or original private pending journal.
