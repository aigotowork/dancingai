---
scope: stable-module-design
module: shared
status: accepted
owner: shared
source_of_truth: ../.controller/structure.md
related:
  - ../../../.controller/phases/phase-04-hook-state.md
  - ../../../.controller/phases/phase-07-review-issues.md
  - ../../../.controller/phases/phase-08-anomalies-adapters.md
  - ../src/safe-serialize.ts
  - ../src/contracts/serialized-value.ts
  - ../.controller/requests/REQ-20260809-001-runtime-react.md
  - "../../runtime-react/.controller/requests/RESP-20260809-001-shared-hook-preview.md"
last_updated: 2026-08-09
---

# Safe Serialization

`safeSerialize` is the Shared-owned boundary for on-demand Hook and adapter
previews. It accepts `unknown` and returns only the recursive `SerializedValue`
shape. It does not discover Hooks, execute adapters, retain state, define RPC
schemas, or decide feature-specific redaction policy outside its option surface.

The accepted Controller [design](../.controller/safe-serialize-design.md) remains
historical implementation evidence. The package [structure model](../.controller/structure.md)
owns the current marker and one-pass handoff decision; this page is the stable policy and
routing entry for maintainers and consumers.

## Contract

```ts
safeSerialize(value: unknown, options?: SafeSerializeOptions): SerializedValue
```

Supported input categories are JSON-safe primitives, arrays, plain records, `Date`,
`RegExp`, and `Error`. Unsupported or host-sensitive values become explicit markers;
the result is JSON-safe and contains no live object reference.

### Limits

| Option | Default | Effect |
| --- | ---: | --- |
| `maxDepth` | 4 | Nested containers at or beyond the limit become `max-depth` |
| `maxArrayLength` | 50 | Emit at most this many array items before an array truncation marker |
| `maxObjectKeys` | 50 | Emit at most this many sorted own enumerable keys |
| `maxStringLength` | 2,000 | Keep this prefix and append `...[truncated]` |
| `maxTotalNodes` | 500 | Aggregate value visits for one call, including the root |
| `redactKeys` | built-in sensitive-key patterns | Custom patterns replace the defaults for that call |

Limits normalize to finite, non-negative integers by flooring and clamping. The
aggregate budget is consumed once per value visit. When it is exhausted, traversal
stops at the next value boundary with a `max-total` marker. This bounds nested
breadth as well as each container.

## Marker Grammar

Markers are compact objects using the current `$type` key. Values shown in the
`value` column are truncated by the string limit when applicable.

| Condition | Marker |
| --- | --- |
| `undefined` | `{ $type: "undefined" }` |
| `bigint` | `{ $type: "bigint", value: "..." }` |
| `symbol` | `{ $type: "symbol", value?: "description" }` |
| function | `{ $type: "function", value: "name" }` |
| non-finite number | `{ $type: "number", value: "NaN" | "Infinity" | "-Infinity" }` |
| DOM-like object | `{ $type: "dom-node" }` |
| `Date` | `{ $type: "date", value: "ISO string" | "Invalid Date" }` |
| `RegExp` | `{ $type: "regexp", value: "..." }` |
| `Error` | `{ $type: "error", message: SerializedValue, name: SerializedValue }` |
| unsupported object kind | `{ $type: "unsupported" }` |
| depth boundary | `{ $type: "max-depth" }` |
| active-ancestor back-edge | `{ $type: "circular" }` |
| throwing property or object operation | `{ $type: "unreadable" }` |
| aggregate budget exhausted | `{ $type: "max-total" }` |
| redacted key | `{ $type: "redacted" }` |
| array over `maxArrayLength` | `{ $type: "truncated", value: "N items" }` |
| raw record containing `$type` or `$truncated` | `{ $type: "record", entries: [{ key, value }], truncated?: "N keys" | { $type: "max-total" } }` |
| ordinary record keys omitted | own `$truncated` property with `"N keys"`, or a `max-total` marker |

Function names come only from an own data descriptor with a string value; accessor
or non-string names become `anonymous`. Previewing a callable never reads its
properties through a getter or coerces a callable name into text. A throwing
metadata descriptor follows the existing `unreadable` failure boundary.

Keys are sorted lexicographically for deterministic output. Record results define
properties as own data properties, including a source key named `__proto__`.

`SerializedValue` explicitly distinguishes `SerializedMarker` from `SerializedRecord`.
`$type` and `$truncated` are reserved raw-record keys: if either appears in caller data,
the serializer emits the `record` marker and preserves all caller keys as sorted entries.
An output `$type` therefore always belongs to the serializer, while ordinary serializer
truncation metadata remains an own `$truncated` property.

Markers retain a read-only `string -> SerializedValue` index for compatibility with bounded
generic preview walkers. Their declared discriminants and payload fields remain the only marker
contract; consumers must still narrow or validate marker-specific fields before interpreting them.

`SerializedRecord` retains its stable `string -> SerializedValue` index and excludes `$type` from
ordinary record construction. Its emitted declaration separates the recursive index interface
from the `$type?: never` intersection so strict consumers compile it with either
`exactOptionalPropertyTypes` setting.

`safeSerialize` is deliberately not idempotent. Marker-looking input is treated as raw
caller data and encoded through the reserved-record form. Every producer must serialize a
raw value exactly once, then pass the immutable preview through copying or validation only.

## Redaction and Failure Isolation

Built-in key patterns cover password, passcode, secret, token, API-key,
authorization, and cookie names. A key is matched before its property is read, so a
redacted getter is not invoked. Caller-supplied regular expressions are cloned with
global/sticky state removed; malformed patterns are ignored and stateful callers do
not change behavior between keys or calls.

Cycles are tracked only along the active ancestor path. Repeated non-cyclic shared
references can be represented again; back-edges become `circular`. Every branch is
isolated: a throwing getter, proxy operation, unsupported class instance, DOM-like
value, function, symbol, bigint, or non-finite number cannot throw across the Shared
boundary or discard sibling values. Thrown messages are never emitted.

The platform may materialize a Proxy `ownKeys` result before Shared can apply
`maxObjectKeys`; emitted keys and property reads remain bounded after that platform
step. This is a contained runtime limitation recorded in Controller status, not a
reason to expand Shared's lifecycle or trust boundary.

## Data Flow and Non-goals

```mermaid
flow LR
  A[Raw Hook or adapter value] --> S[safeSerialize once]
  S --> P[Immutable SerializedValue preview]
  P --> H[Runtime React state]
  P --> E[Evidence or adapter consumer]
```

Shared owns the conversion and bounds. runtime-react owns Hook discovery and must
not feed an already serialized value through the serializer again. Runtime-core,
runtime-browser, runtime-visual, overlay, adapters, and protocol own their own
collection, retention, transport, and validation responsibilities.

## Verification and Change Routing

Focused checks are:

```text
pnpm exec vitest run packages/shared/test/safe-serialize.test.ts
pnpm --filter @dancingai/shared typecheck
```

The behavior suite covers cycles, depth, per-container and aggregate budgets,
long strings, sensitive keys, getter/proxy failures, DOM/function filtering,
unsupported objects, JSON round trips, deterministic ordering, special keys, and
stateful custom redaction patterns, including reserved-key collision and intentional
non-idempotence. The serialize-once Hook handoff is closed through
[`REQ-20260809-001-runtime-react`](../.controller/requests/REQ-20260809-001-runtime-react.md)
and the accepted
[`RESP-20260809-001-shared-hook-preview`](../../runtime-react/.controller/requests/RESP-20260809-001-shared-hook-preview.md),
with Runtime React typecheck and focused regression evidence passing.

Route Hook handoff changes to runtime-react, wire shape changes to protocol, and
feature collection changes to the owning package. Change Shared's marker or limit
policy only through the [module Controller](../.controller/README.md) and an
authorized source task; do not add a cache, adapter lifecycle, or framework type here.
