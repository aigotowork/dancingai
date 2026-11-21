import type {
  ComponentOperationProviderContext,
  ComponentOperationProviderInvocation,
  ComponentStateCollectionContext,
} from "@dancingai/inspection/core";
import type { ComponentIndexRecord, DebugUseSiteDefinition } from "@dancingai/inspection-contracts/values";
import { afterEach, describe, expect, it } from "vitest";
import { installReact19ComponentIdentity } from "../../../src/runtime/react/component/React19ComponentIndexDriver.js";
import type {
  React19ComponentIndexDriverOptions,
  ReactIdentityProducer,
} from "../../../src/runtime/react/component/ReactComponentIndexer.js";
import type { ReactProviderPortLease } from "../../../src/runtime/react/component/ReactProviderPortLease.js";
import type { ReactOperationDiscoveryPortSnapshot } from "../../../src/runtime/react/operation/ReactOperationProviderPort.js";
import type { HookSourceMap, HookSourceMapLookup } from "../../../src/runtime/react/state/HookSourceMapResolver.js";

const USE_SITE_ID = "dus_00000000000000000000000000000021";
const definition: DebugUseSiteDefinition = {
  useSiteId: USE_SITE_ID,
  displayName: "OperationPanel",
  source: { file: "src/OperationPanel.tsx", line: 7, column: 2 },
};

const producers: ReactIdentityProducer[] = [];

afterEach(() => {
  for (const producer of producers.splice(0)) producer.dispose();
  Reflect.deleteProperty(globalThis, "__REACT_DEVTOOLS_GLOBAL_HOOK__");
});

describe("React producer public-operation provider", () => {
  it("keeps RefundForm-shaped native operations scoped across validation and remount", async () => {
    const privateHandlers = {
      onAmountChange(): void {},
      onReasonChange(): void {},
      onReset(): void {},
      onRetry(): void {},
      onSubmit(): void {},
      onValidate(): void {},
    };
    const fixture = createFixture({ props: privateHandlers });
    const firstSubmit = attachRefundFormShape(fixture.component, true);
    const producer = installFixture(fixture);
    const firstRecord = supportAndRefresh(producer, fixture, 1);
    const lease = producer.acquireProviderPorts();
    const firstContext = providerContext(firstRecord, 1);

    const disabled = requireDiscovery(lease, firstContext);
    expect(disabled.operations).toEqual([]);

    firstSubmit.memoizedProps = { type: "submit", disabled: false };
    fixture.hook.onCommitFiberRoot?.(fixture.rendererId, fixture.root);
    const validated = producer.refresh({ generation: 2, definitionGeneration: 0 });
    expect(validated.status).toBe("ok");
    if (validated.status !== "ok") throw new Error("expected validated RefundForm capture");
    const validatedRecord = validated.value.records[0];
    if (validatedRecord === undefined) throw new Error("expected validated RefundForm record");
    let submitClicks = 0;
    const submitElement = firstSubmit.stateNode as FakeElement;
    submitElement.click = (): void => {
      submitClicks += 1;
    };
    const found = lease.operationDiscovery.discover(providerContext(validatedRecord, 2));
    expect(found.status).toBe("ok");
    if (found.status !== "ok") throw new Error("expected RefundForm operation discovery");
    expect(found.producerEpoch).toBeGreaterThan(0);
    expect(found.mountedRevision).toBeGreaterThan(0);
    expect(found.value).toEqual({
      operations: [
        {
          id: `${validatedRecord.id}:ui:submit`,
          componentId: validatedRecord.id,
          name: "submit",
          source: "ui",
          safety: "mutation",
          description: "Submit the component through its explicit form UI.",
        },
      ],
      diagnostics: [],
    });
    expect(JSON.stringify(found.value)).not.toMatch(
      /onAmountChange|onReasonChange|onReset|onRetry|onSubmit|onValidate/,
    );

    const submitOperation = operation(found.value, "submit");
    await expect(
      lease.invocation.invoke(
        invocation(validatedRecord.id, submitOperation, "refund-form-revision"),
        providerContext(validatedRecord, 2),
      ),
    ).resolves.toMatchObject({ status: "ok" });
    await expect(
      lease.invocation.invoke(
        invocation(validatedRecord.id, submitOperation, "wrong-refund-form-revision"),
        providerContext(validatedRecord, 2),
      ),
    ).resolves.toMatchObject({ status: "stale", reason: "discovery-revision-stale" });
    expect(submitClicks).toBe(1);

    fixture.hook.onCommitFiberRoot?.(fixture.rendererId, fixture.root);
    await expect(
      lease.invocation.invoke(
        invocation(validatedRecord.id, submitOperation, "refund-form-revision"),
        providerContext(validatedRecord, 2),
      ),
    ).resolves.toMatchObject({ status: "stale", reason: "producer-invalidated" });
    expect(submitClicks).toBe(1);

    const replacement = fiber(0, fixture.hostRoot);
    replacement.type = fixture.component.type;
    replacement.elementType = fixture.component.elementType;
    replacement.memoizedProps = { ...fixture.component.memoizedProps };
    attachRefundFormShape(replacement, false);
    fixture.hostRoot.child = replacement;
    fixture.hook.onCommitFiberRoot?.(fixture.rendererId, fixture.root);
    const remounted = producer.refresh({ generation: 3, definitionGeneration: 0 });
    expect(remounted.status).toBe("ok");
    if (remounted.status !== "ok") throw new Error("expected remounted RefundForm capture");
    const remountedRecord = remounted.value.records[0];
    if (remountedRecord === undefined) throw new Error("expected remounted RefundForm record");
    expect(remountedRecord.id).not.toBe(validatedRecord.id);
    expect(lease.operationDiscovery.discover(providerContext(validatedRecord, 2))).toEqual({
      capability: "component-operation-provider",
      status: "not-found",
      reason: "component-not-found",
    });
    expect(requireDiscovery(lease, providerContext(remountedRecord, 3)).operations).toMatchObject([
      { componentId: remountedRecord.id, name: "submit", safety: "mutation" },
    ]);
  });

  it("lazily discovers and invokes controlled semantics with one opaque discovery binding", async () => {
    const values: unknown[] = [];
    const fixture = createFixture({
      props: {
        open: false,
        onOpenChange(value: unknown) {
          values.push(value);
          return { ok: true, secretToken: "hidden" };
        },
      },
    });
    const producer = installFixture(fixture);
    const firstLease = producer.acquireProviderPorts();

    expect(producer.acquireProviderPorts()).toBe(firstLease);
    expect(values).toEqual([]);
    const record = supportAndRefresh(producer, fixture, 1);
    const context = providerContext(record, 1);
    const discovered = firstLease.operationDiscovery.discover(context);

    expect(discovered.status).toBe("ok");
    if (discovered.status !== "ok") throw new Error("expected controlled discovery");
    expect(discovered.producerEpoch).toBeGreaterThan(0);
    expect(discovered.mountedRevision).toBeGreaterThan(0);
    const open = operation(discovered.value, "open");
    const close = operation(discovered.value, "close");
    expect(values).toEqual([]);

    await expect(
      firstLease.invocation.invoke(invocation(record.id, open, "core-revision-1"), context),
    ).resolves.toMatchObject({
      status: "ok",
      value: { value: { ok: true, secretToken: { $type: "redacted" } } },
    });
    expect(values).toEqual([true]);

    await expect(
      firstLease.invocation.invoke(invocation(record.id, close, "different-revision"), context),
    ).resolves.toEqual({
      capability: "component-operation-provider",
      status: "stale",
      reason: "discovery-revision-stale",
    });
    expect(values).toEqual([true]);
  });

  it("discovers and invokes the explicit getSnapshot read convention without guessing Hooks or validating", async () => {
    let reads = 0;
    const fixture = createFixture({ ref: { current: {
      getSnapshot() { reads++; return { draft: "edited", confirmed: "original", pending: false }; },
    } } });
    const producer = installFixture(fixture);
    const record = supportAndRefresh(producer, fixture, 1);
    const lease = producer.acquireProviderPorts();
    const context = providerContext(record, 1);
    const discovery = lease.operationDiscovery.discover(context);
    expect(discovery.status, JSON.stringify(discovery)).toBe("ok");
    if (discovery.status !== "ok") throw new Error("Expected snapshot discovery");
    const snapshot = operation(discovery.value, "getSnapshot");
    expect(snapshot).toMatchObject({ safety: "read", source: "ref" });
    expect(reads).toBe(0);
    await expect(lease.invocation.invoke(invocation(record.id, snapshot, "snapshot-revision"), context))
      .resolves.toMatchObject({ status: "ok", value: { value: { draft: "edited", confirmed: "original", pending: false } } });
    expect(reads).toBe(1);
    producer.dispose();
  });

  it("lends only the current non-DOM ref handle and advances its mounted revision", async () => {
    let validations = 0;
    const handle = {
      validate(): boolean {
        validations += 1;
        return true;
      },
      customAction(): void {},
    };
    const ref = { current: handle };
    const fixture = createFixture({ ref });
    const producer = installFixture(fixture);
    const firstRecord = supportAndRefresh(producer, fixture, 1);
    const lease = producer.acquireProviderPorts();
    const firstContext = providerContext(firstRecord, 1);
    const firstPublic = lease.publicContext.resolve(firstContext);

    expect(firstPublic.status).toBe("ok");
    if (firstPublic.status !== "ok") throw new Error("expected public ref context");
    expect(firstPublic.value.publicApis).toHaveLength(1);
    expect(firstPublic.value.publicApis[0]).toMatchObject({
      id: `${firstRecord.id}:ref`,
      kind: "ref",
      label: "OperationPanel",
    });
    expect(firstPublic.value.publicApis[0]?.handle).toBe(handle);
    expect(JSON.stringify(firstPublic.value)).not.toContain("current");
    expect(firstPublic.mountedRevision).toBeGreaterThan(0);

    const discovered = requireDiscovery(lease, firstContext);
    const validate = operation(discovered, "validate");
    await expect(
      lease.invocation.invoke(
        invocation(firstRecord.id, validate, "core-ref-revision"),
        firstContext,
      ),
    ).resolves.toMatchObject({ status: "ok", value: { value: true } });
    expect(validations).toBe(1);

    let replacementValidations = 0;
    const replacementHandle = {
      validate(): boolean {
        replacementValidations += 1;
        return false;
      },
      customAction(): void {},
    };
    ref.current = replacementHandle;
    const replacedPublic = lease.publicContext.resolve(firstContext);
    expect(replacedPublic.status).toBe("ok");
    if (replacedPublic.status !== "ok") throw new Error("expected replaced public context");
    expect(replacedPublic.value.lifecycle.revision).toBeGreaterThan(
      firstPublic.value.lifecycle.revision,
    );
    expect(replacedPublic.mountedRevision).toBe(firstPublic.mountedRevision);
    expect(replacedPublic.value.publicApis[0]?.handle).toBe(replacementHandle);
    await expect(
      lease.invocation.invoke(
        invocation(firstRecord.id, validate, "core-ref-revision"),
        firstContext,
      ),
    ).resolves.toMatchObject({ status: "stale", reason: "mounted-revision-changed" });
    expect(validations).toBe(1);
    expect(replacementValidations).toBe(0);

    fixture.hook.onCommitFiberRoot?.(fixture.rendererId, fixture.root);
    const refreshed = producer.refresh({ generation: 2, definitionGeneration: 0 });
    expect(refreshed.status).toBe("ok");
    if (refreshed.status !== "ok") throw new Error("expected refreshed public context");
    const secondRecord = refreshed.value.records[0];
    if (secondRecord === undefined) throw new Error("expected refreshed record");
    const secondPublic = lease.publicContext.resolve(providerContext(secondRecord, 2));
    expect(secondPublic.status).toBe("ok");
    if (secondPublic.status !== "ok") throw new Error("expected refreshed public context");
    expect(secondPublic.value.lifecycle.revision).toBeGreaterThan(
      replacedPublic.value.lifecycle.revision,
    );
    expect(secondPublic.mountedRevision).toBeGreaterThan(replacedPublic.mountedRevision);
    expect(secondPublic.value.publicApis[0]?.handle).toBe(replacementHandle);
  });

  it("rejects a Core context from a superseded capture while the replacement remains discoverable", () => {
    const fixture = createFixture({
      props: {
        open: false,
        onOpenChange(): void {},
      },
    });
    const producer = installFixture(fixture);
    const firstRecord = supportAndRefresh(producer, fixture, 1);
    const lease = producer.acquireProviderPorts();

    expect(lease.operationDiscovery.discover(providerContext(firstRecord, 1))).toMatchObject({
      status: "ok",
    });

    const replacement = fiber(0, fixture.hostRoot);
    replacement.type = fixture.component.type;
    replacement.elementType = fixture.component.elementType;
    replacement.memoizedProps = { ...fixture.component.memoizedProps };
    fixture.hostRoot.child = replacement;
    fixture.hook.onCommitFiberRoot?.(fixture.rendererId, fixture.root);

    const refreshed = producer.refresh({ generation: 2, definitionGeneration: 0 });
    expect(refreshed.status).toBe("ok");
    if (refreshed.status !== "ok") throw new Error("expected replacement capture");
    const replacementRecord = refreshed.value.records[0];
    if (replacementRecord === undefined) throw new Error("expected replacement record");
    expect(replacementRecord.id).not.toBe(firstRecord.id);

    // Runtime React has committed the replacement before Client publishes it to Core.
    expect(lease.operationDiscovery.discover(providerContext(firstRecord, 1))).toEqual({
      capability: "component-operation-provider",
      status: "not-found",
      reason: "component-not-found",
    });
    expect(lease.publicContext.resolve(providerContext(firstRecord, 1))).toEqual({
      capability: "component-operation-provider",
      status: "not-found",
      reason: "component-not-found",
    });
    expect(lease.operationDiscovery.discover(providerContext(replacementRecord, 2))).toMatchObject({
      status: "ok",
    });
    expect(lease.publicContext.resolve(providerContext(replacementRecord, 2))).toMatchObject({
      status: "ok",
    });
  });

  it("revalidates an exactly referenced class instance before invoking its allowlisted method", async () => {
    class Panel {
      submissions = 0;

      submit(): { submitted: boolean } {
        this.submissions += 1;
        return { submitted: true };
      }
    }
    const instance = new Panel();
    const fixture = createFixture({
      tag: 1,
      ref: { current: instance },
      stateNode: instance,
    });
    const producer = installFixture(fixture);
    const record = supportAndRefresh(producer, fixture, 1);
    const lease = producer.acquireProviderPorts();
    const context = providerContext(record, 1);
    const discovered = requireDiscovery(lease, context);
    const submit = operation(discovered, "submit");

    expect(submit.source).toBe("class-instance");
    const publicContext = lease.publicContext.resolve(context);
    expect(publicContext.status).toBe("ok");
    if (publicContext.status !== "ok") throw new Error("expected class public context");
    expect(publicContext.value.publicApis[0]).toMatchObject({ kind: "class-instance" });
    expect(publicContext.value.publicApis[0]?.handle).toBe(instance);
    await expect(
      lease.invocation.invoke(invocation(record.id, submit, "core-class-revision"), context),
    ).resolves.toMatchObject({
      status: "ok",
      value: { value: { submitted: true } },
    });
    expect(instance.submissions).toBe(1);
  });

  it("discovers and invokes the owner-approved Incident action ref protocol", async () => {
    let retries = 0;
    const handle = {
      protocol: "incident-actions/v1",
      operations: [
        {
          name: "retryIncidentDetails",
          safety: "network-read",
          completion: "incident-detail-terminal",
          owner: "IncidentDetail",
          parameters: [],
          availability: { enabled: true, selectedIncidentId: "incident-transient-001" },
        },
        {
          name: "acknowledgeIncident",
          safety: "mutation",
          completion: "incident-acknowledgement-terminal",
          owner: "IncidentDetail",
          parameters: [],
          availability: { enabled: false, selectedIncidentId: "incident-transient-001" },
        },
      ],
      retryIncidentDetails: async () => {
        retries += 1;
        return { status: "ready", secret: "private" };
      },
      acknowledgeIncident: async () => undefined,
    };
    const fixture = createFixture({ ref: { current: handle } });
    const producer = installFixture(fixture);
    const record = supportAndRefresh(producer, fixture, 1);
    const lease = producer.acquireProviderPorts();
    const context = providerContext(record, 1);
    const discovered = requireDiscovery(lease, context);
    expect(discovered.operations).toEqual([
      expect.objectContaining({
        id: `${record.id}:ref:retryIncidentDetails`,
        name: "retryIncidentDetails",
        source: "ref",
        safety: "network-read",
        parameters: [],
      }),
    ]);
    const retry = operation(discovered, "retryIncidentDetails");
    const result = await lease.invocation.invoke(
      invocation(record.id, retry, "incident-capability-revision"),
      context,
    );
    expect(result).toMatchObject({
      status: "ok",
      value: { value: { status: "ready", secret: { $type: "redacted" } } },
    });
    expect(retries).toBe(1);

    handle.operations[0].availability.enabled = false;
    await expect(
      lease.invocation.invoke(
        invocation(record.id, retry, "incident-capability-revision"),
        context,
      ),
    ).resolves.toMatchObject({ status: "stale", reason: "operation-changed" });
    expect(retries).toBe(1);
  });

  it("executes an explicit owned native UI control without returning its DOM target", async () => {
    let clicks = 0;
    const button = fakeElement("submit-control");
    button.click = (): void => {
      clicks += 1;
    };
    const fixture = createFixture({
      hosts: [
        { type: "form", props: {}, element: fakeElement("form") },
        { type: "button", props: { type: "submit" }, element: button, parent: 0 },
      ],
    });
    const producer = installFixture(fixture);
    const record = supportAndRefresh(producer, fixture, 1);
    const lease = producer.acquireProviderPorts();
    const context = providerContext(record, 1);
    const discovered = requireDiscovery(lease, context);
    const submit = operation(discovered, "submit");

    expect(submit.source).toBe("ui");
    const result = await lease.invocation.invoke(
      invocation(record.id, submit, "core-ui-revision"),
      context,
    );
    expect(result).toMatchObject({
      status: "ok",
      value: { value: { $type: "undefined" } },
    });
    expect(clicks).toBe(1);
    expect(JSON.stringify(result)).not.toContain("submit-control");
  });

  it("reports a successful UI invocation when its side effect emits a React commit", async () => {
    let clicks = 0;
    let emitCommit = (): void => undefined;
    const button = fakeElement("reset-control");
    button.click = (): void => {
      clicks += 1;
      emitCommit();
    };
    const fixture = createFixture({
      hosts: [
        { type: "form", props: {}, element: fakeElement("form") },
        { type: "button", props: { type: "reset" }, element: button, parent: 0 },
      ],
    });
    const producer = installFixture(fixture);
    const record = supportAndRefresh(producer, fixture, 1);
    const lease = producer.acquireProviderPorts();
    const context = providerContext(record, 1);
    const reset = operation(requireDiscovery(lease, context), "reset");
    emitCommit = () => fixture.hook.onCommitFiberRoot?.(fixture.rendererId, fixture.root);

    await expect(
      lease.invocation.invoke(invocation(record.id, reset, "core-ui-commit-revision"), context),
    ).resolves.toMatchObject({
      status: "ok",
      value: { value: { $type: "undefined" } },
    });
    expect(clicks).toBe(1);
  });

  it("executes nothing for stale, unmounted, released, or disposed requests", async () => {
    const stale = controlledFixture();
    const staleProducer = installFixture(stale.fixture);
    const staleRecord = supportAndRefresh(staleProducer, stale.fixture, 1);
    const staleLease = staleProducer.acquireProviderPorts();
    const staleContext = providerContext(staleRecord, 1);
    const staleOperation = operation(requireDiscovery(staleLease, staleContext), "open");
    stale.fixture.hook.onCommitFiberRoot?.(stale.fixture.rendererId, stale.fixture.root);
    await expect(
      staleLease.invocation.invoke(
        invocation(staleRecord.id, staleOperation, "stale-revision"),
        staleContext,
      ),
    ).resolves.toMatchObject({ status: "stale", reason: "producer-invalidated" });
    expect(stale.calls()).toBe(0);

    const unmounted = controlledFixture();
    const unmountedProducer = installFixture(unmounted.fixture);
    const unmountedRecord = supportAndRefresh(unmountedProducer, unmounted.fixture, 1);
    const unmountedLease = unmountedProducer.acquireProviderPorts();
    const unmountedContext = providerContext(unmountedRecord, 1);
    const unmountedOperation = operation(
      requireDiscovery(unmountedLease, unmountedContext),
      "open",
    );
    unmounted.fixture.hostRoot.child = null;
    await expect(
      unmountedLease.invocation.invoke(
        invocation(unmountedRecord.id, unmountedOperation, "unmounted-revision"),
        unmountedContext,
      ),
    ).resolves.toMatchObject({ status: "unmounted" });
    expect(unmounted.calls()).toBe(0);

    const released = controlledFixture();
    const releasedProducer = installFixture(released.fixture);
    const releasedRecord = supportAndRefresh(releasedProducer, released.fixture, 1);
    const releasedLease = releasedProducer.acquireProviderPorts();
    const releasedContext = providerContext(releasedRecord, 1);
    const releasedOperation = operation(requireDiscovery(releasedLease, releasedContext), "open");
    releasedLease.release();
    await expect(
      releasedLease.invocation.invoke(
        invocation(releasedRecord.id, releasedOperation, "released-revision"),
        releasedContext,
      ),
    ).resolves.toMatchObject({ status: "released" });
    expect(released.calls()).toBe(0);

    const disposed = controlledFixture();
    const disposedProducer = installFixture(disposed.fixture);
    const disposedRecord = supportAndRefresh(disposedProducer, disposed.fixture, 1);
    const disposedLease = disposedProducer.acquireProviderPorts();
    const disposedContext = providerContext(disposedRecord, 1);
    const disposedOperation = operation(requireDiscovery(disposedLease, disposedContext), "open");
    disposedProducer.dispose();
    await expect(
      disposedLease.invocation.invoke(
        invocation(disposedRecord.id, disposedOperation, "disposed-revision"),
        disposedContext,
      ),
    ).resolves.toMatchObject({ status: "disposed" });
    expect(disposed.calls()).toBe(0);
  });

  it("denies invalid arguments and source changes, and honors abort before execution", async () => {
    let calls = 0;
    const fixture = createFixture({
      props: {
        value: "before",
        onChange(): void {
          calls += 1;
        },
      },
    });
    const producer = installFixture(fixture);
    const record = supportAndRefresh(producer, fixture, 1);
    const lease = producer.acquireProviderPorts();
    const context = providerContext(record, 1);
    const setValue = operation(requireDiscovery(lease, context), "setValue");

    await expect(
      lease.invocation.invoke(
        { ...invocation(record.id, setValue, "args-revision"), args: [() => undefined] as never },
        context,
      ),
    ).resolves.toMatchObject({ status: "denied", reason: "invalid-arguments" });
    await expect(
      lease.invocation.invoke(
        invocation(record.id, { ...setValue, source: "ref" }, "source-revision", ["next"]),
        context,
      ),
    ).resolves.toMatchObject({ status: "denied", reason: "operation-source-mismatch" });

    const abortController = new AbortController();
    abortController.abort();
    await expect(
      lease.invocation.invoke(
        invocation(record.id, setValue, "abort-revision", ["next"]),
        providerContext(record, 1, abortController.signal),
      ),
    ).resolves.toMatchObject({ status: "aborted" });
    expect(calls).toBe(0);
  });

  it("rejects a controlled callback replacement without retaining either callback", async () => {
    let originalCalls = 0;
    let replacementCalls = 0;
    const fixture = createFixture({
      props: {
        open: false,
        onOpenChange(): void {
          originalCalls += 1;
        },
      },
    });
    const producer = installFixture(fixture);
    const record = supportAndRefresh(producer, fixture, 1);
    const lease = producer.acquireProviderPorts();
    const context = providerContext(record, 1);
    const open = operation(requireDiscovery(lease, context), "open");
    (fixture.component.memoizedProps as Record<string, unknown>).onOpenChange = () => {
      replacementCalls += 1;
    };

    await expect(
      lease.invocation.invoke(
        invocation(record.id, open, "controlled-replacement-revision"),
        context,
      ),
    ).resolves.toMatchObject({ status: "stale", reason: "mounted-revision-changed" });
    expect(originalCalls).toBe(0);
    expect(replacementCalls).toBe(0);
  });

  it("never lends callback refs or DOM handles as Adapter public APIs", () => {
    const callbackFixture = createFixture({ ref: () => undefined });
    const callbackProducer = installFixture(callbackFixture);
    const callbackRecord = supportAndRefresh(callbackProducer, callbackFixture, 1);
    expect(
      callbackProducer
        .acquireProviderPorts()
        .publicContext.resolve(providerContext(callbackRecord, 1)),
    ).toMatchObject({ status: "unsupported", reason: "public-api-unavailable" });

    const domFixture = createFixture({ ref: { current: fakeElement("private-dom-ref") } });
    const domProducer = installFixture(domFixture);
    const domRecord = supportAndRefresh(domProducer, domFixture, 1);
    const context = domProducer
      .acquireProviderPorts()
      .publicContext.resolve(providerContext(domRecord, 1));
    expect(context.status).toBe("ok");
    if (context.status !== "ok") throw new Error("expected filtered DOM context");
    expect(context.value.publicApis).toEqual([]);
  });
});

describe("React producer Hook-state provider", () => {
  it("preserves an empty Hook string accepted by the Core serialized-value contract", () => {
    const fixture = createFixture({ hookValues: [""] });
    const producer = installFixture(fixture, {
      hookSourceMapLookup: () => sourceMap([{ index: 0, name: "filterQuery", kind: "useState" }]),
    });
    const record = supportAndRefresh(producer, fixture, 1);

    expect(
      producer.acquireProviderPorts().hookState.collect(record.id, stateContext(record)),
    ).toMatchObject({
      capability: "component-hook-state-provider",
      status: "ok",
      value: { componentId: record.id, hooks: [{ name: "filterQuery", value: "" }] },
    });
  });

  it("captures the concrete provider outcome for a 16-hook component", () => {
    const hookValues = Array.from({ length: 16 }, () => false);
    const fixture = createFixture({ hookValues });
    const producer = installFixture(fixture, {
      hookSourceMapLookup: () =>
        sourceMap(hookValues.map((_, index) => ({ index, name: `hook${index}`, kind: "unknown" }))),
    });
    const record = supportAndRefresh(producer, fixture, 1);
    expect(
      producer.acquireProviderPorts().hookState.collect(record.id, stateContext(record)),
    ).toMatchObject({ status: "ok" });
  });
  it("stays lazy and returns exact-source named state with explicit redaction", () => {
    let lookupCalls = 0;
    const fixture = createFixture({ hookValues: [{ accessToken: "private", ready: true }] });
    const map = sourceMap([{ index: 0, name: "request", kind: "useState" }]);
    const producer = installFixture(fixture, {
      hookSourceMapLookup(candidate) {
        lookupCalls += 1;
        return candidate === fixture.component.type ? map : undefined;
      },
      now: () => 73,
    });
    const lease = producer.acquireProviderPorts();

    expect(lookupCalls).toBe(0);
    const record = supportAndRefresh(producer, fixture, 1);
    expect(lookupCalls).toBe(0);
    const result = lease.hookState.collect(record.id, stateContext(record));

    expect(result.status).toBe("redacted");
    if (result.status !== "redacted") throw new Error("expected redacted Hook state");
    expect(result.value).toEqual({
      componentId: record.id,
      hooks: [
        {
          index: 0,
          name: "request",
          kind: "useState",
          value: { accessToken: { $type: "redacted" }, ready: true },
          source: { file: "src/OperationPanel.tsx", line: 12, column: 2 },
        },
      ],
      capturedAt: 73,
    });
    expect(result.redactions).toEqual([{ hookIndex: 0, code: "sensitive-value" }]);
    expect(result.producerEpoch).toBeGreaterThan(0);
    expect(result.mountedRevision).toBeGreaterThan(0);
    expect(lookupCalls).toBe(1);
  });

  it("maps React-private Hook state to the Shared unsupported marker and diagnostic", () => {
    const privateFiber = {
      tag: 0,
      return: null,
      child: null,
      sibling: null,
      alternate: null,
    };
    const fixture = createFixture({ hookValues: [privateFiber] });
    const producer = installFixture(fixture, {
      hookSourceMapLookup: () => sourceMap([{ index: 0, name: "privateState", kind: "unknown" }]),
    });
    const record = supportAndRefresh(producer, fixture, 1);
    const result = producer
      .acquireProviderPorts()
      .hookState.collect(record.id, stateContext(record));

    expect(result.status).toBe("redacted");
    if (result.status !== "redacted") throw new Error("expected private-value redaction");
    expect(result.value.hooks).toEqual([
      {
        index: 0,
        name: "privateState",
        kind: "unknown",
        value: { $type: "unsupported" },
        source: { file: "src/OperationPanel.tsx", line: 12, column: 2 },
      },
    ]);
    expect(result.redactions).toEqual([{ hookIndex: 0, code: "private-value" }]);
  });

  it("returns bounded state for a repeated reducer row with cyclic evidence and useId", () => {
    const primary = { code: "trace-connection:primary" } as {
      code: string;
      related?: { code: string; related?: unknown };
    };
    const dependency = { code: "trace-connection:dependency", related: primary };
    primary.related = dependency;
    const reviewState = {
      envelope: {
        accessToken: "local-review-trace-connection-token",
        dependency: primary,
        evidence: Array.from({ length: 60 }, (_, index) => `trace-connection:check-${index + 1}`),
      },
      note: "Confirm that the browser runtime and local server keep one stable session.",
      outcome: "Draft",
      risk: "Low",
    };
    const fixture = createFixture({ hookValues: [reviewState, "r0"] });
    const producer = installFixture(fixture, {
      hookSourceMapLookup: () =>
        sourceMap([
          { index: 0, name: "reviewState", kind: "useReducer" },
          { index: 1, name: "fieldId", kind: "unknown" },
        ]),
    });
    const record = supportAndRefresh(producer, fixture, 1);
    const result = producer
      .acquireProviderPorts()
      .hookState.collect(record.id, stateContext(record));

    expect(result.status).toBe("redacted");
    if (result.status !== "redacted") throw new Error("expected bounded repeated-row state");
    expect(result.value.hooks).toHaveLength(2);
    expect(result.value.hooks?.[0]?.name).toBe("reviewState");
    expect(result.value.hooks?.[1]?.name).toBe("fieldId");
    expect(result.redactions).toEqual(
      expect.arrayContaining([{ hookIndex: 0, code: "bounded-value" }]),
    );
  });

  it("keeps absent, incomplete, and throwing source-map lookups distinct", () => {
    const missingFixture = createFixture({ hookValues: [false] });
    const missingProducer = installFixture(missingFixture);
    const missingRecord = supportAndRefresh(missingProducer, missingFixture, 1);
    expect(
      missingProducer
        .acquireProviderPorts()
        .hookState.collect(missingRecord.id, stateContext(missingRecord)),
    ).toMatchObject({
      status: "unsupported",
      reason: "hook-source-map-not-configured",
    });

    const incompleteFixture = createFixture({ hookValues: [false] });
    const incompleteProducer = installFixture(incompleteFixture, {
      hookSourceMapLookup: () =>
        sourceMap([{ index: 0, name: "open", kind: "useState" }], {
          complete: false,
          diagnostics: [
            {
              code: "dynamic-hook-order",
              source: { file: "src/OperationPanel.tsx", line: 12, column: 2 },
            },
          ],
        }),
    });
    const incompleteRecord = supportAndRefresh(incompleteProducer, incompleteFixture, 1);
    expect(
      incompleteProducer
        .acquireProviderPorts()
        .hookState.collect(incompleteRecord.id, stateContext(incompleteRecord)),
    ).toMatchObject({ status: "unsupported", reason: "source-map-incomplete" });

    const throwingFixture = createFixture({ hookValues: [false] });
    const throwingProducer = installFixture(throwingFixture, {
      hookSourceMapLookup() {
        throw new Error("private provider failure");
      },
    });
    const throwingRecord = supportAndRefresh(throwingProducer, throwingFixture, 1);
    expect(
      throwingProducer
        .acquireProviderPorts()
        .hookState.collect(throwingRecord.id, stateContext(throwingRecord)),
    ).toEqual({
      capability: "component-hook-state-provider",
      status: "error",
      reason: "source-map-provider-failure",
    });
  });

  it("publishes no partial state when a commit invalidates source-map lookup", () => {
    const fixture = createFixture({ hookValues: [false] });
    const producer = installFixture(fixture, {
      hookSourceMapLookup() {
        fixture.hook.onCommitFiberRoot?.(fixture.rendererId, fixture.root);
        return sourceMap([{ index: 0, name: "open", kind: "useState" }]);
      },
    });
    const record = supportAndRefresh(producer, fixture, 1);

    expect(
      producer.acquireProviderPorts().hookState.collect(record.id, stateContext(record)),
    ).toEqual({
      capability: "component-hook-state-provider",
      status: "stale",
      reason: "producer-invalidated",
    });
  });

  it("bounds the aggregate serialized Hook snapshot to Runtime Core's node limit", () => {
    const hookValues = Array.from({ length: 100 }, (_, index) => ({
      index,
      nested: { values: Array.from({ length: 20 }, () => index) },
    }));
    const fixture = createFixture({ hookValues });
    const producer = installFixture(fixture, {
      hookSourceMapLookup: () =>
        sourceMap(
          hookValues.map((_, index) => ({
            index,
            name: `value${index}`,
            kind: "useState",
          })),
        ),
    });
    const record = supportAndRefresh(producer, fixture, 1);
    const result = producer
      .acquireProviderPorts()
      .hookState.collect(record.id, stateContext(record));

    expect(result.status).toBe("redacted");
    if (result.status !== "redacted") throw new Error("expected bounded Hook state");
    expect(result.value.hooks).toHaveLength(100);
    const valueNodes = result.value.hooks?.reduce(
      (total, hook) => total + serializedNodeCount(hook.value),
      0,
    );
    expect(valueNodes).toBeLessThanOrEqual(500);
  });

  it("rejects hostile source-map metadata before provider publication", () => {
    const hostileText = "x".repeat(100_000);
    const fixture = createFixture({ hookValues: [false] });
    const producer = installFixture(fixture, {
      hookSourceMapLookup: () =>
        sourceMap([{ index: 0, name: hostileText, kind: "useState" }], {
          displayName: hostileText,
          source: { file: hostileText, line: 7, column: 2 },
        }),
    });
    const record = supportAndRefresh(producer, fixture, 1);
    const result = producer
      .acquireProviderPorts()
      .hookState.collect(record.id, stateContext(record));

    expect(result).toEqual({
      capability: "component-hook-state-provider",
      status: "unsupported",
      reason: "source-map-invalid",
      detail: "map-display-name-invalid",
    });
    expect(JSON.stringify(result)).not.toContain(hostileText);
  });

  it("fails explicitly for abort, stale Core context, unmount, release, and disposal", () => {
    let lookupCalls = 0;
    const lookup: HookSourceMapLookup = () => {
      lookupCalls += 1;
      return sourceMap([{ index: 0, name: "open", kind: "useState" }]);
    };
    const fixture = createFixture({ hookValues: [false] });
    const producer = installFixture(fixture, { hookSourceMapLookup: lookup });
    const record = supportAndRefresh(producer, fixture, 1);
    const lease = producer.acquireProviderPorts();
    const controller = new AbortController();
    controller.abort();

    expect(
      lease.hookState.collect(record.id, stateContext(record, controller.signal)),
    ).toMatchObject({ status: "aborted" });
    expect(
      lease.hookState.collect(record.id, stateContext({ ...record, useSiteId: `${USE_SITE_ID}x` })),
    ).toMatchObject({ status: "stale", reason: "core-context-stale" });
    expect(lookupCalls).toBe(0);

    fixture.hostRoot.child = null;
    expect(lease.hookState.collect(record.id, stateContext(record))).toMatchObject({
      status: "unmounted",
    });
    expect(lookupCalls).toBe(0);

    lease.release();
    expect(lease.hookState.collect(record.id, stateContext(record))).toMatchObject({
      status: "released",
    });
    producer.dispose();
    expect(lease.hookState.collect(record.id, stateContext(record))).toMatchObject({
      status: "disposed",
    });
  });
});

function controlledFixture(): { readonly fixture: Fixture; readonly calls: () => number } {
  let calls = 0;
  return {
    fixture: createFixture({
      props: {
        open: false,
        onOpenChange(): void {
          calls += 1;
        },
      },
    }),
    calls: () => calls,
  };
}

function attachRefundFormShape(component: FakeFiber, submitDisabled: boolean): FakeFiber {
  const section = refundHostFiber("section", {}, component);
  const heading = refundHostFiber("div", {}, section);
  const form = refundHostFiber("form", { onSubmit(): void {} }, section);
  const fieldset = refundHostFiber("fieldset", {}, form);
  const validate = refundHostFiber("button", { type: "button", onClick(): void {} }, fieldset);
  const submit = refundHostFiber("button", { type: "submit", disabled: submitDisabled }, fieldset);
  const reset = refundHostFiber("button", { type: "button", onClick(): void {} }, fieldset);

  component.child = section;
  section.child = heading;
  heading.sibling = form;
  form.child = fieldset;
  fieldset.child = validate;
  validate.sibling = submit;
  submit.sibling = reset;
  return submit;
}

function refundHostFiber(
  type: string,
  props: Record<string, unknown>,
  parent: FakeFiber,
): FakeFiber {
  const host = fiber(5, parent);
  host.type = type;
  host.elementType = type;
  host.memoizedProps = props;
  const element = fakeElement(type);
  if (type === "button" || type === "input") element.click = (): void => undefined;
  host.stateNode = element;
  return host;
}

function installFixture(
  fixture: Fixture,
  options: Pick<React19ComponentIndexDriverOptions, "hookSourceMapLookup" | "now"> = {},
): ReactIdentityProducer {
  let nextInstanceId = 0;
  const producer = installReact19ComponentIdentity({
    scope: fixture.scope as unknown as Document,
    definitions: { generation: 0, definitions: [definition] },
    createInstanceId: () => `component_operation_${producers.length + 1}_${++nextInstanceId}`,
    ...options,
  });
  producers.push(producer);
  fixture.hook = requireFixtureHook();
  fixture.rendererId = fixture.hook.inject?.({
    rendererPackageName: "react-dom",
    version: "19.1.1",
    reconcilerVersion: "19.1.1",
  });
  if (fixture.rendererId === undefined) throw new Error("expected renderer injection");
  return producer;
}

function supportAndRefresh(
  producer: ReactIdentityProducer,
  fixture: Fixture,
  generation: number,
): ComponentIndexRecord {
  fixture.hook.onCommitFiberRoot?.(fixture.rendererId, fixture.root);
  const result = producer.refresh({ generation, definitionGeneration: 0 });
  expect(result.status).toBe("ok");
  if (result.status !== "ok") throw new Error("expected component capture");
  const record = result.value.records[0];
  if (record === undefined) throw new Error("expected captured component");
  return record;
}

function requireDiscovery(
  lease: ReactProviderPortLease,
  context: ComponentOperationProviderContext,
): ReactOperationDiscoveryPortSnapshot {
  const result = lease.operationDiscovery.discover(context);
  expect(result.status).toBe("ok");
  if (result.status !== "ok") throw new Error("expected operation discovery");
  return result.value;
}

function providerContext(
  component: ComponentIndexRecord,
  registryGeneration: number,
  signal = new AbortController().signal,
): ComponentOperationProviderContext {
  return { component, componentRevision: 0, registryGeneration, signal };
}

function stateContext(
  component: ComponentIndexRecord,
  signal = new AbortController().signal,
): ComponentStateCollectionContext {
  return { component, signal };
}

function sourceMap(
  hooks: readonly Array<{
    readonly index: number;
    readonly name: string;
    readonly kind: "useState" | "useReducer" | "unknown";
  }>,
  overrides: Partial<HookSourceMap> = {},
): HookSourceMap {
  return {
    displayName: "OperationPanel",
    source: { file: "src/OperationPanel.tsx", line: 7, column: 2 },
    hooks: hooks.map((hook) => ({
      ...hook,
      source: { file: "src/OperationPanel.tsx", line: 12 + hook.index, column: 2 },
    })),
    diagnostics: [],
    complete: true,
    ...overrides,
  };
}

function serializedNodeCount(value: unknown): number {
  if (typeof value !== "object" || value === null) return 1;
  if (Array.isArray(value)) {
    return 1 + value.reduce((total, entry) => total + serializedNodeCount(entry), 0);
  }
  return 1 + Object.values(value).reduce((total, entry) => total + serializedNodeCount(entry), 0);
}

function invocation(
  componentId: string,
  operationValue: ComponentOperationProviderInvocation["operation"],
  discoveryRevision: string,
  args: ComponentOperationProviderInvocation["args"] = [],
): ComponentOperationProviderInvocation {
  return { componentId, operation: operationValue, discoveryRevision, args };
}

function operation(snapshot: ReactOperationDiscoveryPortSnapshot, name: string) {
  const value = snapshot.operations.find((candidate) => candidate.name === name);
  if (value === undefined) throw new Error(`expected ${name} operation`);
  return value;
}

interface FixtureOptions {
  readonly tag?: number;
  readonly props?: Record<string, unknown>;
  readonly ref?: unknown;
  readonly stateNode?: unknown;
  readonly hosts?: readonly HostFixture[];
  readonly hookValues?: readonly unknown[];
}

interface HostFixture {
  readonly type: string;
  readonly props: Record<string, unknown>;
  readonly element: FakeElement;
  readonly parent?: number;
}

function createFixture(options: FixtureOptions): Fixture {
  const scope = fakeDocument();
  const container = fakeElement("container");
  const root: FakeFiberRoot = { containerInfo: container, current: undefined };
  const hostRoot = fiber(3, null);
  hostRoot.stateNode = root;
  root.current = hostRoot;
  const component = fiber(options.tag ?? 0, hostRoot);
  const componentType = function OperationPanel(): null {
    return null;
  };
  component.type = componentType;
  component.elementType = componentType;
  component.memoizedProps = { __dancingaiUseSiteId: USE_SITE_ID, ...(options.props ?? {}) };
  component.ref = options.ref;
  component.stateNode = options.stateNode ?? null;
  component.memoizedState = createHookList(options.hookValues ?? []);
  hostRoot.child = component;

  const hostFibers = (options.hosts ?? []).map((host) => {
    const parent = host.parent === undefined ? component : undefined;
    const result = fiber(5, parent ?? component);
    result.type = host.type;
    result.elementType = host.type;
    result.memoizedProps = host.props;
    result.stateNode = host.element;
    return result;
  });
  for (let index = 0; index < hostFibers.length; index += 1) {
    const host = options.hosts?.[index];
    const current = hostFibers[index];
    if (host === undefined || current === undefined) continue;
    if (host.parent !== undefined) {
      const parent = hostFibers[host.parent];
      if (parent === undefined) throw new Error("invalid host parent fixture");
      current.return = parent;
      if (parent.child === null) parent.child = current;
      else {
        let sibling = parent.child;
        while (sibling?.sibling != null) sibling = sibling.sibling;
        if (sibling !== null && sibling !== undefined) sibling.sibling = current;
      }
    } else if (component.child === null) component.child = current;
    else {
      let sibling = component.child;
      while (sibling?.sibling != null) sibling = sibling.sibling;
      if (sibling !== null && sibling !== undefined) sibling.sibling = current;
    }
  }

  Object.defineProperty(container, "__reactContainer$operation", {
    value: hostRoot,
    enumerable: true,
  });
  scope.nodes = [container, ...(options.hosts ?? []).map(({ element }) => element)];
  return {
    scope,
    root,
    hostRoot,
    component,
    hook: {},
    rendererId: 0,
  };
}

function fiber(tag: number, parent: FakeFiber | null): FakeFiber {
  return {
    tag,
    return: parent,
    child: null,
    sibling: null,
    alternate: null,
    stateNode: null,
    memoizedProps: {},
    memoizedState: null,
    ref: null,
  };
}

function createHookList(values: readonly unknown[]): FakeHookNode | null {
  let next: FakeHookNode | null = null;
  for (let index = values.length - 1; index >= 0; index -= 1) {
    next = {
      memoizedState: values[index],
      baseState: null,
      baseQueue: null,
      queue: null,
      next,
    };
  }
  return next;
}

function requireFixtureHook(): FixtureHook {
  const hook = (globalThis as typeof globalThis & { __REACT_DEVTOOLS_GLOBAL_HOOK__?: FixtureHook })
    .__REACT_DEVTOOLS_GLOBAL_HOOK__;
  if (hook === undefined || typeof hook.inject !== "function") {
    throw new Error("expected cooperative DevTools hook");
  }
  return hook;
}

interface Fixture {
  readonly scope: FakeDocument;
  readonly root: FakeFiberRoot;
  readonly hostRoot: FakeFiber;
  readonly component: FakeFiber;
  hook: FixtureHook;
  rendererId: string | number;
}

interface FakeFiber {
  tag: number;
  return: FakeFiber | null;
  child: FakeFiber | null;
  sibling: FakeFiber | null;
  alternate: FakeFiber | null;
  stateNode: unknown;
  memoizedProps: unknown;
  memoizedState: unknown;
  ref: unknown;
  elementType?: unknown;
  type?: unknown;
}

interface FakeFiberRoot {
  current?: FakeFiber;
  containerInfo: FakeElement;
}

interface FakeHookNode {
  readonly memoizedState: unknown;
  readonly baseState: unknown;
  readonly baseQueue: unknown;
  readonly queue: unknown;
  readonly next: FakeHookNode | null;
}

interface FakeElement {
  readonly nodeType: 1;
  readonly label: string;
  parentElement: FakeElement | null;
  click?: () => void;
  [key: string]: unknown;
}

interface FakeDocument {
  readonly nodeType: 9;
  nodes: FakeElement[];
  readonly parentElement: null;
  contains(value: unknown): boolean;
  querySelectorAll(): FakeElement[];
}

interface FixtureHook {
  inject?: (internals: unknown) => string | number;
  onCommitFiberRoot?: (...args: unknown[]) => unknown;
}

function fakeElement(label: string): FakeElement {
  return { nodeType: 1, label, parentElement: null };
}

function fakeDocument(): FakeDocument {
  return {
    nodeType: 9,
    nodes: [],
    parentElement: null,
    contains(value: unknown): boolean {
      return this.nodes.includes(value as FakeElement);
    },
    querySelectorAll(): FakeElement[] {
      return this.nodes;
    },
  };
}
