/** @aiPurpose Verify admitted visual lifetime, exact result correlation and explicit remote effects. */
import { describe, expect, it, vi } from "vitest";
import {
  RPC_METHODS,
  type CreateVisualSnapshotResult,
  type RuntimeSession,
} from "@dancingai/inspection-contracts/protocol";
import type { DevtoolsTransport } from "@dancingai/api/inspection/transport";
import { createVisualWorkspace } from "../../../src/inspection-ui/workspace/visual/index.js";

const session: RuntimeSession = {
  id: "session_visual",
  projectId: "project_visual",
  appName: "Visual",
  connectedAt: 1,
};
const capabilities = ["visual-context", "visual-anomalies", "visual-comparison"];
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
function snapshot(
  id: string,
  componentId = "component_visual",
  projectId = session.projectId,
): CreateVisualSnapshotResult {
  return {
    status: "created",
    snapshot: {
      id,
      projectId,
      sessionId: session.id,
      target: { type: "component", componentId },
      viewport: { width: 800, height: 600, deviceScaleFactor: 1 },
      capturedAt: 1,
      limitations: [],
    },
  };
}
function workspace(request: DevtoolsTransport["request"]) {
  return createVisualWorkspace({
    session,
    componentId: "component_visual",
    capabilities,
    transport: { request },
  });
}

describe("admitted visual workspace", () => {
  it("constructs inertly; unsupported capability refuses I/O, and dispose leaves borrowed I/O open", async () => {
    const request = vi.fn(),
      transport = { request, dispose: vi.fn() };
    const feature = createVisualWorkspace({
      session,
      componentId: "component_visual",
      capabilities: [],
      transport,
    });
    feature.getState();
    feature.getView();
    expect(request).not.toHaveBeenCalled();
    await expect(feature.commands.refreshVisualEvidence()).rejects.toThrow(
      "capability unavailable",
    );
    expect(request).not.toHaveBeenCalled();
    feature.dispose();
    feature.dispose();
    expect(transport.dispose).not.toHaveBeenCalled();
    await expect(feature.commands.createVisualSnapshot("before")).rejects.toThrow("disposed");
  });

  it("keeps independent box evidence when combined capture fails and rejects a mismatched component", async () => {
    const feature = workspace(async (input) => {
      if (input.method === RPC_METHODS.getComponentBox)
        return {
          componentId: "component_visual",
          capturedAt: 1,
          box: { id: "component_visual", x: 0, y: 0, width: 10, height: 20, visible: true },
        };
      if (input.method === RPC_METHODS.getComputedStyle)
        return { componentId: "foreign", computedStyle: {}, capturedAt: 1 };
      throw new Error("provider unavailable");
    });
    await feature.commands.refreshVisualEvidence();
    expect(feature.getState().visual.context.status).toBe("error");
    expect(feature.getState().visual.box.status).toBe("ready");
    expect(feature.getState().visual.computedStyle).toMatchObject({
      status: "error",
      failure: { source: "validation" },
    });
    feature.dispose();
  });

  it("fences late captures across target replacement, readiness withdraw/re-admit and terminal disposal", async () => {
    const pending = [deferred<unknown>(), deferred<unknown>(), deferred<unknown>()];
    let next = 0;
    const feature = workspace(() => pending[next++]!.promise);
    const first = feature.commands.createVisualSnapshot("before");
    feature.setComponent("component_next");
    pending[0]!.resolve(snapshot("visual_snapshot_first"));
    await first;
    expect(feature.getState().visualComparison.before.status).toBe("idle");
    const second = feature.commands.createVisualSnapshot("before");
    feature.setCapabilities([]);
    feature.setCapabilities(capabilities);
    pending[1]!.resolve(snapshot("visual_snapshot_second", "component_next"));
    await second;
    expect(feature.getState().visualComparison.before.status).toBe("idle");
    const third = feature.commands.createVisualSnapshot("after");
    const listener = vi.fn();
    feature.subscribe(listener);
    feature.dispose();
    const count = listener.mock.calls.length;
    pending[2]!.resolve(snapshot("visual_snapshot_third", "component_next"));
    await third;
    expect(listener).toHaveBeenCalledTimes(count);
    expect(feature.getState().visualComparison.after.status).toBe("disconnected");
  });

  it("does not start remote capture if loading publication disposes the feature", async () => {
    const request = vi.fn();
    const feature = workspace(request);
    feature.subscribe(() => {
      if (feature.getState().visual.context.status === "loading") feature.dispose();
    });
    await feature.commands.refreshVisualEvidence();
    expect(request).not.toHaveBeenCalled();
  });

  it("rejects foreign project snapshots and suppresses a comparison superseded by replacement capture", async () => {
    const compare = deferred<unknown>();
    let capture = 0;
    const feature = workspace(async (input) => {
      if (input.method === RPC_METHODS.compareVisualSnapshot) return compare.promise;
      capture++;
      return snapshot(
        `visual_snapshot_${capture}`,
        "component_visual",
        capture === 1 ? "foreign" : session.projectId,
      );
    });
    await feature.commands.createVisualSnapshot("before");
    expect(feature.getState().visualComparison.before).toMatchObject({
      status: "error",
      failure: { source: "validation" },
    });
    await feature.commands.createVisualSnapshot("before");
    await feature.commands.createVisualSnapshot("after");
    expect(feature.getState().visualComparison.before.status).toBe("ready");
    const comparing = feature.commands.compareVisualSnapshots();
    await feature.commands.createVisualSnapshot("after");
    compare.resolve({
      status: "incompatible",
      projectId: session.projectId,
      sessionId: session.id,
      beforeSnapshotId: "visual_snapshot_2",
      afterSnapshotId: "visual_snapshot_3",
      reason: "incompatible-viewports",
      limitations: [],
    });
    await comparing;
    expect(feature.getState().visualComparison.diff.status).toBe("idle");
    feature.dispose();
  });
});
