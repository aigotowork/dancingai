# Inspection context

`@dancingai/inspection-context` owns portable HTML/Runtime snapshot values, bounded provider contracts and independent retained context reading. It has no Node, Chrome, Runtime transport or Feedback application dependency. Hosts supply `InspectionProvider` acquisition and a narrow `ContextResources` byte port. `InspectionProvider.readStructure` defaults to depth 1; supplied depths must be positive integers. Request depth 2000 (the node budget) for bounded full-depth exploration, never Infinity.

`createContextService({resources, directory})` borrows an existing Resource owner and an explicit relative context directory. `importCapture({capture})` freezes the input before awaiting, saves original image bytes as Resources, then publishes the JSON manifest Resource. A saved reference contains the manifest's durable `resourceAddress` and summary. No Annotation, Issue, index or second storage service is created. Resource addresses replace the earlier proposed caller UUID identity: imports are not idempotent and must never be automatically retried. Partial/unknown outcomes preserve original import steps, including attempted addresses; no saved reference is advertised without the manifest.

`read(resourceAddress, lane = 'summary')` reads only retained original bytes under the configured directory. Available lanes are `summary`, `snapshot`, `structure`, `source`, `state`, `visual`; absence returns `unavailable`, and a missing Resource returns `not-found`. Source is original source-location metadata, not fetched source code. Summary reads do not load images. Visual reads return the original bytes as canonical base64. Reads require no live page or Runtime. The Resource owner verifies declared byte integrity; this service never rewrites stored records.

Limits reject input rather than truncate: 8 MiB total capture JSON, 1,000,000 bytes for a snapshot, 2,000 unique structure nodes, four images, JSON depth 64 and 100,000 values. Node IDs are at most 512 characters. Structure and visual lanes retain their own provenance and capture time. DOM observations never acquire fabricated component or source identity.

`captureStructure(inventory, selectedId?)` retains the semantic page overview at depth3 plus
the original selected path and subtree at depth3. `focusContextStructure(structure, selectedId)`
projects a selected component's two semantic ancestor and two semantic descendant layers.
Technical wrappers do not consume semantic depth; their original chains and parent IDs stay
in the frozen graph. Both functions preserve actual omission/provider facts, source metadata
and child counts. `formatContextStructure` defaults to compact semantic nested tags without
internal IDs and shows known omitted child branches; explicit options expose IDs, source
and technical wrappers.

HTML snapshots reuse `accessibility.attributes` for bounded supplied semantics: the finite
role/ARIA allowlist plus `title`, `alt`, `id`, `href`, `type`, `data-testid`,
`data-component` and `data-section`. There are at most32 entries of512 characters.
IDs are identifier tokens up to256 characters; named data markers are tokens up to128
using Unicode letters/digits and `_ . : / -`. Type is a128-character alphanumeric/MIME
token. Arbitrary data payloads, class/style/dimensions, handlers and control values are
excluded. Empty alt remains an original data fact.

Capture resolves supplied hrefs against the actual Document base and retains only absolute
HTTP(S) targets after omitting credentials/query/fragment. Empty, fragment-only,
unsupported and oversized targets are omitted with a structured gap. Source hrefs are
bounded to2048 characters before URL parsing and retained targets to512. Canonical
validation rejects unnormalized/credentialled/query/fragment targets rather than silently
rewriting retained input. `validElementAccessibilityAttribute` is the shared pure guard.

`elementContextProperties(context)` returns one readonly `{key,value}` list for details
and copy. It hides missing/empty facts, computed hidden/focusable false and exact aliases;
explicit supplied ARIA false values remain. `formatElementAccessibility` formats those
same values. `formatContextStructure` uses concise `+N` omission comments. Copying a
provided structure avoids duplicate aggregate text and missing-image placeholders;
original gaps/provenance stay in structured data. Hosts reuse the same selected-root,
selected-ID and depth result for display and copy.

Runtime `ComponentContext` optionally retains `props?: ContextJson` and
`rendered?: ComponentRenderedContent`. Props are the original bounded serialized value,
including literal redaction/truncation/function markers; this package never reads live
props or reconstitutes callbacks/elements. Props allow at most32768 serialized JSON
characters,600 values, depth8,51 entries per container,2000 characters per key and2020
characters per value string. The2000-character key bound applies only inside the
component snapshot's props; other Context JSON retains its1024-character key limit.
Rendered facts contain up to16 actual component-owned roots with `tag`, optional
`role/name/description`, and `text`, plus original `truncated/gaps` coverage. Their combined
text is at most4000 characters; gaps are at most32 entries of512 characters. Indexed
child-component content remains the native producer's separate responsibility.

Hosts copy independent native found values into these optional fields. An unavailable
lane leaves its field absent and preserves its original reason in `snapshot.gaps` as
`Runtime props unavailable: ...` or `Runtime rendered content unavailable: ...`.
The native detail observation time supplies `snapshot.capturedAt` in ISO form; retained
state envelopes, structure and images keep their own original times. Hook/source failures
do not invalidate independently available props or rendered content. Existing snapshots
without either field remain valid. Both facts live in the existing snapshot read lane.
`formatComponentContextDetails(context)` supplies a pure compact summary, also used by
`formatContextCapture`; summary omissions do not alter retained original facts. It omits
the known top-level injected use-site identity props and exact routine DOM algorithm
notes, then deduplicates gaps before applying summary limits. Semantic props (including
false/zero and user `data-*` values), unfamiliar gaps, actual failures and truncation
remain eligible. The snapshot read lane preserves all original props and gaps.

`stopAdmission()` rejects new calls; `whenDrained()` waits for admitted work. Neither closes the borrowed Resource owner. Hosts must drain this service before disposing that owner. HTTP routes, origin policy and resolvable reader URLs belong to API.

Run `npm test` for portable frozen-value, partial/unknown import and lifecycle checks. Actual temporary file Resources and original-listener restart reading are tested in `apps/api/test/context.test.mjs`.

## 可执行操作

`contextContract` 公开 `importCapture({capture})` 与 `read({resourceAddress, lane?})`；`ContextClient` 使用官方 oRPC 类型推导。`createContextCaller(service)` 绑定既有 `ContextService`，借用其 Resource/lifecycle，不执行自动重试。调用者仍由宿主控制 root/actor admission。公共值从 native Zod schemas 推导，root 导出 `contextSnapshotSchema`、`contextCaptureSchema`、`contextReferenceSchema`、`contextSummarySchema`、`contextLaneSchemas`、`contextImportResultSchema`、`contextReadResultSchema`。

Capture 的原字节/复杂度/props/节点身份/图片 canonical 限制作为 executable refinement 保留；投影的 JSON Schema 不替代这些规则。Caller 保留 partial/unknown 导入步骤，并拒绝与请求 address/lane 不符的读取结果。允许的原始 JSON 扩展字段随 capture 保留，不经解析丢弃。原 portable API 的 `context import` 包装返回语义由 API 拥有；本域 CLI 投影使用 `context retain` / `context retained-read`。
