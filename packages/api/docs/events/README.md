# Event delivery mechanisms

`@dancingai/events` owns deterministic due checks, lease acquisition and fenced settlement with capped retries. The [public declarations](src/delivery.ts) define its complete in-process contract. It is one small package with no runtime dependencies, listeners, storage or process globals. Separate instances are simply caller-owned delivery records.

The [Events design system](.docs/README.md) discusses the module's broader value, project relationships, object-event and SQL subscriptions, and future options. Those proposals are separate from the delivery capability documented here; no new subscription API is currently exported.

```ts
import { claimDelivery, settleDelivery } from "@dancingai/events";

// In the domain's atomic transaction, after authorization/destination checks:
const claim = claimDelivery(current, now, freshToken, policy);
if (claim) await tx.put(claim);
// Commit before calling a publisher. After the attempt, in a new transaction:
const next = settleDelivery(latest, claim.leaseToken, completedAt, succeeded, policy);
if (next) await tx.put(next);
```

The snippet illustrates ordering; the host must supply transaction/publisher operations and handle a refused claim before attempting delivery. A transition result is a proposed next row, not evidence of a committed write. Input records are not mutated; opaque domain fields retain their original values and references. Validate persisted inputs and policy at the domain boundary: times are finite epoch milliseconds, attempts are nonnegative safe integers, policy bounds are positive safe integers, and retry maximum is at least the base. Each acquired attempt requires a fresh nonempty token. The I/O timeout must be shorter than its lease.

## Shared responsibility and actual adoption

[Inspection's dispatcher](../inspection/server/src/application/event-delivery.ts) is the real consumer. Its existing activity producer commits the activity and stable destination-bound delivery intents together. The dispatcher uses this package within the same repository, calls its existing publisher outside the transaction, then settles against the latest row. Inspection retains project authorization, retention withdrawal, destination revision checks, failure classification, operator retry, repository quotas and worker shutdown. There is no second store or producer.

Agent coordination retains its own [event model and publication](../agents/src/coordination/AGENTS.md). Its exact bigint event IDs, authoritative raw JSON, message authority and local postcommit reactions do not require a durable external delivery queue. A private domain event record is not promoted to a universal event envelope.

| Concern | Current guarantee and owner |
| --- | --- |
| Identity | Producers own source fact identity; delivery intent identity is distinct from its attempt token. Transitions preserve caller fields. |
| Payload/version | The producing domain owns payload validation and protocol version. This package neither parses nor serializes payloads. Inspection keeps its existing signed event protocol. |
| Order | No global, source-stream or completion ordering is introduced. Inspection selects its existing bounded due batch and attempts concurrently. |
| Durability | Pure functions are not durable. Inspection atomically persists activity + intent, claim and settlement in its selected repository. |
| Retry/duplicates | Expired claims may be reacquired. Lost responses or completion writes can cause repeated external effects. Finite retries can end in failed; there is no unconditional eventual delivery or exactly-once claim. |
| Fencing | Only the latest sending row with the matching token settles. Missing/deleted rows and stale tokens yield no write. Expiry alone does not fence the current worker until another claim replaces its token. |
| Replay | No historical replay API. Inspection's authorized retry preserves the original intent ID and resets its attempt budget; reading history does not dispatch. |
| Backpressure | No queue is allocated here. Inspection retains bounded batches, repository quotas, attempt timeouts, worker admission and shutdown drain. |
| Failures | Inspection owns failure categories and post-commit diagnostics. A publisher's success is delivery acceptance, not successful business processing. |

```mermaid
stateDiagram-v2
  pending --> sending: due + attempt budget / persist fresh lease
  sending --> sending: expired lease + budget / persist replacement token
  sending --> delivered: current token + publisher success
  sending --> pending: current token + failure + budget remains
  sending --> failed: current token + failure + budget exhausted
  failed --> pending: domain-authorized explicit retry
```

`sending` without an expiry remains non-reclaimable for historical compatibility. The caller classifies exhausted/disabled deliveries before claiming; domain-controlled rejection and retry remain outside this generic state machine. Removal and retention remain domain-owned, and late settlement never recreates a deleted row.

## Development and limits

Run `npm install`, then `npm test` in this directory. The test script compiles the public package and tests recovery/fencing traces via its package export. Inspection's existing delivery, publisher and retention tests provide repository and application evidence. See the [migration task](../../.controller/tasks/v1-migration/event-capabilities.md) for actual checks and shared-write ownership.

This is an embedded mechanism, not a delivered xevent platform. A future external event service needs an explicit source adapter, source-scoped identity, protocol schema/version, retention and cursor semantics, and durable duplicate handling. Agent integration must observe committed facts or use an Agent-owned transactional outbox, preserving exact IDs and payload bytes. That future slice must have a real consumer before adding an event envelope, broker or transport SDK.
