import type { DebugUseSiteDefinition } from "@dancingai/inspection-contracts/values";
import { afterEach, describe, expect, it, vi } from "vitest";
import { installReact19ComponentIdentity } from "../../../src/runtime/react/component/React19ComponentIndexDriver.js";
import { MAX_COMPONENT_DOM_ROOTS } from "../../../src/runtime/react/component/ReactAssociationPort.js";
import type { ReactIdentityProducer } from "../../../src/runtime/react/component/ReactComponentIndexer.js";

const PARENT_USE_SITE = "dus_00000000000000000000000000000011";
const CHILD_USE_SITE = "dus_00000000000000000000000000000012";

const definitions: readonly DebugUseSiteDefinition[] = [
  {
    useSiteId: PARENT_USE_SITE,
    displayName: "Workspace",
    source: { file: "src/Workspace.tsx", line: 4, column: 0 },
  },
  {
    useSiteId: CHILD_USE_SITE,
    displayName: "ActionPanel",
    source: { file: "src/ActionPanel.tsx", line: 8, column: 2 },
  },
];

const producers: ReactIdentityProducer[] = [];

afterEach(() => {
  for (const producer of producers.splice(0)) producer.dispose();
  Reflect.deleteProperty(globalThis, "__REACT_DEVTOOLS_GLOBAL_HOOK__");
});

describe("React producer association lease", () => {
  it("reuses discovered roots on commits, admits new commit roots and drops detached roots", () => {
    const first = directRootsFixture(1);
    const second = directRootsFixture(1);
    const producer = installFixture(first);
    const scan = vi.spyOn(first.scope, "querySelectorAll");
    const initial = supportAndRefresh(producer, first, 1);
    expect(scan).toHaveBeenCalled();
    scan.mockClear();

    first.scope.nodes.push(...second.scope.nodes);
    first.hook.onCommitFiberRoot?.(first.rendererId, second.root);
    const added = producer.refresh({ generation: 2, definitionGeneration: 0, reason: "commit" });
    expect(added).toMatchObject({ status: "ok", value: { records: [
      { id: initial.records[0]!.id }, { useSiteId: PARENT_USE_SITE },
    ] } });
    expect(scan).not.toHaveBeenCalled();

    first.scope.nodes = second.scope.nodes;
    first.hook.onCommitFiberRoot?.(first.rendererId, first.root);
    expect(producer.refresh({ generation: 3, definitionGeneration: 0, reason: "commit" }))
      .toMatchObject({ status: "ok", value: { records: [{ useSiteId: PARENT_USE_SITE }] } });
    expect(scan).not.toHaveBeenCalled();
  });

  it("rescans DOM-discovered roots when the previous discovery did not publish a capture", () => {
    const fixture = directRootsFixture(1);
    const producer = installFixture(fixture);
    const fiber = fixture.hostRoot.child!;
    fiber.memoizedProps = { __dancingaiUseSiteId: "dus_00000000000000000000000000000013" };
    expect(producer.refresh({ generation: 1, definitionGeneration: 0 })).toMatchObject({
      status: "unavailable", detail: "stale-use-site-marker",
    });

    fiber.memoizedProps = { __dancingaiUseSiteId: PARENT_USE_SITE };
    expect(producer.refresh({ generation: 2, definitionGeneration: 0, reason: "commit" }))
      .toMatchObject({ status: "ok", value: { records: [{ useSiteId: PARENT_USE_SITE }] } });
  });

  it("reads a captured Props target without probing its unrelated siblings and fences a root switch", () => {
    const fixture = directRootsFixture(1);
    const selected = fixture.hostRoot.child!;
    const sibling = componentFiber(CHILD_USE_SITE, fixture.hostRoot);
    const alternate = { ...selected, alternate: selected };
    selected.alternate = alternate;
    const probe = vi.fn(Reflect.getOwnPropertyDescriptor);
    selected.sibling = new Proxy(sibling, { getOwnPropertyDescriptor: probe });
    const producer = installFixture(fixture);
    const component = supportAndRefresh(producer, fixture, 1).records[0]!;
    const association = producer.acquireProviderPorts().association;
    probe.mockClear();

    expect(association.readComponentProps!(component.id)).toMatchObject({ status: "ok" });
    expect(probe).not.toHaveBeenCalled();

    selected.alternate = { ...alternate, alternate: null };
    expect(association.readComponentProps!(component.id)).toMatchObject({
      status: "unsupported", detail: "alternate-mismatch",
    });
    selected.alternate = alternate;
    fixture.root.current = { ...fixture.hostRoot, child: null };
    expect(association.readComponentProps!(component.id)).toMatchObject({ status: "stale" });
  });

  it("reads props with the same committed identity and rejects invalidated or released observations", () => {
    const fixture = directRootsFixture(1);
    const producer = installFixture(fixture);
    const snapshot = supportAndRefresh(producer, fixture, 1);
    const component = snapshot.records[0]!;
    const lease = producer.acquireProviderPorts();
    const props = fixture.hostRoot.child!.memoizedProps as Record<string, unknown>;
    props.title = "Original";
    expect(lease.association.readComponentProps!(component.id)).toMatchObject({
      status: "ok",
      value: { title: "Original" },
    });
    expect(lease.association.readComponentProps!("other")).toMatchObject({ status: "not-found" });
    fixture.hook.onCommitFiberRoot?.(fixture.rendererId, fixture.root);
    expect(lease.association.readComponentProps!(component.id)).toMatchObject({ status: "stale" });
    supportAndRefresh(producer, fixture, 2);
    Object.defineProperty(props, "duringRead", {
      enumerable: true,
      get() {
        fixture.hook.onCommitFiberRoot?.(fixture.rendererId, fixture.root);
        return "late";
      },
    });
    expect(lease.association.readComponentProps!(component.id)).toMatchObject({ status: "stale" });
    lease.release();
    expect(lease.association.readComponentProps!(component.id)).toMatchObject({
      status: "released",
    });
  });
  it("borrows wrapperless descendants only by explicit capture scope, keeping the original component", () => {
    const fixture = nestedOnlyFixture();
    const producer = installFixture(fixture);
    const parent = supportAndRefresh(producer, fixture, 1).records.find(
      (r) => r.useSiteId === PARENT_USE_SITE,
    )!;
    const association = producer.acquireProviderPorts().association;
    expect(
      association.withComponentDomRoots(parent.id, () => {
        throw new Error("No direct root");
      }),
    ).toMatchObject({ status: "unavailable", reason: "dom-root-not-found" });
    let visits = 0;
    const result = association.withRenderedComponentDomRoots!(parent.id, (root) => {
      expect(root).toBe(fixture.scope.nodes[1]);
      visits++;
    });
    expect(result).toMatchObject({
      status: "ok",
      value: { visited: 1, truncated: false, basis: "descendant-dom" },
    });
    expect(visits).toBe(1);
  });

  it("unions direct and descendant first hosts without revisiting nested DOM or admitting a portal branch", () => {
    const fixture = nestedOnlyFixture();
    const parentFiber = fixture.hostRoot.child!;
    const child = parentFiber.child!;
    const direct = fakeElement("direct");
    const nested = fakeElement("nested");
    const directFiber = hostFiber(direct, parentFiber);
    directFiber.child = hostFiber(nested, directFiber);
    child.sibling = directFiber;
    const producer = installFixture(fixture);
    const parent = supportAndRefresh(producer, fixture, 1).records.find(
      (r) => r.useSiteId === PARENT_USE_SITE,
    )!;
    const association = producer.acquireProviderPorts().association;
    const labels: unknown[] = [];
    expect(
      association.withRenderedComponentDomRoots!(parent.id, (root) =>
        labels.push((root as unknown as FakeElement).label),
      ),
    ).toMatchObject({ status: "ok", value: { visited: 2, basis: "descendant-dom" } });
    expect(labels).toEqual(["nested-only-host", "direct"]);
    directFiber.sibling = fiber(4, parentFiber);
    supportAndRefresh(producer, fixture, 2);
    expect(
      association.withRenderedComponentDomRoots!(parent.id, () => {
        throw new Error("Portal capture must not start");
      }),
    ).toMatchObject({ status: "unavailable", reason: "portal-root-unsupported" });
  });

  it("bounds rendered roots and retains stale, released and removed outcomes", () => {
    const fixture = directRootsFixture(17);
    const producer = installFixture(fixture);
    const parent = supportAndRefresh(producer, fixture, 1).records[0]!;
    const lease = producer.acquireProviderPorts();
    expect(lease.association.withRenderedComponentDomRoots!(parent.id, () => {})).toMatchObject({
      status: "ok",
      value: { visited: 16, truncated: true },
    });
    expect(
      lease.association.withRenderedComponentDomRoots!(parent.id, () => {
        fixture.hook.onCommitFiberRoot?.(fixture.rendererId, fixture.root);
      }),
    ).toMatchObject({ status: "stale" });
    supportAndRefresh(producer, fixture, 2);
    fixture.hostRoot.child = null;
    expect(lease.association.withRenderedComponentDomRoots!(parent.id, () => {})).toMatchObject({
      status: "unavailable",
      reason: "unmounted",
    });
    lease.release();
    expect(lease.association.withRenderedComponentDomRoots!(parent.id, () => {})).toMatchObject({
      status: "released",
    });
  });

  it("checks root.current and lease release inside a rendered visit", () => {
    const fixture = nestedOnlyFixture();
    const producer = installFixture(fixture);
    const parent = supportAndRefresh(producer, fixture, 1).records.find(
      (r) => r.useSiteId === PARENT_USE_SITE,
    )!;
    const lease = producer.acquireProviderPorts();
    expect(
      lease.association.withRenderedComponentDomRoots!(parent.id, () => {
        fixture.root.current = { ...fixture.hostRoot };
      }),
    ).toMatchObject({ status: "stale" });
    fixture.root.current = fixture.hostRoot;
    expect(
      lease.association.withRenderedComponentDomRoots!(parent.id, () => lease.release()),
    ).toMatchObject({ status: "released" });
  });

  it("keeps committed child ancestry when a bailed-out subtree returns through the parent's alternate", () => {
    const fixture = standardFixture();
    const producer = installFixture(fixture);
    const before = supportAndRefresh(producer, fixture, 1);
    const parent = before.records.find((record) => record.useSiteId === PARENT_USE_SITE);
    const child = before.records.find((record) => record.useSiteId === CHILD_USE_SITE);
    const previous = fixture.hostRoot.child;
    if (!parent || !child || !previous) throw new Error("Missing component fixture");
    const current = { ...previous, alternate: previous };
    previous.alternate = current;
    // React can share a subtree during bailout without updating its return links.
    fixture.hostRoot.child = current;
    const after = supportAndRefresh(producer, fixture, 2);
    expect(after.records.find((record) => record.id === child.id)).toMatchObject({
      parentId: parent.id,
    });
    expect(after.records.find((record) => record.id === parent.id)?.childrenIds).toEqual([
      child.id,
    ]);
    const association = producer.acquireProviderPorts().association;
    expect(association.resolveComponentFromElement(fixture.firstHost)).toMatchObject({
      status: "ok",
      value: { id: parent.id },
    });
    expect(association.resolveComponentFromElement(fixture.childHost)).toMatchObject({
      status: "ok",
      value: { id: child.id },
    });
    const roots: Element[] = [];
    expect(
      association.withComponentDomRoots(parent.id, (root) => {
        roots.push(root);
      }).status,
    ).toBe("ok");
    expect(roots).toContain(fixture.firstHost);
    expect(roots).not.toContain(fixture.childHost);
  });

  it("never assigns a replacement mount from a detached return/alternate ancestry", () => {
    const fixture = directRootsFixture(1);
    const producer = installFixture(fixture);
    const first = supportAndRefresh(producer, fixture, 1).records[0];
    const oldParent = fixture.hostRoot.child;
    if (!first || !oldParent) throw new Error("Missing old mount");
    const oldAlternate = { ...oldParent, alternate: oldParent };
    oldParent.alternate = oldAlternate;
    fixture.hostRoot.child = null;
    supportAndRefresh(producer, fixture, 2);
    const replacement = componentFiber(PARENT_USE_SITE, fixture.hostRoot);
    const replacementHost = fakeElement("replacement");
    // The committed traversal is the authority even if a stale return chain remains.
    replacement.child = hostFiber(replacementHost, oldAlternate);
    fixture.hostRoot.child = replacement;
    fixture.scope.nodes = [fixture.container, replacementHost];
    const next = supportAndRefresh(producer, fixture, 3).records[0];
    expect(next?.id).not.toBe(first.id);
    const association = producer.acquireProviderPorts().association;
    expect(association.resolveComponentFromElement(replacementHost)).toMatchObject({
      status: "ok",
      value: { id: next?.id },
    });
    expect(association.resolveComponentFromElement(fixture.hosts[0])).toMatchObject({
      status: "not-found",
    });
    expect(association.withComponentDomRoots(first.id, () => {})).toMatchObject({
      status: "not-found",
    });
  });

  it("does not authorize an unproven DOM root using another renderer's compatible version", () => {
    const fixture = standardFixture();
    const producer = installFixture(fixture);
    expect(producer.refresh({ generation: 1, definitionGeneration: 0 })).toMatchObject({ status: "ok" });
    fixture.hook.inject?.({
      rendererPackageName: "react-dom",
      version: "20.0.0",
      reconcilerVersion: "20.0.0",
    });
    expect(producer.refresh({ generation: 2, definitionGeneration: 0, reason: "commit" })).toMatchObject({
      status: "unsupported",
      reason: "unsupported-react-version",
      detail: "root-renderer-unverifiable",
    });
    // Once the actual root is tied to the supported renderer's commit, the same
    // registry can be used without trusting unknown roots from its other renderer.
    const snapshot = supportAndRefresh(producer, fixture, 3);
    expect(snapshot.records.length).toBeGreaterThan(0);
  });

  it("acquires one lazy lease and resolves the nearest copied component record", () => {
    const fixture = standardFixture();
    const producer = installFixture(fixture);
    const firstLease = producer.acquireProviderPorts();
    const secondLease = producer.acquireProviderPorts();

    expect(secondLease).toBe(firstLease);
    expect(firstLease.association.resolveComponentFromElement(fixture.childHost)).toEqual({
      capability: "component-association",
      status: "unavailable",
      reason: "index-not-ready",
    });

    supportAndRefresh(producer, fixture, 1);
    const leaf = fakeElement("leaf");
    leaf.parentElement = fixture.childHost;
    const first = firstLease.association.resolveComponentFromElement(leaf);
    const second = firstLease.association.resolveComponentFromElement(leaf);

    expect(first).toMatchObject({
      capability: "component-association",
      status: "ok",
      value: { displayName: "ActionPanel", useSiteId: CHILD_USE_SITE },
    });
    expect(second).toMatchObject({ status: "ok" });
    if (first.status !== "ok" || second.status !== "ok") {
      throw new Error("expected copied association records");
    }
    expect(second.value).not.toBe(first.value);
    first.value.childrenIds.push("mutated");
    expect(second.value.childrenIds).not.toContain("mutated");
  });

  it("reports an unsupported renderer after an attempted capture", () => {
    const fixture = directRootsFixture(1);
    const producer = installReact19ComponentIdentity({
      scope: fixture.scope as unknown as Document,
      definitions: { generation: 0, definitions },
    });
    producers.push(producer);
    const association = producer.acquireProviderPorts().association;

    expect(association.resolveComponentFromElement(fixture.hosts[0])).toMatchObject({
      status: "unavailable",
      reason: "index-not-ready",
    });
    expect(producer.refresh({ generation: 1, definitionGeneration: 0 })).toMatchObject({
      status: "unsupported",
      reason: "unsupported-react-version",
    });
    expect(association.resolveComponentFromElement(fixture.hosts[0])).toMatchObject({
      capability: "component-association",
      status: "unsupported",
      reason: "unsupported-react-version",
    });
    expect(association.withComponentDomRoots("unknown", () => undefined)).toMatchObject({
      capability: "component-association",
      status: "unsupported",
      reason: "unsupported-react-version",
    });
  });

  it("borrows nested, fragment, multiple, and portal roots synchronously", () => {
    const fixture = standardFixture();
    const producer = installFixture(fixture);
    const snapshot = supportAndRefresh(producer, fixture, 1);
    const parent = snapshot.records.find(({ useSiteId }) => useSiteId === PARENT_USE_SITE);
    const child = snapshot.records.find(({ useSiteId }) => useSiteId === CHILD_USE_SITE);
    if (parent === undefined || child === undefined) throw new Error("expected nested records");
    const lease = producer.acquireProviderPorts();
    const parentRoots: Element[] = [];
    const childRoots: Element[] = [];

    const parentResult = lease.association.withComponentDomRoots(parent.id, (root) => {
      parentRoots.push(root);
    });
    const childResult = lease.association.withComponentDomRoots(child.id, (root) => {
      childRoots.push(root);
    });

    expect(parentRoots).toEqual([fixture.firstHost, fixture.fragmentHost, fixture.portalHost]);
    expect(childRoots).toEqual([fixture.childHost]);
    expect(parentResult).toEqual({
      capability: "component-association",
      status: "ok",
      value: { visited: 3, truncated: false },
    });
    expect(childResult).toEqual({
      capability: "component-association",
      status: "ok",
      value: { visited: 1, truncated: false },
    });
    expect(JSON.stringify(parentResult)).not.toContain("first-host");
    expect(JSON.stringify(parentResult)).not.toContain("portal-host");
  });

  it("bounds root visits and isolates callback failures", () => {
    const fixture = directRootsFixture(MAX_COMPONENT_DOM_ROOTS + 1);
    const producer = installFixture(fixture);
    const snapshot = supportAndRefresh(producer, fixture, 1);
    const component = snapshot.records[0];
    if (component === undefined) throw new Error("expected component record");
    const association = producer.acquireProviderPorts().association;
    let visits = 0;

    expect(
      association.withComponentDomRoots(component.id, () => {
        visits += 1;
      }),
    ).toEqual({
      capability: "component-association",
      status: "ok",
      value: { visited: MAX_COMPONENT_DOM_ROOTS, truncated: true },
    });
    expect(visits).toBe(MAX_COMPONENT_DOM_ROOTS);
    expect(
      association.withComponentDomRoots(component.id, () => {
        throw new Error("private callback detail");
      }),
    ).toEqual({
      capability: "component-association",
      status: "error",
      reason: "callback-failure",
    });
    const invokeWithUnknownCallback = association.withComponentDomRoots as unknown as (
      componentId: string,
      visit: unknown,
    ) => unknown;
    expect(invokeWithUnknownCallback(component.id, null)).toEqual({
      capability: "component-association",
      status: "error",
      reason: "callback-failure",
    });
  });

  it("fails stale when a commit invalidates lookup or occurs during a visit", () => {
    const fixture = standardFixture();
    const producer = installFixture(fixture);
    const snapshot = supportAndRefresh(producer, fixture, 1);
    const parent = snapshot.records.find(({ useSiteId }) => useSiteId === PARENT_USE_SITE);
    if (parent === undefined) throw new Error("expected parent record");
    const association = producer.acquireProviderPorts().association;

    fixture.hook.onCommitFiberRoot?.(fixture.rendererId, fixture.root);
    expect(association.resolveComponentFromElement(fixture.firstHost)).toEqual({
      capability: "component-association",
      status: "stale",
      reason: "association-invalidated",
    });

    const refreshed = producer.refresh({ generation: 2, definitionGeneration: 0 });
    expect(refreshed.status).toBe("ok");
    let visits = 0;
    expect(
      association.withComponentDomRoots(parent.id, () => {
        visits += 1;
        fixture.hook.onCommitFiberRoot?.(fixture.rendererId, fixture.root);
      }),
    ).toEqual({
      capability: "component-association",
      status: "stale",
      reason: "association-invalidated",
    });
    expect(visits).toBe(1);
  });

  it("fails stale when a visitor performs a successful association replacement", () => {
    for (const replacement of ["non-empty", "empty"] as const) {
      const fixture = directRootsFixture(2);
      const producer = installFixture(fixture);
      const snapshot = supportAndRefresh(producer, fixture, 1);
      const component = snapshot.records[0];
      if (component === undefined) throw new Error("expected component record");
      const association = producer.acquireProviderPorts().association;
      let replacementStatus: string | undefined;
      let replacementRecords: number | undefined;
      let visits = 0;

      const result = association.withComponentDomRoots(component.id, () => {
        visits += 1;
        const refreshed = producer.refresh({
          generation: 2,
          definitionGeneration: 0,
          ...(replacement === "empty" ? { root: fakeDocument() as unknown as Document } : {}),
        });
        replacementStatus = refreshed.status;
        replacementRecords = refreshed.status === "ok" ? refreshed.value.records.length : undefined;
      });

      expect(replacementStatus).toBe("ok");
      expect(replacementRecords).toBe(replacement === "empty" ? 0 : 1);
      expect(result).toEqual({
        capability: "component-association",
        status: "stale",
        reason: "association-invalidated",
      });
      expect(visits).toBe(1);
    }
  });

  it("fails stale across definition replacement until a new capture commits", () => {
    const fixture = standardFixture();
    const producer = installFixture(fixture);
    const snapshot = supportAndRefresh(producer, fixture, 1);
    const parent = snapshot.records.find(({ useSiteId }) => useSiteId === PARENT_USE_SITE);
    if (parent === undefined) throw new Error("expected parent record");
    const association = producer.acquireProviderPorts().association;

    producer.replaceDefinitions({ generation: 1, definitions });
    expect(association.resolveComponentFromElement(fixture.firstHost)).toEqual({
      capability: "component-association",
      status: "stale",
      reason: "association-invalidated",
    });

    expect(
      producer.refresh({ generation: 2, definitionGeneration: 1, reason: "definitions" }),
    ).toMatchObject({ status: "ok" });
    expect(association.resolveComponentFromElement(fixture.firstHost)).toMatchObject({
      capability: "component-association",
      status: "ok",
      value: { id: parent.id },
    });
  });

  it("drops old DOM associations across unmount and remount", () => {
    const fixture = directRootsFixture(1);
    const producer = installFixture(fixture);
    const first = supportAndRefresh(producer, fixture, 1);
    const firstRecord = first.records[0];
    const oldHost = fixture.hosts[0];
    if (firstRecord === undefined || oldHost === undefined) throw new Error("expected first mount");
    const association = producer.acquireProviderPorts().association;

    fixture.hostRoot.child = null;
    fixture.hook.onCommitFiberRoot?.(fixture.rendererId, fixture.root);
    const unmounted = producer.refresh({ generation: 2, definitionGeneration: 0 });
    expect(unmounted).toMatchObject({ status: "ok", value: { records: [] } });
    expect(association.resolveComponentFromElement(oldHost)).toEqual({
      capability: "component-association",
      status: "not-found",
      reason: "component-not-found",
    });
    expect(association.withComponentDomRoots(firstRecord.id, () => undefined)).toEqual({
      capability: "component-association",
      status: "not-found",
      reason: "component-not-found",
    });

    const newHost = fakeElement("remounted-host");
    const remounted = componentFiber(PARENT_USE_SITE, fixture.hostRoot);
    const remountedHostFiber = hostFiber(newHost, remounted);
    remounted.child = remountedHostFiber;
    fixture.hostRoot.child = remounted;
    fixture.scope.nodes = [fixture.container, newHost];
    fixture.hook.onCommitFiberRoot?.(fixture.rendererId, fixture.root);
    const second = producer.refresh({ generation: 3, definitionGeneration: 0 });
    expect(second.status).toBe("ok");
    if (second.status !== "ok") throw new Error("expected remount snapshot");
    expect(second.value.records[0]?.id).not.toBe(firstRecord.id);
    expect(association.resolveComponentFromElement(newHost)).toMatchObject({
      status: "ok",
      value: { id: second.value.records[0]?.id },
    });
    expect(association.resolveComponentFromElement(oldHost)).toMatchObject({
      status: "not-found",
    });
  });

  it("reports released and disposed leases without reviving producer state", () => {
    const releasedFixture = directRootsFixture(1);
    const releasedProducer = installFixture(releasedFixture);
    supportAndRefresh(releasedProducer, releasedFixture, 1);
    const releasedLease = releasedProducer.acquireProviderPorts();
    releasedLease.release();
    releasedLease.release();
    expect(releasedProducer.acquireProviderPorts()).toBe(releasedLease);
    expect(releasedLease.association.resolveComponentFromElement(releasedFixture.hosts[0])).toEqual(
      {
        capability: "component-association",
        status: "released",
        reason: "lease-released",
      },
    );

    const disposedFixture = directRootsFixture(1);
    const disposedProducer = installFixture(disposedFixture);
    supportAndRefresh(disposedProducer, disposedFixture, 1);
    const disposedLease = disposedProducer.acquireProviderPorts();
    disposedProducer.dispose();
    disposedProducer.dispose();
    expect(disposedLease.association.resolveComponentFromElement(disposedFixture.hosts[0])).toEqual(
      {
        capability: "component-association",
        status: "disposed",
        reason: "producer-disposed",
      },
    );
  });

  it("stops lending roots when the lease is released from a visitor", () => {
    const fixture = directRootsFixture(3);
    const producer = installFixture(fixture);
    const snapshot = supportAndRefresh(producer, fixture, 1);
    const component = snapshot.records[0];
    if (component === undefined) throw new Error("expected component record");
    const lease = producer.acquireProviderPorts();
    let visits = 0;

    expect(
      lease.association.withComponentDomRoots(component.id, () => {
        visits += 1;
        lease.release();
      }),
    ).toEqual({
      capability: "component-association",
      status: "released",
      reason: "lease-released",
    });
    expect(visits).toBe(1);
  });

  it("borrows a physical portal root nested beneath a host root", () => {
    const fixture = nestedPortalFixture();
    const producer = installFixture(fixture);
    const snapshot = supportAndRefresh(producer, fixture, 1);
    const component = snapshot.records[0];
    if (component === undefined) throw new Error("expected component record");
    const roots: Element[] = [];

    expect(
      producer.acquireProviderPorts().association.withComponentDomRoots(component.id, (root) => {
        roots.push(root);
      }),
    ).toEqual({
      capability: "component-association",
      status: "ok",
      value: { visited: 2, truncated: false },
    });
    expect(roots).toEqual([fixture.physicalHost, fixture.portalHost]);
  });

  it("rejects plain-object child and sibling Fiber links", () => {
    for (const link of ["child", "sibling"] as const) {
      const fixture = directRootsFixture(1);
      const producer = installFixture(fixture);
      const snapshot = supportAndRefresh(producer, fixture, 1);
      const component = snapshot.records[0];
      const componentFiber = fixture.hostRoot.child;
      const host = componentFiber?.child;
      if (component === undefined || componentFiber === null || componentFiber === undefined) {
        throw new Error("expected component fixture");
      }
      if (link === "child") componentFiber.child = {} as FakeFiber;
      else {
        if (host === null || host === undefined) throw new Error("expected host Fiber");
        host.sibling = {} as FakeFiber;
      }
      let visits = 0;

      expect(
        producer.acquireProviderPorts().association.withComponentDomRoots(component.id, () => {
          visits += 1;
        }),
      ).toEqual({
        capability: "component-association",
        status: "unsupported",
        reason: "unsupported-fiber-layout",
        detail: "invalid-fiber-links",
      });
      expect(visits).toBe(0);
    }
  });

  it("fails closed for components without owned DOM roots and malformed traversal", () => {
    const fixture = nestedOnlyFixture();
    const producer = installFixture(fixture);
    const snapshot = supportAndRefresh(producer, fixture, 1);
    const parent = snapshot.records.find(({ useSiteId }) => useSiteId === PARENT_USE_SITE);
    if (parent === undefined) throw new Error("expected parent record");
    const association = producer.acquireProviderPorts().association;

    expect(association.withComponentDomRoots(parent.id, () => undefined)).toEqual({
      capability: "component-association",
      status: "unavailable",
      reason: "dom-root-not-found",
    });

    const currentParent = fixture.hostRoot.child;
    if (currentParent === null || currentParent === undefined) {
      throw new Error("expected current parent Fiber");
    }
    currentParent.child = currentParent;
    expect(association.withComponentDomRoots(parent.id, () => undefined)).toEqual({
      capability: "component-association",
      status: "unsupported",
      reason: "unsupported-fiber-layout",
      detail: "fiber-cycle",
    });
  });
});

function installFixture<T extends BaseFixture>(fixture: T): ReactIdentityProducer {
  const producer = installReact19ComponentIdentity({
    scope: fixture.scope as unknown as Document,
    definitions: { generation: 0, definitions },
    createInstanceId: (() => {
      let sequence = 0;
      return () => `component_association_${++sequence}`;
    })(),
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

function supportAndRefresh<T extends BaseFixture>(
  producer: ReactIdentityProducer,
  fixture: T,
  generation: number,
) {
  fixture.hook.onCommitFiberRoot?.(fixture.rendererId, fixture.root);
  const result = producer.refresh({ generation, definitionGeneration: 0 });
  expect(result.status).toBe("ok");
  if (result.status !== "ok") throw new Error("expected component capture");
  return result.value;
}

interface BaseFixture {
  readonly scope: FakeDocument;
  readonly container: FakeElement;
  readonly root: FakeFiberRoot;
  readonly hostRoot: FakeFiber;
  hook: FixtureHook;
  rendererId: string | number;
}

interface StandardFixture extends BaseFixture {
  readonly firstHost: FakeElement;
  readonly childHost: FakeElement;
  readonly fragmentHost: FakeElement;
  readonly portalHost: FakeElement;
}

interface DirectRootsFixture extends BaseFixture {
  readonly hosts: readonly FakeElement[];
}

interface NestedPortalFixture extends BaseFixture {
  readonly physicalHost: FakeElement;
  readonly portalHost: FakeElement;
}

function standardFixture(): StandardFixture {
  const base = baseFixture();
  const parent = componentFiber(PARENT_USE_SITE, base.hostRoot);
  const firstHost = fakeElement("first-host");
  const firstHostFiber = hostFiber(firstHost, parent);
  const child = componentFiber(CHILD_USE_SITE, firstHostFiber);
  const childHost = fakeElement("child-host");
  childHost.parentElement = firstHost;
  child.child = hostFiber(childHost, child);
  firstHostFiber.child = child;

  const fragment: FakeFiber = fiber(7, parent);
  const fragmentHost = fakeElement("fragment-host");
  fragment.child = hostFiber(fragmentHost, fragment);
  const portal: FakeFiber = fiber(4, parent);
  const portalHost = fakeElement("portal-host");
  portal.child = hostFiber(portalHost, portal);

  firstHostFiber.sibling = fragment;
  fragment.sibling = portal;
  parent.child = firstHostFiber;
  base.hostRoot.child = parent;
  base.scope.nodes = [base.container, firstHost, childHost, fragmentHost, portalHost];
  return { ...base, firstHost, childHost, fragmentHost, portalHost };
}

function directRootsFixture(rootCount: number): DirectRootsFixture {
  const base = baseFixture();
  const component = componentFiber(PARENT_USE_SITE, base.hostRoot);
  const hosts = Array.from({ length: rootCount }, (_, index) => fakeElement(`host-${index}`));
  const hostFibers = hosts.map((host) => hostFiber(host, component));
  for (let index = 0; index < hostFibers.length - 1; index += 1) {
    const current = hostFibers[index];
    if (current !== undefined) current.sibling = hostFibers[index + 1] ?? null;
  }
  component.child = hostFibers[0] ?? null;
  base.hostRoot.child = component;
  base.scope.nodes = [base.container, ...hosts];
  return { ...base, hosts };
}

function nestedPortalFixture(): NestedPortalFixture {
  const base = baseFixture();
  const component = componentFiber(PARENT_USE_SITE, base.hostRoot);
  const physicalHost = fakeElement("physical-root");
  const physicalHostFiber = hostFiber(physicalHost, component);
  const portal = fiber(4, physicalHostFiber);
  const portalHost = fakeElement("nested-portal-root");
  portal.child = hostFiber(portalHost, portal);
  physicalHostFiber.child = portal;
  component.child = physicalHostFiber;
  base.hostRoot.child = component;
  base.scope.nodes = [base.container, physicalHost, portalHost];
  return { ...base, physicalHost, portalHost };
}

function nestedOnlyFixture(): BaseFixture {
  const base = baseFixture();
  const parent = componentFiber(PARENT_USE_SITE, base.hostRoot);
  const child = componentFiber(CHILD_USE_SITE, parent);
  const childHost = fakeElement("nested-only-host");
  child.child = hostFiber(childHost, child);
  parent.child = child;
  base.hostRoot.child = parent;
  base.scope.nodes = [base.container, childHost];
  return base;
}

function baseFixture(): BaseFixture {
  const scope = fakeDocument();
  const container = fakeElement("container");
  const root: FakeFiberRoot = { containerInfo: container, current: undefined };
  const hostRoot: FakeFiber = {
    ...fiber(3, null),
    stateNode: root,
  };
  root.current = hostRoot;
  Object.defineProperty(container, "__reactContainer$association", {
    value: hostRoot,
    enumerable: true,
  });
  scope.nodes = [container];
  return {
    scope,
    container,
    root,
    hostRoot,
    hook: {},
    rendererId: 0,
  };
}

function componentFiber(useSiteId: string, parent: FakeFiber): FakeFiber {
  return {
    ...fiber(0, parent),
    type: function Component(): null {
      return null;
    },
    memoizedProps: { __dancingaiUseSiteId: useSiteId },
  };
}

function hostFiber(element: FakeElement, parent: FakeFiber): FakeFiber {
  return { ...fiber(5, parent), stateNode: element, type: "div", elementType: "div" };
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
  };
}

function requireFixtureHook(): FixtureHook {
  const hook = (globalThis as typeof globalThis & { __REACT_DEVTOOLS_GLOBAL_HOOK__?: FixtureHook })
    .__REACT_DEVTOOLS_GLOBAL_HOOK__;
  if (hook === undefined || typeof hook.inject !== "function") {
    throw new Error("expected cooperative DevTools hook");
  }
  return hook;
}

interface FakeFiber {
  tag?: number;
  return?: FakeFiber | null;
  child?: FakeFiber | null;
  sibling?: FakeFiber | null;
  alternate?: FakeFiber | null;
  stateNode?: unknown;
  memoizedProps?: unknown;
  memoizedState?: unknown;
  ref?: unknown;
  elementType?: unknown;
  type?: unknown;
}

interface FakeFiberRoot {
  current?: FakeFiber;
  containerInfo: FakeElement;
}

interface FakeElement {
  readonly nodeType: 1;
  readonly label: string;
  parentElement: FakeElement | null;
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

describe("sealed candidate observation lease", () => {
  function observationFixture() {
    const fixture = standardFixture();
    const producer = installFixture(fixture);
    const records = supportAndRefresh(producer, fixture, 1).records;
    const lease = producer.acquireProviderPorts();
    const observe = lease.association.observeComponentDomCandidates;
    if (!observe) throw new Error("Expected the producer observation port");
    return { fixture, producer, lease, records, observe };
  }

  it("seals later targets before DOM classification and keeps old queries fresh", () => {
    const { fixture, records, lease, observe } = observationFixture();
    const parent = records.find((record) => record.useSiteId === PARENT_USE_SITE);
    const child = records.find((record) => record.useSiteId === CHILD_USE_SITE);
    const firstHost = fixture.hostRoot.child?.child;
    if (!parent || !child || !firstHost) throw new Error("Expected parent and child");
    Object.defineProperty(fixture.firstHost, "nodeType", {
      get() {
        firstHost.child = null;
        return 1;
      },
    });
    const seen: Element[] = [];
    const result = observe(
      [parent.id, child.id],
      (_id, element) => {
        seen.push(element);
      },
      () => {},
    );
    expect(result).toMatchObject({
      status: "ok",
      value: {
        rootGroups: 1,
        outcomes: [
          { componentId: parent.id, association: { status: "ok" } },
          { componentId: child.id, association: { status: "ok" } },
        ],
      },
    });
    expect(seen).toContain(fixture.childHost);
    expect(
      lease.association.withComponentDomRoots(child.id, () => {
        throw new Error("Removed target");
      }),
    ).toMatchObject({ status: "unavailable", reason: "unmounted" });
  });

  it("copies caller target identities before any candidate callback", () => {
    const { records, observe } = observationFixture();
    const ids = records.map((record) => record.id),
      expected = [...ids];
    const seen: string[] = [];
    const result = observe(
      ids,
      (id) => {
        seen.push(id);
        ids.splice(0);
      },
      () => {},
    );
    expect(result.status).toBe("ok");
    if (result.status !== "ok") throw new Error("Expected copied target outcomes");
    expect(result.value.outcomes.map((target) => target.componentId)).toEqual(expected);
    expect([...new Set(seen)]).toEqual(expected);
  });

  it("refuses recursive observations without blocking an independent fresh query", () => {
    const { records, lease, observe } = observationFixture();
    const target = records[0];
    if (!target) throw new Error("Expected indexed target");
    let callbacks = 0;
    expect(
      observe(
        [target.id],
        () => {
          callbacks++;
          expect(
            observe(
              [target.id],
              () => {
                throw new Error("No recursive sample");
              },
              () => {},
            ),
          ).toMatchObject({ status: "error", detail: "observation-busy" });
          expect(lease.association.withComponentDomRoots(target.id, () => {})).toMatchObject({
            status: "ok",
          });
        },
        () => {},
      ),
    ).toMatchObject({ status: "ok" });
    expect(callbacks).toBeGreaterThan(0);
  });

  it("withdraws a sampling unit after a real producer invalidation, preserving its interval", () => {
    const { fixture, records, observe } = observationFixture();
    let callbacks = 0;
    const result = observe(
      records.map((record) => record.id),
      () => {
        callbacks++;
        fixture.hook.onCommitFiberRoot?.(fixture.rendererId, fixture.root);
      },
      () => {},
    );
    expect(callbacks).toBe(1);
    expect(result.status).toBe("ok");
    if (result.status !== "ok") throw new Error("Expected copied stale outcomes");
    expect(result.value.geometry).not.toBeNull();
    expect(result.value.outcomes.every((target) => target.association.status === "stale")).toBe(
      true,
    );
  });

  it.each(["release", "dispose"])(
    "stops platform reads after a nodeType getter causes %s",
    (event) => {
      const { fixture, producer, lease, records, observe } = observationFixture();
      const first = records[0];
      if (!first) throw new Error("Expected target");
      let laterReads = 0;
      Object.defineProperty(fixture.firstHost, "nodeType", {
        get() {
          if (event === "release") lease.release();
          else producer.dispose();
          return 1;
        },
      });
      Object.defineProperty(fixture.firstHost, "closest", {
        get() {
          laterReads++;
          return undefined;
        },
      });
      expect(
        observe(
          [first.id],
          () => {
            throw new Error("No sample after withdrawal");
          },
          () => {},
        ),
      ).toMatchObject({ status: event === "release" ? "released" : "disposed" });
      expect(laterReads).toBe(0);
    },
  );

  it("keeps direct-root bounds and refuses callback failures without further borrowing", () => {
    const fixture = directRootsFixture(17),
      producer = installFixture(fixture);
    const target = supportAndRefresh(producer, fixture, 1).records[0];
    const observe = producer.acquireProviderPorts().association.observeComponentDomCandidates;
    if (!target || !observe) throw new Error("Expected observable component");
    let samples = 0;
    expect(
      observe(
        [target.id],
        () => {
          samples++;
        },
        () => {},
      ),
    ).toMatchObject({
      status: "ok",
      value: {
        outcomes: [{ association: { status: "ok", value: { visited: 16, truncated: true } } }],
      },
    });
    expect(samples).toBe(16);
    samples = 0;
    expect(
      observe(
        [target.id],
        () => {
          samples++;
          throw new Error("Sample failed");
        },
        () => {},
      ),
    ).toMatchObject({ status: "error", reason: "callback-failure" });
    expect(samples).toBe(1);
  });

  it("withdraws later samples after a root-current replacement", () => {
    const { fixture, records, observe } = observationFixture();
    let samples = 0;
    const result = observe(
      records.map((record) => record.id),
      () => {
        samples++;
        fixture.root.current = { ...fixture.hostRoot };
      },
      () => {},
    );
    expect(samples).toBe(1);
    expect(result).toMatchObject({
      status: "ok",
      value: {
        outcomes: records.map((record) => ({
          componentId: record.id,
          association: { status: "stale" },
        })),
      },
    });
    if (result.status !== "ok") throw new Error("Expected a copied stale unit");
    expect(result.value.geometry).not.toBeNull();
  });

  it("rejects duplicate and oversized target units before sampling", () => {
    const { records, observe } = observationFixture();
    const target = records[0];
    if (!target) throw new Error("Expected target");
    for (const ids of [
      [target.id, target.id],
      Array.from({ length: 33 }, (_, index) => `target-${index}`),
    ])
      expect(
        observe(
          ids,
          () => {
            throw new Error("No invalid samples");
          },
          () => {},
        ),
      ).toMatchObject({ status: "error", detail: "invalid-observation-targets" });
  });
});
