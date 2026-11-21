# Page401 selection before the first read

This is the existing selection1574 correction, extracted for the actual frozen
Page401 source used by the 2300 pair. It is not another selection implementation.
Current author `src/v2/component-layout.ts` already carries the accepted1574 ordering;
only three identical shared initialization fragments have received whitespace from
the accepted401 mechanical before/after. The current Panel already supplies its
selected ID and has no post-enable
`layout.setSelected` effect. Do not replace that author Panel or copy it wholesale
into Page401: it also contains independent observation, focus and2120 changes.

## Cause and boundary

Page401 enables the surface in the hook effect, then supplies its already known ID
in a later Panel effect. Enabling starts an inventory read; delivering a changed
selection while it is busy correctly advances Overlay's epoch. In the retained
2300 control, read3 starts at878.5ms, epoch5 is present by881.2ms and the first RPC
dispatch is900.7ms. The read is therefore obsolete before its Runtime work starts.
It still pays for the bounded inventory and200 geometry targets; finally schedules
the successor after the original150ms interval. These times describe the retained
run, not a prediction or a new measurement.

The correction supplies the ID through the public factory option and, on resuming
a disabled surface, synchronizes any changed ID before enabling. An enabled
surface still receives real subsequent changes through its original `setSelected`.
No Overlay ticket/epoch, guard, scheduler, projection, dataset/technical change,
scope check, geometry or UI changes. Same-value renders do not re-deliver selection;
selection does not become a factory dependency. A summary confirmed after a read
starts is a real change and may still require a bounded successor.

Temporary disable still clears the old inventory/rows according to the existing
Overlay contract. This patch does not remove a legitimate934-row cold creation,
change its disposal lifecycle, address per-target Client/Fiber work or establish
the500/2000ms budgets. Geometry-span duration cannot be relabelled as browser
layout or assigned a precise Fiber share without evidence; those are separate
Client/Overlay responsibilities.

## Exact integration inputs

Both patches use repository-root relative paths. Product/contract baseline:

`/home/long/.cache/inspection-integration/fila-20261112-eLosWt/consumer/representative-row-preparation-control-ready2300/node_modules/@dancingai/inspection-page`

The three input files were statically compared and match the same paths under
`R/candidate/before/apps/inspection-page` byte-for-byte, where
`R=/home/long/.cache/inspection-integration/fila-20261112-eLosWt`.
The retained `response-3.js` hook/Panel visibly implement this old ordering too.
The source comparison alone is not a new browser-execution witness.

- [page401-product.patch](page401-product.patch): only
  `src/v2/component-layout.ts`, `src/context-workspace/inspection-panel.tsx` and
  `.docs/context-workspace.md`. Two runtime sources; no provider/instrumentation,
  manifest, exports, dependency, Client/Runtime/Overlay or generated-file edits.
- [page401-cases.patch](page401-cases.patch): adds only
  `test/portable/selection-initialization.test.tsx` to the isolated Page401 candidate.
  It extracts the five accepted fresh-selection cases from1574 and adds late
  confirmation plus close/scope withdrawal (eight parameterized cases total).
  It uses real Page/reader/guard/Overlay with controlled transport and controller
  snapshots. It does not import observation DTOs, alter old interaction mocks or
  copy the current combined interactions suite.

The existing portable config already discovers this new case file and supplies
the established DOM-only popover bindings. The fixture supplies ResizeObserver
and excludes unsupported `:popover-open` queries; its original150ms timer is only
advanced deterministically. None of this asserts native keyboard/top-layer or
performance behavior. Reuse the actual matched Overlay/provider graph in the
candidate; do not switch the producer or Overlay to make the patch compile.

## Necessary consumption, owned by fila

Freeze these two patch inputs before applying to a new Page401-derived candidate;
leave the captured2300 pair, before and all online assets unchanged. The current
author functionality already contains this ordering, so do not apply the patch
there. Do not combine it with row preparation or other performance factors.

Run the extracted eight cases and only directly affected existing lifecycle cases,
then Page strict type/build and the narrow public selection journey below. The
original1574 five fresh cases,1835 public selection/focus and final functional
acceptance are prior evidence, not passes for this new Page401 combination. Fila's
`R/checks/page-initialization-existing-selection/new8.json` now records8/8 passing
on this candidate. The six directly affected old interactions first stopped before
assertions because their package mock omitted the existing public
`INSPECTION_LAYERS`. Its preserved `tool-fixture/interactions.patch` only obtains
that constant through importOriginal; factory, methods and assertions stay intact.
`affected6-corrected.json` records6/6 passing with nine unselected tests skipped;
the new eight were not repeated. Original failure and fixture diff remain separate
from these two frozen product/case patches. The original five public ESM/DTS entries,
strict typecheck after matched UI peer restoration, four-file format and emitted JS
AST mechanical equivalence now pass in fila's public-checks record. The public
journey has now passed its four finite checkpoints, as recorded below.
No new performance capture is authorized by this source handoff.

For the public journey reuse the actual ordinary business/plugin/native mount from
`consumer/representative-row-preparation-control-ready2300`, not the later
React/local enhancement recipe: Page401 has no `/local` or `/react` export.
Its `src/tool-host.ts` already calls public `mountInspectionPage`, receives a real
Client bridge and owns `#inspection-open`. For the finite consumer, expose that
returned public mount as `window.publicSelectionMount` and clear only that same
reference on disposal. This is an observation of the public controller, not a new
registry, injected snapshot, fake producer or product API.

Reuse only `registerPublicSelectionSelector` and `installPublicSelectionProbe`
from `test/public-selection/browser.mjs`; their root/real-wire observation has no
local-entry dependency. Do not call that file's full `verifyPublicSelection`, whose
entry and focus assertions target the separately accepted later composition.

1. Register the closed-root selector and wire probe before navigation. Enter the
   native host with its real `#inspection-open`, await the exposed mount's `ready`.
   Bind tools to that mount's actual root and require the tools node to be attached.
   Do not require its own box to be visible: the positioning shell has fixed
   children, which may be visible while it has no nonempty layout box. Require
   visibility/enabled state on the real action button before its natural click.
   If lightweight, expand its ring and use
   **切换标准模式** directly; do not Escape first. Wait for standard presentation,
   no picker, public controller not busy/control none, and a hidden Runtime panel.
2. Open **Runtime Inspection**, hold the original inventory response, validate it
   with the existing canonical guard and release it. This is bootstrap, not the
   already-selected acceptance. Choose a real ID from that inventory through
   `mount.controller.selectComponent(id, 'inspect')`; await its real summary and
   public `inspect-result`, matching ID/component, not busy/control none. Its row
   must be current. A raw-only node may be pinned by selection; do not assume a
   hardcoded semantic descendant is visible or change the default projection.
3. Close Runtime using its header control, witness old surface detach, arm the
   original-response gate and reopen via **Runtime Inspection**. The first request's
   observed public snapshot must already contain the confirmed ID. Hold a possible
   successor, release only that first original response and require its current row
   to appear. This proves acceptance came from the first eligible reply. Repeat
   close/reopen once to cover a new surface with the same ID, without reselecting.
4. Keep the original20s functional bound and real request/session IDs. Release held
   original responses in teardown and dispose only the owned host. Do not add
   retries, delays, timer bypasses, response substitution or performance probes.

For actual picker cancellation, a temporarily idle snapshot followed by a real
summary is allowed to withdraw an earlier read. Never label that legitimate
successor as initialization waste or force its old ticket to publish. The isolated
cases cover retained-surface cancel/choose, real busy/unknown-ID changes and late
withdrawal; no focus change is included in this Page401 factor.

Status: completed for this finite Page contribution. Fila's
`R/runs/page-initialization-selection-public-presence/result.json` passes four
checkpoints: native standard-ready, real bootstrap summary/current, then two
close/reopens with the same confirmed ID. Each reopen admits its first eligible
original reply with exactly one inventory request while a possible successor is
held. The original20s guard remains. Page/HTTP/request errors are empty; the matching
execution record reports owned groups gone, ports closed and six protected service
identities unchanged. Eight new and six affected author cases, strict, five-entry
ESM/DTS, format and mechanical equivalence remain accepted without repetition.

Earlier mock/peer/CJS namespace/container-box failures and mechanical corrections
remain independent preserved records. Only three whitespace-only initialization
fragments were transferred to the already-correct author hook; no whole401 source,
other author changes or frozen patches were replaced. No checks ran in this owner
session. Current-combination results and exact boundaries remain with the
[owning Task](../../../../products/.controller/inspection-integration/implementation/local-page.md).
This accepts the initialization function, not a measured speedup, geometry budget,
release or online asset replacement. Late confirmation and real picker transitions
may still legitimately need a successor.
