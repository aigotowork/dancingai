import { describe, expect, it } from "vitest";
import {
  DEFAULT_ADAPTER_HEALTH_LIMIT,
  DEFAULT_VISUAL_ANOMALY_LIMIT,
  DEFAULT_VISUAL_DIFF_CHANGE_LIMIT,
  isCompareVisualSnapshotsResult,
  isCreateVisualSnapshotResult,
  isDetectVisualAnomaliesResult,
  isGetAdapterHealthResult,
  MAX_ADAPTER_COMPATIBILITY_ENTRIES,
  MAX_VISUAL_ANOMALIES,
  RPC_METHODS,
  validateAdapterHealthRequest,
  validateVisualEvidenceRequest,
} from "../../../src/protocol/index.js";

const projectId = "project:checkout";
const sessionId = "session:visual";
const componentId = "component:checkout";
const target = { type: "component" as const, componentId };
const snapshotId = "visual-snapshot:before";

function anomaly(overrides: Record<string, unknown> = {}) {
  return {
    id: "anomaly:overflow",
    type: "overflow",
    severity: "warning",
    confidence: "high",
    message: "Content exceeds its measured container",
    target,
    elementIds: ["box:content"],
    relatedTargets: [],
    measurements: [{ name: "overflow-x", value: 24, unit: "px" }],
    references: [
      {
        kind: "visual-snapshot",
        id: snapshotId,
        projectId,
        sessionId,
        capturedAt: 100,
        componentId,
      },
    ],
    limitations: [],
    ...overrides,
  };
}

function adapter(overrides: Record<string, unknown> = {}) {
  return {
    adapterId: "ecosystem.zustand",
    name: "Zustand",
    kind: "state",
    status: "healthy",
    compatibility: [
      {
        packageName: "zustand",
        declaredRange: "^5.0.0",
        detectedVersion: "5.0.3",
        status: "supported",
      },
    ],
    limitations: [],
    calls: 2,
    successes: 2,
    failures: 0,
    consecutiveFailures: 0,
    lastDurationMs: 3,
    lastCheckedAt: 100,
    ...overrides,
  };
}

describe("Phase 8 visual evidence contracts", () => {
  it("normalizes session-scoped requests and rejects client project scope", () => {
    expect(
      validateVisualEvidenceRequest({
        id: "detect",
        type: "request",
        method: RPC_METHODS.detectVisualAnomalies,
        sessionId,
        params: { target },
      }),
    ).toEqual({
      ok: true,
      method: RPC_METHODS.detectVisualAnomalies,
      params: { target, maxAnomalies: DEFAULT_VISUAL_ANOMALY_LIMIT },
    });
    expect(
      validateVisualEvidenceRequest({
        id: "compare",
        type: "request",
        method: RPC_METHODS.compareVisualSnapshot,
        sessionId,
        params: { beforeSnapshotId: snapshotId, afterSnapshotId: "visual-snapshot:after" },
      }),
    ).toEqual({
      ok: true,
      method: RPC_METHODS.compareVisualSnapshot,
      params: {
        beforeSnapshotId: snapshotId,
        afterSnapshotId: "visual-snapshot:after",
        maxChanges: DEFAULT_VISUAL_DIFF_CHANGE_LIMIT,
      },
    });
    expect(
      validateVisualEvidenceRequest({
        id: "spoofed",
        type: "request",
        method: RPC_METHODS.detectVisualAnomalies,
        sessionId,
        params: { target, projectId },
      }).ok,
    ).toBe(false);
  });

  it("preserves measured anomaly confidence, identities, and immutable scope", () => {
    const params = { target, maxAnomalies: 2 };
    expect(
      isDetectVisualAnomaliesResult(
        {
          status: "found",
          projectId,
          sessionId,
          snapshotId,
          anomalies: [anomaly()],
          limitations: [],
          capturedAt: 100,
          truncated: false,
        },
        params,
        sessionId,
      ),
    ).toBe(true);
    expect(
      isDetectVisualAnomaliesResult(
        {
          status: "found",
          projectId,
          sessionId,
          snapshotId,
          anomalies: [anomaly({ confidence: 0.9 })],
          limitations: [],
          capturedAt: 100,
          truncated: false,
        },
        params,
        sessionId,
      ),
    ).toBe(false);
    expect(
      validateVisualEvidenceRequest({
        id: "oversized",
        type: "request",
        method: RPC_METHODS.detectVisualAnomalies,
        sessionId,
        params: { target, maxAnomalies: MAX_VISUAL_ANOMALIES + 1 },
      }).ok,
    ).toBe(false);
  });

  it("correlates snapshot creation and deterministic screenshot-aware diffs", () => {
    const createParams = { target, label: "before" };
    expect(
      isCreateVisualSnapshotResult(
        {
          status: "created",
          snapshot: {
            id: snapshotId,
            projectId,
            sessionId,
            target,
            viewport: { width: 1440, height: 900, deviceScaleFactor: 2 },
            label: "before",
            capturedAt: 100,
            limitations: [],
          },
        },
        createParams,
        sessionId,
      ),
    ).toBe(true);

    const compareParams = {
      beforeSnapshotId: snapshotId,
      afterSnapshotId: "visual-snapshot:after",
      maxChanges: 2,
    };
    const result = {
      status: "compared",
      diff: {
        projectId,
        sessionId,
        beforeSnapshotId: snapshotId,
        afterSnapshotId: "visual-snapshot:after",
        changed: true,
        metrics: {
          changedBoxCount: 0,
          changedStyleCount: 0,
          addedAnomalyCount: 0,
          removedAnomalyCount: 0,
          screenshotChanged: true,
        },
        changes: [],
        limitations: [],
        truncated: false,
      },
    };
    expect(isCompareVisualSnapshotsResult(result, compareParams, sessionId)).toBe(true);
    expect(
      isCompareVisualSnapshotsResult(
        {
          status: "compared",
          diff: {
            ...result.diff,
            metrics: { ...result.diff.metrics, changedBoxCount: 2, screenshotChanged: false },
            changes: [
              {
                kind: "box",
                id: "box:content",
                before: { x: 0, y: 0, width: 100, height: 20 },
                after: { x: 0, y: 0, width: 120, height: 20 },
              },
            ],
            limitations: [{ code: "diff-truncated", message: "Only one change is returned" }],
            truncated: true,
          },
        },
        { ...compareParams, maxChanges: 1 },
        sessionId,
      ),
    ).toBe(true);
    expect(
      isCompareVisualSnapshotsResult(
        { ...result, diff: { ...result.diff, sessionId: "session:other" } },
        compareParams,
        sessionId,
      ),
    ).toBe(false);
  });
});

describe("Phase 8 adapter health contracts", () => {
  it("normalizes exact session-scoped filters and rejects spoofed projectId", () => {
    expect(
      validateAdapterHealthRequest({
        id: "health",
        type: "request",
        method: RPC_METHODS.getAdapterHealth,
        sessionId,
        params: {},
      }),
    ).toEqual({
      ok: true,
      method: RPC_METHODS.getAdapterHealth,
      params: { limit: DEFAULT_ADAPTER_HEALTH_LIMIT },
    });
    expect(
      validateAdapterHealthRequest({
        id: "spoofed",
        type: "request",
        method: RPC_METHODS.getAdapterHealth,
        sessionId,
        params: { projectId },
      }).ok,
    ).toBe(false);
  });

  it("validates version, failure, counter, filter, and result scope evidence", () => {
    const params = { kind: "state" as const, adapterIds: ["ecosystem.zustand"], limit: 2 };
    const result = {
      status: "found",
      projectId,
      sessionId,
      limit: 2,
      adapters: [adapter()],
      truncated: false,
    };
    expect(isGetAdapterHealthResult(result, params, sessionId)).toBe(true);
    expect(
      isGetAdapterHealthResult(
        { ...result, adapters: [adapter({ successes: 3 })] },
        params,
        sessionId,
      ),
    ).toBe(false);
    expect(
      isGetAdapterHealthResult(
        {
          ...result,
          adapters: [
            adapter({
              compatibility: [
                { packageName: "zustand", declaredRange: "^5.0.0", status: "supported" },
                { packageName: "zustand", declaredRange: "^5.0.0", status: "unknown" },
              ],
            }),
          ],
        },
        params,
        sessionId,
      ),
    ).toBe(false);
    expect(
      isGetAdapterHealthResult({ ...result, sessionId: "session:other" }, params, sessionId),
    ).toBe(false);
    expect(
      isGetAdapterHealthResult(
        { ...result, adapters: [adapter({ kind: "style" })] },
        params,
        sessionId,
      ),
    ).toBe(false);
    expect(
      isGetAdapterHealthResult(
        {
          ...result,
          adapters: [
            adapter({
              compatibility: Array.from(
                { length: MAX_ADAPTER_COMPATIBILITY_ENTRIES + 1 },
                (_, index) => ({
                  packageName: `package-${index}`,
                  declaredRange: "*",
                  status: "unknown",
                }),
              ),
            }),
          ],
        },
        params,
        sessionId,
      ),
    ).toBe(false);
  });
});
