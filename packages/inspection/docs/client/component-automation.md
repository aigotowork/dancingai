# Component automation

For short Console reads and one operation, the installed facade provides a thin
`components` API over these same leases:

```ts
const runtime = window.dancingai?.runtime;
const snapshot = runtime?.components.list();
const record = snapshot?.status === "ready"
  ? snapshot.records.find((item) => item.displayName === "Editor")
  : undefined;
if (runtime && record) {
  const target = { componentId: record.id };
  console.log(runtime.components.read(target));
  console.log(await runtime.components.readState(target));
  console.log(await runtime.components.discoverOperations(target));
  const result = await runtime.components.invokeOperation(target, "submit", {
    initiator: "human", confirmed: true,
  });
  console.log(result);
}
```

The ID comes from the current list and is matched exactly against a committed
snapshot; remounted IDs are `not-found`. `displayName` in this example selects a
candidate for the caller to inspect, but is never a target matching condition.
Use the optional `{name, key?, scope?}` target for authored semantic identity.
`discoverOperations` returns descriptions only. `invokeOperation` makes one fresh
resolution, discovery and one-use invocation, returns the original Core result, and
does not retry or assume confirmation. Use the lease API below when a consumer needs
to hold one capture/operation grant across several steps.

Development hosts borrow the installed Client through `@dancingai/client`. A static
target describes intent before a page exists. Only `resolve` or `waitFor` binds it to
one current mounted component; no component registry, producer or runner is created.

```ts
import { getActiveDebugTools, type ComponentAutomationTarget } from "@dancingai/client";

const target: ComponentAutomationTarget = {
  name: "ProfileEditor", key: "account-A", scope: { name: "AccountScene" },
  description: "Edit the selected account profile",
};
const automation = getActiveDebugTools()?.acquireComponentAutomation(document, { initiator: "human" });
if (!automation) throw new Error("Development Client unavailable");
try {
  const selected = await automation.waitFor(target, { timeoutMs: 5000 });
  if (selected.status !== "resolved") throw new Error(selected.status);
  const discovery = await automation.discover(selected.handle);
  if (discovery.status !== "discovered") throw new Error(discovery.status);
  const matches = discovery.operations.filter(op => op.descriptor.name === "getSnapshot" && op.descriptor.source === "ref");
  if (matches.length !== 1) throw new Error("No unique public snapshot method");
  const receipt = await automation.invoke(matches[0]!);
  if (receipt.status === "completed" && receipt.result.trace.terminal.status === "succeeded") {
    console.log(receipt.result.trace.terminal.value);
  }
} finally {
  automation.dispose();
}
```

Use the existing Vite annotations at JSX use-sites, for example
`<Scene debugName="AccountScene" />` and
`<Editor debugName="ProfileEditor" key={account.id} ref={editorRef} />`.
`debugMeta={{ name: "ProfileEditor", role: "editor", domain: "account" }}` supplies
optional exact role/domain conditions. An ordinary component display name is not a
declared semantic name. Metadata is static; descriptions are author explanations and
never matching conditions. This API does not infer types or availability from a
dynamic public ref. Consumers may reuse ordinary business interfaces in their adapter.

Matching uses only complete committed records. The scope must itself resolve uniquely
and the target must be a semantic descendant (not necessarily an immediate child).
The key is the nearest key within the selected component's original definition/key
locator segment, after the preceding component definition. Missing/withheld locator
evidence is `unsupported`; another component's key and sibling positions are never
substituted. Use-site locators are source-dependent clues, not persistent business IDs.
Duplicate names/keys return `ambiguous`, and a missing target returns `not-found`.
Wrapping or restructuring that moves the business key across a component boundary
requires the author to update the semantic target/annotation deliberately.

The existing ref provider supports `setValue(value)`, `submit()` and the explicit
zero-argument `getSnapshot()` public state convention. Implement `getSnapshot()` as
a read of actual public state: draft and confirmed data may differ. Its descriptor is
`read` and discovery/invocation share Runtime React's default protocol table. The result
uses normal bounded serialization; it is neither automatically inferred Props nor a
restore command. `validate()` still means validation. Unknown method names remain
unsupported. `observe(handle)` separately returns Core's raw state result, including
missing Hook-map/provider outcomes; it does not manufacture business state.

Every invocation uses Core's discovery revision, argument schema, safety policy,
confirmation and original terminal trace. Mutation/network-read require explicit
confirmation as determined by Core; `initiator` alone grants no safety exemption.
An operation object is a one-use grant: `invoke` never re-resolves, rediscovers or retries.
`completed` includes Core's success/rejection/error, while `unknown` means no reply was
obtained. Neither cancellation nor stale identity proves that an effect was undone.
Rediscovery is a new explicit attempt, never recovery permission for an unknown effect.
Known terminal results remain readable if a render invalidated the target while the
operation ran; `current: false` makes that distinction explicit. Business assertions
still require independent observations. Core's bounded trace retention is unchanged;
the consumer owns saved receipts and external request/commit accounting.

Handles belong to one exact lease and capture revision. Capture invalidation, remount
or definition update makes them stale. A reorder can preserve the key and mounted ID
while still requiring a fresh handle. Client disposal/replacement, connection suspension,
session transition and borrower disposal revoke the lease. Local-project discovery retries may suspend a connection and revoke automation even while read-only component observation remains available. Exact Document identity is
required; Original browser navigation observations revoke it even for an A → B → A URL trip; Document/URL checks also run on every use. Acquire a new explicit lease
and resolve again after such transitions. Same-realm object identity is authority:
copied handles and operation objects cannot be sent to another frame/process or lease.

Only `waitFor` repeats a read, on producer publication, for pending/missing targets.
It returns ambiguity/unsupported/revocation immediately, accepts cancellation, and bounds
waiting to 60 seconds. A timeout returns the final pending/missing result. Repeated waits
do not execute component methods. Consumer disposal removes subscriptions and aborts
pending operation admission without disposing the shared producer.

`withDomRoots` borrows existing DOM association synchronously for observation such as
bounds or consumer-owned visible part attributes. Do not retain roots or perform input
inside the callback. Real keyboard/pointer actions belong to the browser driver and its
actionability checks; a component method does not prove that an overlay-free click or
form event happened. No DOM action port, cross-process handle transport, part registry,
generic author DSL or automatic dynamic state description is included.

Keep the import inside the development-only entry. The Vite production exclusion
contract remains mandatory. See [the canonical declarations](../src/automation/component-automation-contract.ts),
[React provider semantics](../../runtime-react/docs/provider-ports.md) and
[the real browser check](../test/automation/component-automation.browser.mjs).
