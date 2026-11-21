---
schema: task
status: completed
agent: nizeda
---

# Agent Space Runtime selection and durable feedback

User requests one coherent Runtime workflow, visual object location instead of guessing entries in a list, and a usable feedback backend for the existing :18976 preview. Preserve :38023 and other agents' source-location work.

## Design / declared slice

Reuse React / Runtime Inspection and its source selector. Custom providers with authoritative hitTest are admitted alongside built-in Canvas and React. Source discovery reports optional canPick from the registered hitTest method; data-only providers do not get an inert locator. Runtime custom object flow is locate -> hover bounds -> click (without business action) -> data -> opt-in 200ms live/pause -> existing material/screenshot -> existing feedback submit. Lists are folded secondary discovery. Open value dialogs follow the sampled value only while live. Closing/inactivating, selecting another subject and stale handles stop observation; tool events remain excluded.

The provider supplies hit geometry from its presented frame; no Canvas pixels or React DOM names are guessed. The Page fallback preview uses existing structure paint for bounds-only providers. IDs/generations, stale scope and original callback ownership remain unchanged. Remote iframe cached adapters retain their previous behavior and do not claim live sampling.

Use the public Node createDancingAI binding to serve the same Agent Space build and `/dancingai/` at :18976, with file storage `.local/agent-space/dancingai/` outside build outputs. Source Agent Space mount uses `/dancingai/` or an explicit meta endpoint. This embeds feedback only, not AgentX native service operations. Source-enabled build uses magu's build-inspection.mjs so its React source markers/maps survive.

## Verification / next action

Picker tests cover tool exclusion, preview bounds, intercepted business click, exact selection, Escape and source retirement. Shared-value tests cover expanded live detail and pause retention. Scene adapter cases include authoritative actor hit and outside miss. Actual Chrome entry `examples/agent-space-service/verify.mjs` covers Runtime source, point selection, live/pause, material, real UI save/readback/reload and narrow Runtime. Candidate backend first uses :18981, then replace only the task-owned Python :18976 preview after browser success. Record exact outcome here after execution.

## Completed actual outcome

- Built inspection and Page (inline diagnostic source map preserved), vendored the public artifact, and ran Agent Space `build-inspection.mjs` with typecheck and source markers into `/tmp/agent-space-runtime-feedback-nizeda`. Static target symlink `/tmp/agent-space-dancingai-static-nizeda/space` now points to that candidate. magu's source-location code and marker build remain intact.
- Picker/shared-value tests: 4 passed. Agent Space scene-debug: 9 passed including authoritative actor hit and outside miss.
- Actual Chrome on candidate :18981 and adopted LAN :18976 passed Runtime admission, folded list, real pointer bounds/selection with no business activation, changing frame and open field detail, pause, object material, real UI feedback batch submission, canonical client readback after reload and 390px Runtime entry. The first draft of the browser verifier used historical create/submit-label assumptions; it now follows the actual send-feedback / submit contract and checks complete per-item effects. One candidate read hit a transient timeout; the next candidate and adopted-port run passed.
- Actual adopted-port verification record: `annotations/.icomments/annotation-a507c1d701593a5843caffec7a10a1fb989ff5c17b27ef748e33f25c69d60e46.yaml`, clearly labeled 接入验证, with original object JSON attachment. File-backed storage is `/home/long/works/longwork/dancingai/.local/agent-space/dancingai/`; preserve it. No user feedback was deleted.
- Stopped only task-owned Python :18976 and candidate Node :18981. Primary Node binding PID 2334417 serves LAN :18976 and bundled management `/dancingai/ui/`, logs `/tmp/agent-space-dancingai-static-nizeda/feedback-service.log`. Reproduction command lives in `examples/agent-space-service/README.md`. :38023 and installed AgentX binaries remain untouched. Existing standard toolbar/object entry remain available.
- The prior empty-white-box report remains unconfirmed and is not declared fixed by this workflow change. Remote iframe custom providers/live samples remain outside this local slice.


## Follow-up: animation, editable connection, offline handoff and semantic sources

Reported animated BigBoss data was nested/truncated and represented a static mailbox while the cat is a related decorative effect. Promote activity/animation/state/position in the provider, share actor sprite frame calculation, and project cat samples onto the human observation with truthful decoration semantics. Add explicitly maintained file/line associations for projection/rendering/behavior owners and preserve those in summaries/full original JSON.

Feedback admission previously deferred sole-space selection until submit, blocking pre-submit attachment copy. Select the unique writable space at connection. Add compact connection disclosure to the existing feedback panel, retaining original journal fences; explicit endpoint/space preferences store no credentials. Inline bounded text/JSON in copy, preserving exact originals without backend publication. Binary attachments still require real links. Browser review found open settings could consume the split pane and hide composer actions; bound settings scrolling so composer actions retain space.

Scoped verification: Page source/browser build passed; local-service 15 tests, offline handoff 3 tests, Agent Space typecheck and scene-debug 10 tests passed. AgentX recently introduced local @agentx/client; built its existing source and linked the file dependency in local node_modules for this source-enabled build, without altering its API source or native :38023 service. Candidate uses :18981 with isolated temporary feedback data; adopted primary asset update pending real Chrome result.


Follow-up adopted outcome: candidate :18981 with isolated temporary service data and primary :18976 both passed actual Chrome point selection, live sampling/detail/pause, human animation/source projection, offline full JSON copy with no POST, editable reconnect/sole-space persistence, actual feedback submission/readback/reload, and 390px Runtime. Primary verification record is `annotations/.icomments/annotation-a54270abaeccfc54f2ec135e4661caa8a06a5dc68c9094713eb795825d08112d.yaml`, labeled 接入验证. The HTTP clipboard sink was intercepted in Chrome to inspect exact application-produced text; this verifies handoff preparation/copy dispatch, not the operating system clipboard permission. Existing fallback still offers manual prepared text on browser denial. Static symlink now points to `/tmp/agent-space-observation-connections-nizeda`; same Node listener and durable .local storage remain. No native :38023 restart.
