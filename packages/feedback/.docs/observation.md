---
schema: document
description: Unexecuted scenario cases for the bounded current Feedback observation profile.
---

# 当前待办观察场景与边界

这些案例是 integration owner 的接收输入，不是本文件执行结果。它们贡献上层
[S4/C1–C2、S5/C1/C5](../../../../products/.docs/inspection-integration/scenarios.md)，保护
`observeCurrent` 的领域保证，使用临时 files/SQLite 数据和宿主准入；不要求历史事件平台
或真实 Agent。可执行投影为 [`test/current-observation.test.mjs`](../test/current-observation.test.mjs)，
从公开 `/node` 创建真实两种 owner，再通过公共调用检查来源状态；作者未执行。

| Case | Setup and action | Expected result / invariant |
| --- | --- | --- |
| First page and continuation | Create more matching Annotations than `maxItems`; read first page, then pass its opaque continuation | Addresses advance in stable binary order; no page repeats the already scanned prefix; page continuation is only advanced after the candidate was examined. |
| Nonmatching scan | Interleave `open`, `addressed` and an unknown status; request exact `open` | Nonmatching records advance traversal but are absent from `items`; unknown status is not inferred into or out of the selected set. |
| Mid-round insert/delete | Read page A, create an item before its continuation, remove an item after it, continue | This is a current observation, not a snapshot: an item inserted before the position may be deferred to a later round, and absence never proves deletion. |
| Scope and rebind | Reuse a continuation with a different `scope`, selection, owner epoch or storage instance | Return `reset` with `binding_changed`; never interpret a stale continuation as a new authority or jump to latest. |
| Invalid/partial source | Make a file candidate malformed, unreadable, over source budget or force an incomplete scan | Preserve diagnostics and `coverage.complete: false`; do not return an empty-success meaning “no work.” SQLite over-budget candidates retain an address and omission diagnosis for a fresh direct read. |
| Response byte budget | Make summaries/diagnostics exceed `maxBytes` | Return `budget_exceeded` or a page that retained a valid continuation at the last accepted candidate; never return truncated JSON as a successful page. |
| Selection/token budget | Supply exact statuses whose normalized JSON exceeds 8192 UTF-8 bytes | Reject the request before source work; do not mint a continuation that the next request cannot accept. |
| Candidate re-admission | Host `admit` rejects one address after the page source found it | Omit that candidate while advancing only according to the declared source observation; do not use the summary as authorization. |
| Cancel/close | Abort during source maintenance or candidate admission; close owner during an active read | Return `cancelled`/`closed` after admitted finite work drains; no orphan waiter remains and no Feedback state is changed. |
| Independent consumers | Two owners/scopes read the same records | Each has independent continuation; both may observe the same candidate. No global pending/acknowledge state is changed. |
| Negative guarantee | Create and remove an Annotation between two completed reads | It may be absent from both reads. The profile does not claim retained event history or exactly-once Agent delivery. |

Integration should additionally verify both backends use the same result schema and that a returned summary is followed by a normal authorized full read before dispatch. The cases do not cover API endpoint mapping, SDK/CLI loops or Agent inbox atomicity; those belong to their owners.

Public-owner cases cover existing work beyond item/scan limits, exact long custom statuses whose
display is omitted, structured invalid statuses versus their JSON text, mid-round insert/delete/status changes, reset after scope/selection/reopen,
overflow recovery, cancellation during real host admission, close and the owned Provider drain.
Files additionally use a malformed external YAML input; SQLite uses an oversized document followed
by a small record under a 1024-byte source budget. The test fixture creates one temporary workspace
and, for SQLite, an independent ordinary database inside that temporary root; file queries use an
in-memory index. It closes owners/providers and removes only that created root. No user data,
installed release, listening service or actual Agent is needed.

Still unexecuted and not claimed by those cases: source-maintenance cancellation at an actual slow
Context boundary, empty/truncated query refusal, physical discovery-budget exhaustion, process
crash/restart rather than owner reopen, cross-process SQLite edits between inventory/acquisition, API scope mapping, and receiver durable inbox behavior.
The source work may fetch one look-ahead candidate beyond `maxScanned`; source discovery and SQLite
synchronous execution retain their own finite boundaries. A Host admission callback must settle;
cancellation does not detach it from the owner's drain.
