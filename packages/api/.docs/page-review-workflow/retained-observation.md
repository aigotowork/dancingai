# Retained observation to shared feedback

This is the working model for the [page review Task](../../../.controller/tasks/v1-migration/page-review-workflow.md). It describes the selected bounded scenario and its callable provider boundaries; the Task records integration and consumer evidence.

Reader feedback (2026-09-29) identified that the developer-first entry did not explain the user journey, and that “page-review” could suggest the complete page-review lifecycle. The [user guide](../README.md) now explains the implemented retained-observation-to-feedback scope, its place in that lifecycle and the Workbench steps. The [workflow overview](../../README.md) explains the directory's responsibility and its relationship to capabilities, apps and products.

Follow-up feedback asked who calls the package, how an actual UI design review starts, what its criteria are and how multiple workflows are selected. The [UI design review walkthrough](ui-design-review.md) separates review methodology, observation tools and executable handoff; the overview records caller roles and explicit multi-workflow composition. Current source wiring in `apps/api/src/application.ts` confirms host-owned composition. The broad package name remains a discoverability limitation: this package does not implement a complete design-review task, and the directory has no automatic workflow discovery or runner.

## Scenario and authority

A user selects one retained inspection Issue at an exact project/session/Issue revision, writes a feedback body, examines archived evidence and gaps, then explicitly saves normal shared feedback. It does not capture a live page. Inspection owns the retained observation, its professional evidence references and limitations. Feedback owns the new Annotation, graph, Thread, source binding, durable external key and original receipt. The workflow coordinates the user intent and frozen input.

```mermaid
flowchart LR
  CLI[Page review CLI] --> Wire[Workflow HTTP client]
  Wire --> Host[Existing common API listener]
  Host --> Workflow[Page review intent]
  Workflow --> Inspection[Public retained inspection read]
  Workflow --> Feedback[Public feedback ProjectClient]
  Workflow --> Intent[Original workflow intent and delivery facts]
  Feedback --> Store[Existing feedback store]
  Workbench[Existing feedback discussion] --> Feedback
```

The host constructs the workflow over its existing provider instances and trusted project/full user Actor. An optional explicit configuration binds an already registered source, stable inspection authority and dedicated intent directory. No implicit source registration, fallback store, same-URL merge or second writer is allowed. The finite CLI consumer does not open domain stores. The delivered Workbench selection, preview and recovery UI is documented in its [experience model](../../../apps/workbench/.docs/page-review.md).

## Identity and evidence decisions

| Fact | Owner and intended mapping |
| --- | --- |
| Project + full Actor | Verified host binding; requests cannot switch them |
| Inspection authority | Explicit stable configuration, represented by the registered source connection; never inferred from a path or URL |
| Retained session + Issue ID | Exact external observation identity under that authority/project |
| Issue revision + captured trace | Frozen evidence/provenance, compared by feedback's accepted semantic mapping |
| Feedback identity | Allocated and returned by normal `submitCapture`; one external identity per observation, not one per retry or Issue revision |
| New body/author | Explicit user body + trusted current full Actor; old annotation/author/status remain archived provenance |
| Page URL/component ID | Captured facts only; never current Document identity, live mount proof, or authorization |
| Issue `resolved` | Archived observation fact, no feedback transition or human acceptance |
| Referenced screenshots/state/etc. | Not assumed durable. Archive only bytes/facts a public provider can supply; expose unavailable/unarchived references as explicit gaps |

The capture subject is a snapshot revision referring to the exact provider-owned UTF-8 JSON text (`inline-text`, `application/json`) with its verified SHA-256 byte digest and a whole-resource target. The prepare preview exposes this exact text for review. Snapshot completeness and unavailable professional assets remain separate facts. Each unarchived professional reference becomes a missing context slot plus an explicit gap; no selector or live Document identity is invented. The true archive clock supplies graph timestamps while every upstream timestamp entry is null; original times remain inside the archive. The named mapping is `inspection-retained-observation/1`, source type `inspection.retained-observation`, signature profile `external-import/1`.

## Intent and recovery model

| Stage | Permitted effects and recovery |
| --- | --- |
| Prepare | Read exact retained observation; reject stale revision/scope or unavailable record; freeze source/body/evidence/gaps/original mutation in a durable plan; no feedback entity write |
| Confirm | Caller supplies the prepared digest and explicit gap consent; changed bytes/Actor/store/source reject before dispatch |
| Execute | Record delivery admission before exactly one original submit; feedback commits normal entities plus external binding atomically |
| Unknown | Preserve original mutation and frozen request; canceled/failed transport is not rollback; repeated execute routes to recovery |
| Recover | Verify only the original receipt against feedback's canonical verifier; do not recapture, change IDs or silently resend |
| Receipt absent/expired | Evaluate the frozen request with feedback’s canonical evaluator. A matching active permanent fingerprint returns `reconciled` with the existing Annotation identity; this is distinct from a verified original receipt. Unavailable or mismatched bindings remain `unknown`, without resend |
| Confirmed/rejected | Retain exact authoritative result; local record-write failure must not erase a known commit |

References may expire after preparation; already archived data stays frozen. If professional bytes are missing before preparation, the user must see and explicitly accept the resulting gaps or decline. A newer Issue revision requires a new explicit review of intent; the stable external key prevents a second annotation from silently substituting for an update.

## Contract and mechanism choices

Feedback public [`ProjectClient`](../../../capabilities/feedback/clients/src/index.ts) and [`CaptureGraph/SubmitCapture`](../../../capabilities/feedback/clients/src/capture.ts) supply capture, source, historical queries and receipts. Public `verifyCaptureReceipt` supplies canonical receipt proof. The shared `@icomment/sources/delivery/node` capture journal freezes exact requests, full store/project/Actor target and attachments. It uses bounded SQLite compare-and-set delivery admission; Browser capture is another real consumer of the shared portable no-replay coordinator. This is an operation journal, not a second feedback store.

Inspection public [`LocalInspectionService`](../../../capabilities/inspection/server/src/local-binding.ts) provides retained trace reads; its [`Protocol`](../../../capabilities/inspection/protocol/README.md) owns guards and availability. Its `createRetainedReader({authorityId, projectId})` reads a canonical copied archive after Runtime disconnection; binding admission/drain owns its lifetime.

The existing `getIssueTrace` facade requires a live authorized session through `StorageCoordinator`; it cannot be called with a stale session as if the ID were authority. The workflow therefore uses only the deliberate trusted-host retained reader scoped to the verified project; no private-storage bypass is allowed.

The remote operation model is finite: prepare a selected retained session/Issue/expected revision and explicit body under an original UUID; inspect the saved preview; execute that UUID with its exact digest and gap consent; or recover that UUID. Transport requests never carry an Actor, arbitrary data path, replacement source or page URL. The same-process `@dancingai/page-review` library borrows canonical domain services. The API application's `page-review` CLI and Workbench consume its mounted HTTP operations through the public client.

Reuse the common host's Node HTTP security/lifecycle and OpenAPI/openapi-typescript/openapi-fetch/Ajv toolchain for the remote boundary. Application HTTP operation schemas join its existing authoritative OpenAPI and generation chain; explicit transport mapping calls the workflow's typed contract and contains no business decisions. This avoids a duplicated generator or a workflow dependency on application internals. No generic RPC, DI container, workflow engine or root package manager is justified by this one finite intent.

Acceptance requires real inspection retention and real feedback providers, a concrete CLI invocation, normal feedback query/discussion visibility, duplicate and changed-input conflict, interruption/recovery, and a genuine missing/expired-evidence path. Mock delivery faults may wrap real providers but cannot establish the integration alone.


## CLI interface model

The API application owns `harness-page-review <prepare|inspect|execute|recover>`. No subcommand or `--help` prints help without network/file/provider effects. Global options may appear before or after the command. Results are JSON on stdout; concise errors use stderr. Exit 0 means prepared/committed/reconciled, 2 rejected/not-dispatched/invalid input, and 3 unknown/unavailable. A transport failure during execute must be followed by inspect/recover of the original reference.

| Scope | Input | Type/default | ENV/config |
| --- | --- | --- | --- |
| Global | `--origin` | Exact loopback HTTP origin; unset | `HARNESS_PAGE_REVIEW_ORIGIN`; no config file |
| Every operation | `--reference` | Original operation UUID; unset, never generated silently | Explicit operand only |
| Prepare | `--session`, `--issue`, `--revision` | Retained session/Issue IDs and positive integer revision; unset | Explicit selection only |
| Prepare | `--body-file` | UTF-8 file, 64 KiB maximum; unset | Explicit new feedback content only |
| Prepare | `--review` | Existing feedback Review ID; omitted by default | Explicit intent only |
| Execute | `--digest` | Exact prepare digest; unset | Explicit confirmation only |
| Execute | `--accept-gaps` | Boolean control, false by default | Invocation consent only, never ENV/config |

Prepare freezes and displays the archive/body/gaps. Inspect redisplays the original preview. Execute confirms that exact digest and consent. Recover queries original receipt or permanent fingerprint without rereading Inspection. The host profile owns stable authority/source/journal/storage/Actor settings; the CLI cannot override them.
