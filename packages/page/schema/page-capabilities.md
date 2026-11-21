# 页面能力方法表

由原生 oRPC + Zod 合同生成；请修改源合同后运行根 `pnpm generate`。运行中的可用性由 `window.dancingai.page.describe()` 返回。字段、参数和结果见同目录 JSON。

| 方法 | 效果 | 含义 |
| --- | --- | --- |
| `css.capture` | observe | Freeze current page or HTML styles as portable JSON material for Notes |
| `css.preview.apply` | preview | Apply a complete validated CSS override batch to this caller-owned preview |
| `css.preview.create` | preview | Borrow a transient original Element override lease |
| `css.preview.read` | observe | Read this preview batch and current original styles, including concurrent edits |
| `css.preview.release` | preview | Release this preview and restore only still-owned changes |
| `css.preview.reset` | preview | Reset only values still owned by this preview; preserve concurrent page edits |
| `css.readPage` | observe | Read bounded original page variables, themes and declaration evidence |
| `css.readTarget` | observe | Read bounded element styles, declarations and resolved custom properties |
| `css.theme.apply` | preview | Apply one previously observed theme choice through the original lease |
| `css.theme.create` | preview | Borrow one transient theme lease over choices observed on this page |
| `css.theme.release` | preview | Release this theme lease and restore its owned choices |
| `css.theme.reset` | preview | Restore owned theme choices, preserving concurrent page changes |
| `discovery.describe` | observe | Discover native methods, schemas, errors, effects and current provider availability; schemas are opt-in except for an exact method |
| `discovery.getStatus` | observe | Read exact Document identity, URL and current Runtime admission without mounting Notes |
| `discovery.whenReady` | observe | Wait at most 30 seconds for all requested capability prefixes or exact method names; unknown names remain unavailable |
| `events.read` | observe | Read bounded capability events; expired cursors are explicitly marked |
| `feedback.closeSourceBuildFeedback` | write | Close the confirmed open and addressed comments of one build without recording a resolution; reconcile the original request if the result is unknown. |
| `feedback.compareDecision` | read | Compare a retained review basis with fresh original sources. |
| `feedback.createFeedback` | write | Create feedback once with its original request ID, context and uploaded attachment references; preserve unknown outcomes. |
| `feedback.decideHandling` | write | Record an explicit confirm or reopen decision against the original basis, preserving partial and unknown effects. |
| `feedback.discover` | read | Read the original service, actor, project and admitted capabilities. |
| `feedback.listContexts` | read | List retained Context references in the original space without recapturing. |
| `feedback.listConversations` | read | List admitted conversations with original source coverage. |
| `feedback.listFeedback` | read | List bounded feedback summaries in the original admitted space, optionally matching the exact project and reported source build. |
| `feedback.listPageFeedback` | read | List bounded current comment summaries with explicit DOM anchors for one exact page in the admitted space. |
| `feedback.lookupRequest` | read | Reconcile a claimed project request without dispatching it again. |
| `feedback.observeCurrent` | read | Read a finite address-ordered page of current feedback with source coverage and continuation. |
| `feedback.observeDecision` | read | Observe the exact current basis before recording handling or verification. |
| `feedback.readAttachment` | read | Read original attachment bytes by exact feedback and resource identities. |
| `feedback.readContext` | read | Read the selected lane of an original retained Context resource. |
| `feedback.readConversation` | read | Read one admitted conversation Review, ordered comments, discussion and derived progress. |
| `feedback.readConversationMembers` | read | Read one admitted conversation Review, ordered comments and progress without querying replies. |
| `feedback.readFeedback` | read | Read the exact original feedback record, discussion and attachment metadata. |
| `feedback.readFeedbackDiscussion` | read | Read admitted replies and coverage for one selected feedback independently of its body and materials. |
| `feedback.readFeedbackSourcePositions` | read | Resolve source positions retained with one admitted feedback against its exact published build without returning source code or map bytes. |
| `feedback.readFeedbackSubject` | read | Read the selected feedback and attachment metadata without querying its discussion. |
| `feedback.readHandling` | read | Read original handling metadata without inferring verification from status. |
| `feedback.readMaterial` | read | Read the original bytes of a completed upload in its admitted project. |
| `feedback.readResources` | read | List original feedback resource links without attachment bytes. |
| `feedback.readSourceBuildFeedbackProgress` | read | Read comment counts for a batch of exact source builds with coverage and a basis for explicit closure. |
| `feedback.readSourceBuilds` | read | Read bounded published Source Map build summaries for the explicitly mapped project in one admitted space; never returns map data. |
| `feedback.reply` | write | Append a reply once under its original request ID; status remains independent. |
| `feedback.reportHandling` | write | Record one original processing statement with separate status effects and request recovery. |
| `feedback.setStatus` | write | Set the original feedback status once under the supplied request ID. |
| `feedback.submitFeedback` | write | Submit multiple conversations and independent comments once, or append to existing conversations. Preserve per-item effects and reconcile the original batch without replay. |
| `html.capture` | observe | Freeze original element context, structure and available visuals; optional screenshotRole captures only that image scope |
| `html.capturePage` | observe | Capture page structure or available screenshot without selecting an element |
| `html.getTargetAtPoint` | observe | Resolve a page-owned element at viewport CSS pixel coordinates |
| `html.query` | observe | Find bounded page-owned HTML targets; selector is CSS and tool UI is excluded |
| `html.readAccessibility` | observe | Read DOM-derived accessibility attributes and text; this is not the browser accessibility tree |
| `html.readBox` | observe | Read viewport CSS pixel bounds for the original element |
| `html.readStructure` | observe | Read bounded DOM-derived structure from the original HTML provider |
| `html.readTarget` | observe | Read original bounded element context; never return a live DOM handle |
| `notes.acknowledge` | draft | Release a known original result; its ID remains a non-replayable tombstone |
| `notes.addCapture` | draft | Add frozen HTML/Runtime context locally; never retain or submit |
| `notes.addImage` | draft | Add an image locally using the original resource validation |
| `notes.addReference` | draft | Add a frozen context snapshot locally |
| `notes.addResource` | draft | Add original user-provided bytes and a stable marker locally |
| `notes.addRetainedCapture` | draft | Add a previously retained capture using its original receipt; never retain again |
| `notes.appendText` | draft | Append text at the end of the original body |
| `notes.comments.commit` | draft | Keep the current comment and its materials in this conversation, then prepare the next local comment |
| `notes.comments.remove` | draft | Remove one retained local comment without changing any other comment or material |
| `notes.comments.update` | draft | Edit one retained comment body without changing its materials or identity |
| `notes.flush` | persist | Drain the original save queue; saved means original persistence confirmed |
| `notes.format` | observe | Format the current frozen Notes content for handoff |
| `notes.library.create` | persist | Flush current work and create one original local idea |
| `notes.library.list` | observe | Read bounded original Ideas library summaries and collection revision |
| `notes.library.open` | persist, presentation | Flush and open an existing original idea without discarding unsaved work |
| `notes.library.read` | observe | Read an original saved idea; the active item includes original unsaved editor content |
| `notes.library.remove` | persist | Remove the selected original idea after safe flush; keep an editable current idea |
| `notes.library.saveCurrent` | persist | Drain the current original idea to its collection |
| `notes.library.submit` | persist, submit | Submit selected original ideas as conversations through the existing host journal; retain per-item receipts |
| `notes.library.updateMetadata` | persist | Update tags and optional title under the original collection revision |
| `notes.lookupRequest` | observe | Look up the original Notes session request without replaying effects |
| `notes.read` | observe | Read original current Notes content and edit/persistence versions |
| `notes.removeMaterial` | draft | Remove one material and its body markers, retaining all other stable IDs |
| `notes.submission.recover` | observe | Reconcile the original unknown submission without resubmitting |
| `notes.submission.submit` | persist, submit | Submit the exact expected original draft through its existing host journal |
| `notes.update` | draft | Patch title/body without changing materials; null clears title |
| `objects.capture` | observe | Freeze an original object into the existing Notes resource input; no Notes write occurs |
| `objects.captureImage` | observe | Capture original selected HTML/React pixels or whole registered Canvas as a native image resource accepted by notes.addResource; missing pixels fail explicitly, no Notes or system clipboard write occurs |
| `objects.describe` | observe | Validate the original object and describe applicable native methods; methods reference this same contract |
| `objects.getAtPoint` | observe | Resolve an object using the selected source native hit test, in viewport CSS pixels; bounds alone never establish a hit |
| `objects.getOperations` | observe | Discover original component operations and revision; other object kinds explicitly report unsupported |
| `objects.invokeOperation` | write | Invoke one discovered original component operation; retain native revision, policy, confirmation, trace and unknown-outcome semantics |
| `objects.listSources` | observe | Discover bounded current DOM, React, Canvas, state and resource sources; no raw instances or cross-frame authority |
| `objects.query` | observe | Obtain scoped object handles from one discovered source; each page is a fresh bounded observation, not a stable snapshot |
| `objects.read` | observe | Read an original object through its domain provider; preserve typed native result variants and bounded observation gaps |
| `panels.cancelPicking` | presentation | Cancel original picking and release interaction |
| `panels.collapse` | presentation | Collapse the original panel without clearing its content |
| `panels.focus` | presentation | Open the original panel and focus its first interactive control |
| `panels.highlight` | presentation | Paint a borrowed scoped target without changing application state; null releases this API highlight |
| `panels.list` | observe | Observe current original Workspace panel state |
| `panels.open` | presentation | Open and activate the original panel |
| `panels.select` | presentation | Select an original scoped target in the actual inspector |
| `panels.startPicking` | presentation | Start original exclusive HTML/Runtime picking |
| `resources.captureConsole` | observe | Freeze available original Console errors as text material, retaining collection limits and gaps; never recover earlier history |
| `resources.import` | draft | Import local frozen capture or supplied bytes; no Notes insertion, retention or upload |
| `resources.list` | observe | List current Notes materials and explicitly imported local resources without bytes |
| `resources.read` | observe | Read a frozen capture lane or bounded UTF-8 attachment text; offsets for attachments are bytes |
| `resources.readBytes` | observe | Read bounded original attachment bytes as base64; never fetch arbitrary URLs |
| `resources.stat` | observe | Read resource metadata without recapturing or uploading |
| `runtime.capture` | observe | Freeze component context from the current admitted Runtime scope |
| `runtime.getInfo` | observe | Read the original admitted Runtime scope; native RPC input uses its exact sessionId |
| `runtime.local.capture` | observe | Freeze actual local React detail as JSON material; no source identity is synthesized |
| `runtime.local.getAtPoint` | observe | Resolve local React ownership through the original DOM hit and same observer; tool roots and unrelated DOM have no component |
| `runtime.local.list` | observe | Observe bounded local React components and available descendant-DOM viewport bounds without instrumentation; IDs belong to this observer only |
| `runtime.local.read` | observe | Read current local React props/state slots and explicit observation gaps |
| `runtime.local.readBox` | observe | Read the selected original local React component descendant-DOM viewport bounds; null means no measurable host box |
| `runtime.readStructure` | observe | Read bounded Runtime structure using the original provider |
| `runtime.rpc.cancel_component_inventory` | read | Request cancellation of own inventory |
| `runtime.rpc.capture_review_preview` | write | capture review preview |
| `runtime.rpc.capture_visual_context` | write | capture visual context |
| `runtime.rpc.compare_visual_snapshot` | read | compare visual snapshot |
| `runtime.rpc.create_review_issue` | write | create review issue |
| `runtime.rpc.create_review_issue_capture` | write | create review issue capture |
| `runtime.rpc.create_visual_snapshot` | write | create visual snapshot |
| `runtime.rpc.detect_review_anomalies` | read | detect review anomalies |
| `runtime.rpc.detect_visual_anomalies` | read | detect visual anomalies |
| `runtime.rpc.dive_into_component` | read | dive into component |
| `runtime.rpc.get_adapter_health` | read | get adapter health |
| `runtime.rpc.get_audit_run` | read | get audit run |
| `runtime.rpc.get_cancellable_component_inventory` | read | Read caller-owned cancellable inventory |
| `runtime.rpc.get_component_at_point` | read | get component at point |
| `runtime.rpc.get_component_box` | read | get component box |
| `runtime.rpc.get_component_exploration` | read | get component exploration |
| `runtime.rpc.get_component_inventory_observation` | read | Observe inventory candidate geometry |
| `runtime.rpc.get_component_operations` | read | get component operations |
| `runtime.rpc.get_component_source` | read | get component source |
| `runtime.rpc.get_component_state` | read | get component state |
| `runtime.rpc.get_component_summary` | read | get component summary |
| `runtime.rpc.get_computed_style` | read | get computed style |
| `runtime.rpc.get_global_state` | read | Read one explicitly registered state source at its discovered generation as a bounded serialized snapshot; no actions or fetchers run |
| `runtime.rpc.get_inspection_annotation` | read | getInspectionAnnotation |
| `runtime.rpc.get_issue_reference_image` | read | get issue reference image |
| `runtime.rpc.get_issue_screenshot` | read | get issue screenshot |
| `runtime.rpc.get_issue_trace` | read | get issue trace |
| `runtime.rpc.get_issues` | read | get issues |
| `runtime.rpc.get_layout_relations` | read | Read copied geometry and deterministic layout relations from one original visual capture, with CSS viewport coordinates and explicit limits |
| `runtime.rpc.get_page_snapshot` | read | get page snapshot |
| `runtime.rpc.get_persistent_issue_scopes` | read | get persistent issue scopes |
| `runtime.rpc.get_persistent_issue_trace` | read | get persistent issue trace |
| `runtime.rpc.get_persistent_issues` | read | get persistent issues |
| `runtime.rpc.get_recent_operation_traces` | read | get recent operation traces |
| `runtime.rpc.get_recent_timeline` | read | get recent timeline |
| `runtime.rpc.get_review_context` | read | get review context |
| `runtime.rpc.get_review_issue_capture_plan` | read | get review issue capture plan |
| `runtime.rpc.get_runtime_info` | read | get runtime info |
| `runtime.rpc.get_state_sources` | read | List explicitly registered Zustand stores and Query clients with source identity and context generation; never inspect arbitrary globals |
| `runtime.rpc.get_style_attribution` | read | get style attribution |
| `runtime.rpc.get_style_sources` | read | get style sources |
| `runtime.rpc.handle_inspection_annotation` | write | handleInspectionAnnotation |
| `runtime.rpc.invoke_component_operation` | write | invoke component operation |
| `runtime.rpc.overlay.highlight_component` | write | overlay highlight component |
| `runtime.rpc.overlay.set_inspect_mode` | write | overlay set inspect mode |
| `runtime.rpc.overlay.set_interaction_control` | write | overlay set interaction control |
| `runtime.rpc.overlay.set_review_mode` | write | overlay set review mode |
| `runtime.rpc.promote_issue` | write | promote issue |
| `runtime.rpc.promote_issue_capture` | write | promote issue capture |
| `runtime.rpc.read_network_evidence` | write | read network evidence |
| `runtime.rpc.reply_inspection_annotation` | write | replyInspectionAnnotation |
| `runtime.rpc.resolve_issue` | write | resolve issue |
| `runtime.rpc.run_component_audit` | write | run component audit |
| `runtime.rpc.run_page_audit` | write | run page audit |
| `runtime.rpc.search_components` | read | search components |
