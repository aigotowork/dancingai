# Feedback HTTP API

This reference describes **Portable Feedback, feedback-service/v5**, not the in-page Inspection object API, native oRPC transport, legacy Inspection issues or the separate hosted project RPC. Use the [task recipe](../guides/feedback-workflow.md) for a complete curl workflow; use the [generated operation index](feedback-operations.md) to select an operation and the [OpenAPI document](feedback.openapi.json) for exact fields.

## Endpoint and identity

The handoff supplies a canonical service endpoint, including its mount and trailing slash, for example `https://feedback.example.com/projects/acme/`. Append `api/v1/feedback-service/discovery`; do not discard the project mount or infer a port from the page URL. The OpenAPI paths start with `/api/v1/feedback-service/`; set an OpenAPI client's server base to the handed-off endpoint, retaining its mount.

Feedback operations take JSON POST; discovery, feedback, resources and attachment reads also have GET forms. Binary upload uses `POST attachment-upload`; `GET attachment-upload?requestId=…` checks the original upload result. `attachments` returns a JSON download with `bytesBase64`; `material` serves the uploaded original as a file under the host's access policy.

```bash
# Replace this example with the actual handed-off endpoint.
DANCINGAI_ENDPOINT='https://feedback.example.com/projects/acme/'
curl --silent --show-error --fail-with-body \
  -H 'Content-Type: application/json' --data-binary '{}' \
  "${DANCINGAI_ENDPOINT}api/v1/feedback-service/discovery"
```

For a protected host, add the credential that host supplies before executing discovery. The [full recipe](../guides/feedback-workflow.md) demonstrates a bearer header, exact endpoint/protocol checks and saving requests/results. Authentication can use a host session, bearer, public access or native authority. OpenAPI therefore shows an optional bearer alternative; it does **not** promise anonymous access. Host authorization and discovery capabilities determine admission. Native `history:read`/`issue:write` metadata are capability hints, not universal bearer scopes for every deployment.

| Header | Meaning |
| --- | --- |
| `Content-Type: application/json` | Use for JSON operations. The selected host applies its JSON budget. Compressed bodies are not accepted. |
| `Content-Type: application/octet-stream` | Use for `POST attachment-upload`. The body is the original file, up to 8 MiB. |
| `x-feedback-upload` | Percent-encoded JSON descriptor for a binary upload: `requestId`, `name`, `mediaType`, `byteLength` and optional `sha256` (64 hexadecimal digits). Set `purpose: "context-image"` for a Context visual. |
| `Authorization: Bearer …` | Use when this host requires its HTTP credential. Operator secrets and one-use WebSocket tickets are not substitutes. |
| `x-feedback-server-id` | Required on POST except discovery; copy `server.id` from discovery. GET convenience reads do not require it. |
| `x-feedback-actor-id` | Optional identity fence from `actor.id`; recommended to avoid acting after an identity change. Neither identity header authenticates the request. |

Check the discovered endpoint/protocol/server/actor and confirm the single `project.id`. Preserve `conversationId`, `feedbackId`, `resourceId` and Context addresses exactly as opaque provider strings. Do not normalize, URL-decode or turn them into server filesystem paths. GET query parameters must be encoded as query values. Runtime validation additionally enforces canonical references, UTF-8 byte bounds, unique markers and semantic constraints that JSON Schema cannot completely express.

The endpoint selects the project; do not include `spaceId` in a JSON body or query. When passing a retained Context reference into a write, include the original `projectId` in the reference. Submit credentials can create feedback and check their own requests or materials. Use a manage credential for queues, feedback detail, replies, and status changes.

Upload materials independently and save each result before sending a feedback write. Pass the returned `attachment.resourceId` in `attachmentRefs: [{resourceId}]` for create, reply and each submitted comment. The reference must belong to the selected project and submitting actor. A lost upload response does not authorize a second upload or feedback write; look up the same upload ID and proceed only after a saved result. `uploadAttachment` and `lookupAttachmentUpload` are the SDK entry points.

## Request recovery and project admission

Each project claims a request ID once across create, batch submit, reply, status, handling, material uploads and build closure. Use a new ID for each new operation. Exact repeats by the original actor return the original result or the currently known steps. A different actor, operation or input gets a request conflict and performs no write. A different project may use the same ID. Context import, source publication and Native Inspection keep their own contracts.

After a lost response, look up the original ID. A found receipt can still contain unknown steps. An empty lookup never authorizes replay. Native reply receipts include sequence and Response steps. Handling and bulk closure compare the exact original logical comment at the final status write; if a handling record already exists when a conflict occurs, its saved step remains visible.

The SDK withdraws admission for expired credentials and changed server, actor or project identity. A refused operation, unreadable object or stale review leaves the project and its links available. Page can move uncertain submissions to **转入待核对** and continue drafting; the original project's **反馈记录** is the lookup entry.

Protocol v5 requires matched server and client packages and a new data instance. Keep existing project URLs. There is no migration or old receipt lookup.

## Results and effects

An Annotation is an independently handled comment; a Conversation is a Review with ordered Annotation members; a Response owns its own reply materials. A Runtime session ID, browser draft ID or material marker is not a persisted Feedback identity. Read members and their observation evidence before acting; status belongs to each Annotation, not to the entire conversation.

| Result family | Interpretation |
| --- | --- |
| `create`, `reply`, `status` | Inspect `state: saved/refused/unknown`. A saved reply does not change status or establish verification. |
| `submit`, `report-handling`, `decide-handling` | `state: returned` means a domain result was returned. Inspect its `ok`, steps and complete/partial/unknown effects; HTTP success alone is insufficient. |
| Read/query operations | Preserve native `ok`, read validity, coverage, truncation, omissions and unavailable materials. There is no universal success envelope for every operation. |
| `request` | Look up the original immutable request. Found/unknown/not-found are observations; none authorize replaying a dispatched write. |

Save the complete request before dispatching a write. Keep its requestId, actor, operation and input together. On timeout, interruption or unknown/partial effects, query `request` and observe current facts; do not generate another requestId to repeat the same intent. Replies, processing reports, review decisions and bare status changes are separate facts. The [recipe](../guides/feedback-workflow.md) explains basis observation/comparison, reporting addressed and explicit confirm/reopen decisions.

Successful write responses echo `x-feedback-request-id`; successful authenticated responses can include `x-feedback-actor-id`. Responses use `application/json; charset=utf-8` and `Cache-Control: no-store`. Public GET reads may omit actor identity.

Use `readFeedbackSourcePositions` with the original `feedbackId` at its project endpoint to read retained per-marker locations. API lines start at 1 and columns at 0. A deployed page's generated position resolves only against its exact published project, build and script URL. Missing maps do not prevent saving or reading the feedback; repeat the location read after the matching build is published. This operation returns coordinates or an explicit reason, with no source text or map bytes.

Use `readSourceBuilds` (`POST /api/v1/feedback-service/source-builds`) at the project endpoint to list publication summaries. For an exact check send `buildId`; for subsequent list pages send the previous `nextCursor` as `cursor` without a `buildId`. `state: unconfigured` means the project has no registry. In an exact lookup an empty `items` and `unavailable: 0` mean the build has not been published; a nonzero `unavailable` indicates an unreadable record. Summaries include the first publication time (or `null` for legacy records), script count and optional commit. They contain no Source Map payload and do not establish which version is deployed.

Use `listFeedback` with `{filter: {sourceBuild: {projectId, buildId}}}` to find comments reported against that exact build in the admitted project, including builds whose maps have not arrived. New submissions may declare `sourceBuild` on each comment independently of `sourceCapture`; older comments match only if their retained generated coordinates include the build identity. This is reported application provenance, not an authorization credential or proof of deployment.

Use `readSourceBuildFeedbackProgress` with `buildIds` at the original project endpoint to get one count per build. When `complete` is false, these are observed lower bounds. A supplied `basis` covers just that build's uniquely associated open/addressed feedback. A status writer can confirm it with `closeSourceBuildFeedback` using the exact `build`, `basis`, `count` from `closable`, and a new `requestId`. If the candidate set changes, the service refuses before closing comments. Recover an uncertain result with `lookupRequest`; a partial receipt distinguishes confirmed closures, unconfirmed effects, and remaining members.

## HTTP failures

The HTTP binding uses `{ "error": "message-or-code" }` for transport/admission failures, distinct from a domain result returned with HTTP 200.

| Status | Caller response |
| --- | --- |
| 400 | Check JSON, content type/encoding, size and input constraints; validation failed before operation dispatch. |
| 401 / 403 | Missing/withdrawn authority or denied project/object/operation. A late authority recheck can fail after effects; reconcile dispatched writes. |
| 409 | Server/actor/observation identity changed. Rediscover the intended target and preserve the original request. |
| 503 | Original operation unavailable. Preserve and look up the original write instead of replaying it. |
| 404 / 405 | Unknown route or unsupported verb. Check the endpoint mount and canonical operation; this does not mean a domain object was absent. |

OpenAPI lists the binding's response body/identity headers and canonical operations. It does not describe every host-level proxy, CORS or TLS rejection. Neither OpenAPI validation nor `describe` grants permission or proves an effect completed.

## Contract ownership

The executable [project wire contract](../../packages/api/src/feedback-service/project-wire.ts) derives its operations from the shared [Feedback schema](../../packages/api/src/feedback-service/schema.ts). The [HTTP binding](../../packages/api/src/feedback-service/binding.ts) owns HTTP methods, headers and errors; its [generator](../../packages/api/scripts/generate-feedback-service.mjs) projects those policies. `packages/api/protocol/feedback-service.json` and this directory's `feedback.openapi.json` are byte-identical generated artifacts. OpenAPI payloads reference named `components.schemas`; recursive schema references are rebased to their containing schema, so the document resolves without external schema files. The separate hosted OpenAPI at `packages/api/protocol/hosted/openapi.json` describes project RPC/saved-record reads and cannot replace this portable contract.

Run `pnpm generate` after preparing native builds. `pnpm check:agent-docs` verifies generated Feedback artifacts and documentation links without rewriting files. The root [maintenance method](../maintaining-agent-docs.md) records source ownership, checks and the publication boundary.
