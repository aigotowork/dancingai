---
schema: task
status: completed
description: Compose VSCode review over interchangeable local IPC and native HTTP Feedback clients.
---

# VSCode Feedback provider

Owner: kanoza. Direct user authorization: finish unified Feedback consumer migration; latest steering asks why VSCode does not use interchangeable HTTP implementation.

Reuse [the unified model](../../.docs/designs/unified-feedback.md), the executable `@dancingai/feedback/contract`, and `@dancingai/api/sdk#openRemoteApiClient`. The portable space API is a separate projection; no new HTTP schema or file-shaped fake provider is needed. Shared review operations and presentation will consume the native FeedbackClient once. Local configuration, reconciliation and carrier navigation remain explicit local capabilities.

HTTP configuration binds an endpoint/project to an explicitly selected local source root with the same relative source paths. Credentials belong to VSCode SecretStorage. Selection/credential changes retire the original provider and fence drafts/late reads; unknown writes are retained without replay. Remote identifiers and server paths never become local carrier paths. Native HTTP gateway must actually be mounted and authorize the caller.

Cases: both providers through shared read/resource/create/reply/status behavior; actual temporary native HTTP gateway with mounted endpoint, permission refusal, lost write response, source mapping and awaited close; existing local discussion/inline/session regression; actual disposable VSCode host if available. No live service or installed extension changes. Package build is not a published VSIX.

Implemented [provider acquisition and shared projection](../../hosts/vscode/docs/http-feedback.md), local file capabilities, native provider/endpoint/project settings and SecretStorage. Native HTTP startup actually reads the selected project gateway; no portable-discovery authority or file configuration is fabricated. Resolved source addresses are bounded to the explicit local root. Response material now preserves `outputs` through both providers.

Actual consumer acceptance found a shared recipe defect: remote reading still emitted the local `file get` command with unsupported endpoint arguments. Updated `packages/cli/src/current-files.mjs` to the current native contract command with JSON address input; local recipe behavior remains covered by its original literal-argv cases. Both real files/SQLite HTTP tests execute the copied shell recipe through the actual unified CLI.

Validation complete: `pnpm build:hosts vscode`; 15 existing local/inline/discussion/scope cases; 5 new provider cases (files and SQLite, local parity, lost reply/refusal/drain, credential/provider switch including an in-flight old HTTP read); 5 public/host recipe cases. Root lock contains the declared API workspace dependency. No native HTTP contracts changed or regenerated.

Real Code 1.145.2 / embedded Node 24.22.1 loaded a temporary deployed dependency candidate. Native credential InputBox/SecretStorage, dirty selection HTTP save, copied CLI read, external reply, refresh, independent status, direct external edit and directory comment passed. HTTP spawned zero Feedback children and emitted no error notifications. Evidence: `/tmp/vscode-http-check.nUDf5Z/review-f2f4c818ab/acceptance.json`, four checkpoints and `lifetime.json`; original failed recipe run remains `review-2df09750bb`. Candidate `dist/file-feedback` bytes matched current compiled output. Owned processes exited and disposable profile/workspace were removed. No user installation, live service or VSIX publication changed.

Current limits belong to [compatibility](../../hosts/vscode/docs/feedback-compatibility.md): native project HTTP is distinct from the portable space API; local-only config/carrier abilities remain explicit; batch Conversation and full handling UI remain undelivered; tarball/development-host acceptance does not certify an installed VSIX. The temporary Linux runner adaptations retain the earlier harness's recorded bounds rather than claiming the historical default command works unchanged.
