# Local Feedback receiver

This private host module persists local processing progress for one explicitly selected Feedback service and one explicitly selected Agents target. It does not own Feedback records, Agent Requests, Execution, credentials, or the remote listener.

This receiver is an optional reference workflow. Public CLI/SDK observation is also consumed directly by users' scripts, bots and plugins, which apply their own rules and dispatch to their own Agents. That subscription path requires neither this configured receiver nor our Agents Host, Team or Codex. Its independent consumer example belongs to the watch owner.

Under the [formal S5 reference scenarios](../../../../products/.docs/inspection-integration/scenarios.md#可选受控接收与实际执行参考r1r2), this module supplies optional R1 durable processing; the two-file real model trial is optional R2. The receiver's implementation, public configuration/Requests adapter and necessary recovery contribution are complete at their recorded evidence scope: public tarball recovery 9/9, configured composer 8/8, Client-only three-package clean install/public call/strict types, and independently extracted full CLI directory archive with real finite wiring. No necessary receiver implementation or targeted check remains known. These results do not establish model behavior or complete the whole Delivery.

R2 remains authorized and unexecuted. Its full Host preparation stopped at dependency-lock consistency before any Host, Team, Request or model started; the failed preparation is retained and there is currently no execution window. This does not revoke the two-file authorization or require configuration questions again. The recipe below remains available to integration. Completing this module's contribution neither claims R2 passed nor makes it a public C1–C7 prerequisite; future concrete receiver integration failures remain the original owner's repair responsibility.

The stable consumer seam is:

```js
import {openFeedbackReceiver} from './index.mjs';

const receiver = await openFeedbackReceiver({config, source, agent});
await receiver.receivePage({items, position, roundComplete, coverageComplete});
await receiver.processOnce();
await receiver.close();
```

The ordinary CLI uses `openConfiguredFeedbackReceiver({client, config, signal, env})` from this same index. `client` is the borrowed API Client already opened by the CLI. The composer imports `createPlatformClient` from the deliberate `@dancingai/agents-platform/client` export, checks the selected operator and Team role through public reads, and builds the source/Requests adapters. It does not require `options.openReceiver` or a custom factory.

A review template for that path is below. Replace every selected value before use; the port placeholder is intentionally not a runnable origin. It does not refer to the default Agents Server or an allocated listener.

```json
{
  "endpoint": "https://app.example/team/inspection/",
  "serverId": "selected-feedback-instance",
  "actorId": "selected-feedback-user",
  "spaceId": "review",
  "statuses": ["open"],
  "ruleId": "approved-maintenance",
  "author": "Maintenance receiver",
  "workspace": "/absolute/selected/business-workspace",
  "stateDirectory": "/absolute/separate/receiver-progress",
  "target": {"kind": "team-id", "teamId": "selected-team", "roleKey": "implement"},
  "agent": {
    "kind": "agents-requests",
    "endpoint": "http://127.0.0.1:<allocated-isolated-port>",
    "dataIdentity": "selected-agents-data-root",
    "access": {"mode": "operator-token", "tokenEnv": "SELECTED_AGENTS_OPERATOR_TOKEN"},
    "timeoutMs": 5000
  }
}
```

These values are placeholders; creating this configuration does not select any existing Agent. `operator-local` uses the Server's explicit loopback operator admission and forbids a token field. `operator-token` reads only the named environment variable; neither its value nor the environment is stored or sent in task material. Feedback authentication stays with the CLI's separately selected API connection. No credentials, grant files, Server roots, or user settings are auto-discovered or modified.

The configured path initially supports an exact Team ID and role key. Each admission rechecks `/actor` and the original role `work-execution-configuration`, requiring the same data identity, operator access, ready configuration and selected cwd. Public Session observations currently lack proof of its original workspace, so this composer rejects `session-id` with `AGENTS_SESSION_WORKSPACE_UNAVAILABLE`. The lower-level adapter can still consume an explicitly authorized Session through a host's public authorization callback. The configured path uses original operator Requests; a participant client remains a separate, explicit low-level mode and never falls back to operator credentials.

`config` requires `endpoint`, `serverId`, `actorId`, `spaceId`, a nonempty `statuses` selection, `ruleId`, `author`, an exact `target`, and separate absolute `workspace` and `stateDirectory` paths. There are no defaults for an endpoint, Agent, workspace, state path, or credentials. `target` is either `{kind: 'session-id', sessionId}` or `{kind: 'team-id', teamId, roleKey}`. Optional `observationLimits` follows the native `maxItems`/`maxScanned`/`maxBytes` bounds. The `agent` adapter identity and workspace must match this configuration before the receiver opens its database.

`source` is a public Feedback client adapter. Its `scan` method maps one finite `observeCurrent` page into `{items, position, roundComplete, coverageComplete}`; each item contains the complete bounded input needed for dispatch. `read`, `decisionBasis`, `sendReport`, and `lookupReport` use the same public Client and retain the original Feedback request identity. `agent` is a public Agents Client adapter. `createAgentsRequestsAdapter` uses the original generated Requests routes for its explicit authority, original operation/continuation reads and public `/work-executions/by-request/{requestId}` evidence. Ordinary CLI configuration supplies the public Client itself; an unavailable export raises `AGENTS_PUBLIC_CLIENT_UNAVAILABLE` before any dispatch.

The inbox has two SQLite files: a lifetime exclusive ownership lock and the progress database. The lock makes a second receiver for the same state directory fail before it can scan or dispatch. A page, its accepted inputs, and its position commit in one transaction. An invalid/unavailable body is saved as blocked with its original address; a failed page transport cannot advance the position. Even a complete round is not a snapshot: absence never proves deletion or leaving the status selection. Only direct reading can establish an observed status exit. The database retains immutable local work identity, input version, original dispatch operation ID, Request ID, Execution witness, result and Feedback report request. Pruning is explicit and only settled work may be removed; input tombstones remain so unchanged work is not automatically repeated.

The processing states distinguish local facts from remote effects: `queued`, `blocked`, `dispatching`, `accepted`, `needs-input`, `result`, `reporting`, `reported`, `partial`, `unknown`, `conflict`, `refused`, `failed`, and `superseded`. A lost dispatch or report reply is recovered by querying the original operation/request. It never creates a replacement operation. A newer input becomes a new version and cannot be overwritten by an older result. `continueWork` submits a continuation to the same original Session after a native `needs-input` result.

The full bounded Annotation body/metadata/material references and selected status determine a new local version; the response sequence `next_reply` and discussion/handling output do not. Oversized or incomplete material remains blocked and is not truncated into executable success. Successful structured results publish through `reportHandling` with the original decision basis, retaining its record/status steps; failed outcomes publish only an ordinary reply. Neither path confirms resolution. Conflicts retain the result locally. Unknown/partial reports use original lookup only.

Default budgets are 1000 local work items, 16 MiB of retained progress JSON, 256 KiB per input/result and one active dispatch. Explicit `limits` can tighten or enlarge these local budgets; `observationLimits` independently controls each native source read. At capacity no additional page is accepted or skipped. `prune(ids)` only removes settled progress, preserving complete input tombstones; it does not release an unknown dispatch. There is no automatic state reset or configuration migration. Changing service/user/space/rule/target/workspace or Agents data identity requires inspecting existing work and explicitly choosing a fresh directory. `close()` cancels actual reads, drains local calls and releases its lock; accepted external work remains with its original host.

Watch-consumers can pass each real SDK page to `receivePage` and use `processOnce` separately. The receiver does not start a watch, add a CLI command, select an Agent, or put secrets in task text. The package export required for integration is:

```json
{"exports":{"./receiver":"./src/receiver/index.mjs"}}
```

This module's cases are designed in [receiver-cases.md](./receiver-cases.md) and authored in [recovery.test.mjs](./test/recovery.test.mjs). The author does not run them. Integration's finite results and their scope are recorded in the [existing receiver Task](../../../../products/.controller/inspection-integration/implementation/agent-receiver.md) and [central evidence](../../../../products/.controller/inspection-integration/evidence/integration/preparation.md). The isolated-candidate recipe is `node --test src/receiver/test/recovery.test.mjs` from remote-cli with its actual public dependencies prepared; its accepted 8/8 result needs no repeat without a relevant change or failure. The configured-path case loads the actual public Agents Client and uses a deterministic transport, accepting its R1 adapter/recovery scope without model proof. It cannot establish R2 real execution or substitute for public script C1–C7 evidence. Installation, generated manifests, builds, services, tests and real Agent trials belong to fila.

<a id="preparing-real-s5c7-acceptance"></a>

## Preparing optional S5/R2 acceptance

The user has selected and authorized the isolated two-file `codex-exec` reference below, including choosing suitable test configuration without another profile/home/model/budget question. It is secondary to independent script/bot/plugin subscription, not a prerequisite for public watch acceptance. Integration runs it when resources and the executable chain are ready. The author only prepares contracts and source; integration owns all installation, startup, models and cleanup.

The [formal R2 scenario](../../../../products/.docs/inspection-integration/scenarios.md#可选受控接收与实际执行参考r1r2) requires real original Request/Execution, actual work and Feedback/management readback for this reference. Earlier evidence and links called this internal workflow S5/C7; that historical wording is now mapped to R1/R2, not the public script C7. Fila #781 has accepted the complete CLI directory archive: 185 package copies, independent extraction, public remote finite calls and configured receiver/Client resolution. This is not a single-tarball npm installation and is not actual Agent evidence. Use that accepted archive if integration later executes this reference; no configuration question or new execution window is implied. The real R2 result remains unaccepted until executed.

### Authorized configuration and exact preparation

The selected scope is only `greeting.txt` (`Helo, receiver.\n` → `Hello, receiver.\n`) and `label.txt` (`Savee\n` → `Save\n`). Allow at most two initial Requests, `maxActive: 1`, no input continuation, no extra task and no replacement attempt. Each execution has an absolute ten-minute maximum; a timeout is a stop/cleanup obligation, not permission to retry. Readiness/account/model failure preserves the original facts and ends this reference rather than choosing a different target.

Safe source inspection selected `/home/long/works/longwork/my-harness/.codex/config.toml`: `model=gpt-6-astra`, `model_provider=long`, provider `requires_openai_auth=true`. The existing home is borrowed directly; no auth file was opened and no account validity was inferred. Shell path lookup found `/home/long/.nvm/versions/node/v24.14.1/bin/codex` and `/home/linuxbrew/.linuxbrew/bin/tmux`; neither executable was run by this author. These are configuration/path facts, not a native-version or model-success claim. The inherited home currently says `danger-full-access`; the trial launch explicitly narrows sandbox to `workspace-write` and selects approval `never` without modifying that home.

Integration allocates a fresh absolute `RUN` outside this repository. Use `RUN/project` for Host resource scope and `RUN/project/business` for the two business files; keep `RUN/agents-data`, `RUN/feedback-data`, and `RUN/receiver-state` separate. A short, newly owned socket directory such as `/tmp/is5-<run>` avoids long broker paths. Reuse no default listener or existing Team. The full Server is separate from the Client-only package; fila prepares the maintained full Host entry/closure under its existing boundary. The documented package `server` entry is `node FULL_PLATFORM/dist/server/cli.js`; do not import private `owner.ts` into the consumer.

The exact Host argv, supplied to that entry with the integration's Node24.21.0, is:

```js
[
  '--root', RUN + '/agents-data',
  '--project-root', RUN + '/project',
  '--workspace-root', SHORT_OWNED_SOCKET_DIRECTORY,
  '--tmux', '/home/linuxbrew/.linuxbrew/bin/tmux',
  '--port', '0',
  '--operator-access', 'local',
  '--data-identity', HOST_DATA_IDENTITY,
  '--initialize-names', 'none'
]
```

`HOST_DATA_IDENTITY` is fixed once for this new root; capture the new Host's nonsecret connection output and actual allocated URL. Local operator access on this new loopback Host avoids a test operator token. Do not pass `--codex-authorities`, Hook participation, native app-server or a maintenance/automation setup: this borrowed finite profile needs none of them. Host startup alone creates no trial Request or model.

These JavaScript fragments are for fila's existing integration driver, not commands for the user. Import only the public Client. `NODE24_BIN_DIRECTORY` is fila's private Node24.21.0 binary directory, not the directory encoded in the located Codex script path. Generate each ID once and retain each exact body in the existing integration evidence before its POST. These example bodies are not an automatic replay procedure.

```js
import {createPlatformClient} from '@dancingai/agents-platform/client';
import {randomUUID} from 'node:crypto';

const agents = createPlatformClient(HOST_URL, globalThis.fetch, {
  dataIdentity: HOST_DATA_IDENTITY
});
const ids = {
  role: 'receiver-implement-' + RUN_KEY,
  agent: 'receiver-codex-' + RUN_KEY,
  team: 'receiver-trial-' + RUN_KEY,
  roleCreate: randomUUID(), agentCreate: randomUUID(), teamCreate: randomUUID()
};
const workspace = RUN + '/project/business';
const launch = {
  profile: 'codex-exec',
  executable: '/home/long/.nvm/versions/node/v24.14.1/bin/codex',
  codexConfigDirectory: '/home/long/works/longwork/my-harness/.codex',
  args: ['--sandbox', 'workspace-write', '--ask-for-approval', 'never'],
  env: {
    PATH: NODE24_BIN_DIRECTORY + ':/home/long/.nvm/versions/node/v24.14.1/bin:/home/linuxbrew/.linuxbrew/bin:/usr/bin:/bin',
    HOME: '/home/long', LANG: 'C.UTF-8'
  },
  contextDelivery: 'none'
};
const roleCreate = {
  operationId: ids.roleCreate, homeScope: '.',
  path: 'definitions/roles/' + ids.role + '.md',
  source: '---\n' + JSON.stringify({schemaVersion: 1, kind: 'role',
    id: ids.role, name: 'Two-file implementer', role: 'implement'}) + '\n---\n' +
    'Apply only the exact spelling correction in the supplied original Request. ' +
    'Read back that file and report actual evidence using the supplied structured schema. ' +
    'Do not modify another file, install dependencies, start services, delegate, ' +
    'ask for more input or create another task. If unable, report failed.\n'
};
const agentCreate = {
  operationId: ids.agentCreate, homeScope: '.',
  path: 'definitions/agents/' + ids.agent + '.yaml',
  source: JSON.stringify({schemaVersion: 1, kind: 'agent-definition',
    id: ids.agent, name: 'Finite receiver reference',
    provider: 'codex-terminal', launch}) + '\n'
};
const teamCreate = {
  operationId: ids.teamCreate, teamId: ids.team,
  name: 'Isolated receiver reference', addressName: ids.team, homeScope: '.',
  configuration: {projectDirectory: workspace, receiving: true,
    commonPromptIds: [], roles: [{roleKey: 'implement', title: 'Implement',
      roleRef: ids.role, agentDefinitionId: ids.agent, promptIds: [],
      receiving: true, retired: false, startPolicy: {mode: 'fresh'}}]}
};
```

Use a short lowercase alphanumeric `RUN_KEY` so the permanent Team address remains valid and at most 64 characters. JSON source is valid YAML for the Agent definition; the Role uses the original Markdown frontmatter format. An explicit `launch` in that definition makes a separate named profile file unnecessary. Model is intentionally omitted from argv to inherit the selected existing home, with no other model/home fallback. The original finite Provider supplies `--skip-git-repo-check` itself; do not add unsupported launch args or make another Git task.

| Sequential public call | Required original result before advancing |
| --- | --- |
| `agents.POST('/definitions', {body: roleCreate})` | HTTP success, `effect: 'committed'`, exact returned `definition.id === ids.role`. |
| `agents.POST('/definitions', {body: agentCreate})` | HTTP success, `effect: 'committed'`, exact returned `definition.id === ids.agent`. |
| `agents.POST('/organization/managed-teams', {body: teamCreate})` | HTTP success, `disposition: 'committed'`, exact `teamId === ids.team`. This creates zero members; do not call member-spawn, Session create/start or a parallel manual Request. |
| `agents.GET('/teams/{teamId}/roles', {params: {path: {teamId: ids.team}}})` | Exactly the new Team, zero `members`, only the configured receiving `implement` role, fresh start and the saved definition IDs. |
| `agents.GET('/teams/{id}/roles/{roleKey}/work-execution-configuration', {params: {path: {id: ids.team, roleKey: 'implement'}}})` | `ready: true`, exact workspace/home/executable, profile `codex-exec`, inherited `gpt-6-astra` / `modelSource: 'codex-home'`, `workspace-write`, approval `never`; keep safe `sources`/`detail`. `/health` and `/actor` must match new data identity and local operator `bigboss`. |

For a lost Definition POST reply, query `GET /operations/{id}` with that original create operation; for the Team, query `GET /organization/operations/{operationId}`. Do not repeat POST with either the same or a new ID. Only confirmed committed identities allow the next preparation step. Each generated Client response needs its `response.ok`, `error` and `data` checked; HTTP 200 alone is insufficient for domain disposition.

Fill the receiver template with this new Host URL/data identity, `target: {kind: 'team-id', teamId: ids.team, roleKey: 'implement'}`, the exact workspace, `RUN/receiver-state`, `agent.access: {mode: 'operator-local'}`, and explicit local limits including `maxActive: 1`. Feedback values come from the newly built isolated binding, dedicated owner/space and its expected discovery identity. Keep the existing Feedback connection's access in env when required. These are integration-owned values to fill, not missing user input. Only the ordinary CLI's default composer dispatches the two actual Feedback tasks.

### Execution deadline and original stop

Fila owns the clock and actual Host lifecycle. A conservative recipe gives the entire two-file reference one ten-minute window beginning before the first `--process`; this is stricter than ten minutes per model. At nine minutes, or earlier on failure/needs-input/unknown, stop intake and fully close the receiver, then stop any original execution still active. Use the remaining minute for bounded original-result/termination observations. No second local consumer, input continuation or retry is allowed. A model ending naturally is still checked through its original WorkExecution/Execution facts.

Take the exact `{sessionId, executionId, generation}` from the original WorkExecution/Request witness, never a displayed name or the newest Session. Retain `stopBody` before calling this once:

```js
const stopBody = {operationId: randomUUID(), target: originalExecutionRef};
const stop = await agents.POST('/executions/stop', {body: stopBody});
// After reply loss, or for retained outcome inspection: GET only, never repost.
const originalStop = await agents.GET('/operations/{id}', {
  params: {path: {id: stopBody.operationId}}
});
```

The canonical stop result is an `Operation`; inspect its `result.receipt` (`RuntimeOperationReceipt`), not only HTTP success or `status`. Confirm exact `ref`, `observation.presence: 'exited'` and `cleanup: 'confirmed'`, retaining `signal` and outcome. `unknown`, a missing stop receipt, `runtimePresent: 'absent'` by itself, an observation deadline, receiver close or Server SIGTERM does not prove original process end. Bound reads of `GET /work-executions/by-request/{requestId}`, `GET /sessions/{id}/executions` and the original stop operation retain the result/end evidence. Once original executions are proven ended, drain/close the newly owned Host/listeners and retain final state. If proof is unavailable by ten minutes, report this exact cleanup limitation immediately to meha/fila and keep the original target under fila's cleanup ownership; do not claim the runtime bound or R2 succeeded and do not start a replacement. Ordinary Server close preserves background executions, so it must not precede the required stop/ended checks.

Give each public control call a bounded `signal` within that remaining window (for example `AbortSignal.timeout(5000)`), including preparation and stop calls. A transport timeout on a POST still leaves an original operation to query; it never grants an automatic retry. Do not wait on an unbounded call past the execution/cleanup deadline.

### Configuration review and diagnostics

Use the template above and the existing CLI connection options. The parser reports its first failing field; this table lets the operator supply all required choices together. It does not add a diagnostic command or a second configuration format.

| Value to review | Required value and existing diagnosis |
| --- | --- |
| Feedback `endpoint` | The selected service URL including its mount, equal to the CLI's explicit endpoint after public `parseServiceEndpoint` normalization. Public `discover` must return that endpoint; a different one fails with `Feedback discovery identity, endpoint or space changed`. |
| `serverId`, `actorId`, `spaceId` | Expected identities from the explicitly selected connection, not an arbitrary discovered service. The same `discover` checks server, actor and membership of the selected space; original reads also check server/space/address. Never replace expected identities silently after a mismatch. |
| Feedback access | Select the borrowed remote API connection and, when required, the name passed to its `--token-env`. The connection must admit owner-population observation as well as the selected item reads and reply/report operations. Space-read permission alone cannot grant `observeCurrent`; inspect discovery capability and the original refusal. Native Inspection credentials are separate and are not needed for this Feedback-only receiver. |
| `statuses`, `ruleId`, `author` | Nonempty exact native statuses, a stable local rule identity and a nonempty report author. `ruleId` is not a remote filter. This configured receiver selects the entire space/status population; it has no feedback-ID or prefix selector. Use a dedicated space containing only the agreed trial records. |
| `agent.kind`, `agent.endpoint` | Explicit `agents-requests` and an exact loopback HTTP origin: no mount, credentials, query or inferred port. Invalid fields fail configuration validation. No fallback to `43186`. |
| `agent.dataIdentity` | The expected persistent Agents data identity from the selected connection. A later public `/health` read can compare it; `rootOwner` is a separate process identity. The composer sends the expected data identity and checks it again through `/actor`. |
| `agent.access` | Explicit `operator-local`, or `operator-token` with a valid environment-variable name containing a nonempty token. Missing/invalid env is diagnosed before opening; local mode forbids `tokenEnv`. `/actor` must show operator `bigboss`, the selected local/token authentication and the expected data identity, otherwise `Selected Agents operator identity/access changed`. Participant credentials never become operator credentials. |
| `target.teamId`, `target.roleKey`, `workspace` | An exact Team/role and an absolute approved business workspace. Before new dispatch the public role configuration must match Team/role, be `ready: true` and resolve to that cwd; otherwise `Selected Agents Team role is unavailable or its workspace changed`. A Session target is rejected with `AGENTS_SESSION_WORKSPACE_UNAVAILABLE`; it cannot substitute for missing cwd proof. |
| Effective execution policy | Read the selected role's `agentDefinitionId`, provider/profile, executable, model/modelSource, Codex configuration directory, cwd, sandbox, approval, `sources` and `detail`. For this finite trial the selected profile must be `codex-exec`. `ready` proves configuration prerequisites only, not an account, network or model run. The composer checks readiness/cwd for new dispatch; recovery reads retain operator/data-identity checks when current role readiness changes. |
| `stateDirectory` | An explicit separate absolute progress directory, outside the business and Feedback data directories. A second writer is refused; a changed binding cannot reuse that directory silently. Preserve unknown work and its original identities rather than resetting it. |
| Optional bounds | `agent.timeoutMs` is an HTTP-call bound in `1..60000`, not a model deadline. Local `limits` and native `observationLimits` are different budgets. `RECEIVER_FULL` pauses intake while existing work is processed. Missing/incomplete/oversized material stays `blocked`; pending, partial and unknown effects are not business success. |
| Public packages | The normal path needs public `@dancingai/api/service`, Feedback Client and `@dancingai/agents-platform/client` exports. A missing Agents export gives `AGENTS_PUBLIC_CLIENT_UNAVAILABLE`; fixing installation does not justify bypassing the composer with a fake adapter. |

There is no HTTP `expectedRoute` field on the original submit DTO. A ready/cwd read before dispatch is not atomic with an administrator changing the Team's policy. Keep the reviewed trial configuration stable; a concurrent policy change is an acceptance limitation to report, not proof of an atomic route check.

### What can be verified and what needs a choice

The current selected configuration and safe source facts are recorded above; no endpoint, executable probe or auth file was accessed by this author. The following table preserves the general distinction for other targets. It does not reopen selection or request permission for the already authorized isolated reference.

| After an explicit target is selected, a public read can verify | Selection that the user must supply or approve |
| --- | --- |
| Feedback discovery's endpoint, server/actor/space and observation capability; Agents `/health` and `/actor` identity/access | Which exact connection is authorized, or permission to prepare the isolated target below. A running service or the latest Agent is not a selection. Expected IDs may be taken from that selected connection's explicit saved values; health alone must not establish trust. |
| Team/role existence and effective work-execution configuration, including cwd and safe model/home/profile metadata | The allowed workspace, files and business task; the precise Team/role if reusing an existing Host. Missing public cwd proof cannot be replaced by a Session ID. |
| The selected profile's safe policy and its reported configuration sources | An approved executable/Codex configuration home/model or an exact existing profile reference, allowed sandbox/approval policy, model spending/runtime bounds and who owns stopping an over-budget original execution. Never discover or substitute another home. |
| Whether the selected local/token operator mode and Feedback access are accepted | Access modes and credential environment-variable names only. Credential values stay in the user's local environment and never enter chat, the config file, prompt or evidence. |
| Original Request, continuation, Execution and Feedback receipts after authorized effects | A later trial's effect/continuation scope must be explicit. This selected reference permits only two initial Requests and no continuation. `--process` dispatches; observing an endpoint does not. |

An existing explicit connection/profile reference can supply technical IDs and safe policy facts without asking the user to retype them. Reads can confirm those expected values after selection; they cannot decide the allowed target or business scope.

### Proposed isolated target

The isolated target is now selected and authorized. Integration allocates a new root outside this repository, for example `/home/long/.cache/inspection-integration/s5-c7-<run>/`, with `project/business/` and separate `agents-data/`, `feedback-data/` and `receiver-state/` directories. Keep evidence in the existing integration evidence location. This author has created no directories, ports, configuration, Team, Agent or services; actual allocation and execution belong to fila.

Allocate new listener ports explicitly at execution time; do not reuse a running service or assume the default Agents port. Use a dedicated Feedback owner/space and the ordinary service binding, and a new zero-member Team with one explicit `implement` role configured through the existing public Team/Definition contracts. Select its resource home independently from execution cwd, a fresh start policy and the user's approved `codex-exec` profile/home/model. Read the resulting exact Team ID, role configuration and data identity into the reviewed receiver configuration. Do not use a maintenance-setup command that enables an independent directory Feedback automation and can dispatch the same trial through another path.

The proposed business workspace has just two agreed text artifacts:

| Original file | Agreed real task |
| --- | --- |
| `greeting.txt`: `Helo, receiver.\n` | Change to `Hello, receiver.\n`; save its real Feedback before starting the receiver. |
| `label.txt`: `Savee\n` | Change to `Save\n`; save its real Feedback while the receiver is processing. |

The selected reference permits two initial finite Requests, with `maxActive: 1`; a second accepted input may remain queued while the first is active. No input continuation, intentional model failure, retry or extra task is allowed. Runtime and stop responsibility are fixed above; no further user configuration question is pending. An observation deadline only ends observation: it does not revoke accepted external work. Preserve the chosen provider account/home; do not copy credentials or alter user configuration. Keep all original execution evidence until the Host has proved its actual end.

### Finite execution and original readback recipe

Only integration executes this optional reference when its full new Host and the accepted independently extracted CLI archive are ready. User authorization and target selection are already recorded above. Public watch/script consumption does not wait for this reference. Use the original public Clients; do not deep-import Agents implementation or inspect private SQLite/receipt files.

1. Review the filled receiver template and separate Feedback CLI connection together. Through that selected connection, read Feedback `discover({}, {signal})`, Agents `GET /health`, `GET /actor` and `GET /teams/{id}/roles/{roleKey}/work-execution-configuration`. Compare expected identities, authority, ready/cwd and the complete approved execution policy. A missing field, refusal or mismatch stops new dispatch; record the concrete diagnostic. Readiness alone is not acceptance.
2. Save the first actual Feedback through the original public service or Page flow. Retain its original save request and `{endpoint, serverId, spaceId, feedbackId}`. Read that same record with `readFeedback`. Start the ordinary `feedback receive` command with explicit `--receiver-config @FILE`, the selected remote endpoint/access and `--process`. Continue its finite polling for the agreed observation window; `--once` reads at most one page and does not wait for a model result. Save the second actual Feedback during processing. CLI stdout confirms page acceptance, not Agent execution or completion.
3. Retain local work identity/version and its committed dispatch `operationId`, then read `GET /work-requests/by-operation/{operationId}` and `GET /work-requests/{id}`. Check the original `submitted.operationId`, target/body, root/current Request and assigned Session. In the ordinary CLI trial, stdout supplies accepted local IDs. While it runs, public `GET /work-requests` with query `{teamId}` can inventory the dedicated, bounded trial Team; identify only the exact supplied `localWorkId/address/version` in submitted material, then use the returned original operation/Request IDs. Do not choose the latest Request or match prose resemblance. After orderly CLI close, the same state can supply committed local evidence through the public receiver handle as described below. The Requests are created only by the receiver's original submit. A lost reply is recovered with that same operation; absent/unknown never authorizes replacement dispatch.
4. Within the fixed read/runtime window, follow `GET /work-requests/{id}/continuation` and `GET /work-executions/by-request/{requestId}` for the original current Request. Retain structured outcome, result operation, `{sessionId, executionId, generation}`, work-execution operation, native conversation, state and receipt. Compare actual approved file contents to the two expected changes. Accepted, queued, running, process exit or free text alone is insufficient. Failed/unknown/pending stays explicitly unaccepted. In this reference, a real `needs-input` stops the trial with original evidence; do not call reply/`continueWork`, attach to or choose another Agent.
5. Capture the receiver's original report kind/input `requestId`, decision basis and receipt. Successful results use original `reportHandling`; failed outcomes use only `reply`. Read `lookupRequest({spaceId, requestId})` for that original report, and reread `readFeedback({spaceId, feedbackId})` at the saved address. Preserve the report's record and status steps separately, including partial/unknown/refusal. Confirm the same feedback and handling explanation in the actual management page on the same instance/space. Neither handling success nor a UI receipt confirms human resolution. A newer input/basis conflict remains a conflict; do not overwrite it or mark it resolved to pass.
6. Stop the receiver within the agreed window and retain its close/resource-release result. Preserve original Requests/Executions and inspect their actual state through the Host's public lifecycle; closing the receiver does not stop them. Do not reset state or resend unknown work. Record the real package/CLI path, original addresses/IDs, finite observations, changed business files and remaining limitations in the existing central integration evidence. Both actual Feedback records need original Request/Execution, actual work and original Feedback/management readback for R2 success.

For a programmatic acceptance harness, the single live receiver handle exposes `inspect()` with binding, position and work. Relevant fields are `id/address/version/phase`, `dispatch.body.operationId`, `rootRequestId/currentRequestId`, `result`, `report.input.requestId` and `reportReceipt`. Do not open a second receiver to inspect an active writer. For the ordinary CLI trial, first stop and fully close the CLI, then open `openConfiguredFeedbackReceiver` with the same real config/Clients/state, call only `inspect()` and close it; opening alone does not scan or dispatch. This retains local evidence without reading private SQLite. The general `continueWork` API remains available under a host's separate authority, but is excluded from this trial. The CLI's default composer performs actual dispatch/result/report processing. There is no CLI inspect/continue command in this recipe.

### Authorization and reuse boundary

The user has already authorized the isolated two-file scope and test configuration selection. The earlier request for profile/home/model/budget input is superseded; do not ask again. Integration fills the new isolated connection values if execution is scheduled, uses the selected safe configuration above, and preserves the original stop/drain responsibility. Other user data, existing Teams and unrelated targets retain their own selection boundary. R2 real execution and readback remain unexecuted and unaccepted; R1 implementation/public adapter contribution is complete within its evidence scope. Public script/bot/plugin subscription has its separate accepted consumer results and needs neither reference.
