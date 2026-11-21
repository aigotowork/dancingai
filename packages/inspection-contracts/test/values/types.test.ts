import { describe, expect, it } from "vitest";
import type {
  ComponentIndexRecord,
  ComponentInstanceId,
  ComponentOperation,
  ComponentStateSnapshot,
  ComponentUseSiteId,
  DebugDefinitionSnapshot,
  DebugUseSiteDefinition,
  ErrorRecord,
  InteractionRecord,
  IssueType,
  NetworkRecord,
  SerializedMarker,
  SerializedRecord,
  VisualTarget,
} from "../../src/values/index.js";

const useSiteId: ComponentUseSiteId = `dus_${"a".repeat(32)}`;
const componentId: ComponentInstanceId = "component_1";

const component: ComponentIndexRecord = {
  id: componentId,
  useSiteId,
  displayName: "RefundPanel",
  source: { file: "src/RefundPanel.tsx", line: 12 },
  childrenIds: [],
  flags: {},
  lastSeenAt: 1,
};

const definition: DebugUseSiteDefinition = {
  useSiteId,
  displayName: "RefundPanel",
  source: { file: "src/RefundPanel.tsx", line: 12, column: 4 },
  meta: { name: "refund-panel", tags: ["finance"] },
};

describe("shared domain records", () => {
  it("exports distinct transparent identities and complete definition snapshots", () => {
    const snapshot: DebugDefinitionSnapshot = {
      generation: 0,
      definitions: [definition],
    };

    expect(snapshot.definitions[0]).toEqual(definition);
    expect(JSON.parse(JSON.stringify(snapshot))).toEqual(snapshot);
    expect(component.id).not.toBe(component.useSiteId);
  });

  it("uses the instance identity alias throughout component-linked values", () => {
    const state: ComponentStateSnapshot = {
      componentId,
      capturedAt: 2,
      hooks: [],
    };
    const operation: ComponentOperation = {
      id: "operation_1",
      componentId,
      name: "refresh",
      source: "ui",
      safety: "read",
    };
    const target: VisualTarget = { type: "component", componentId };

    expect({ state, operation, target }).toEqual({
      state,
      operation,
      target,
    });
  });

  it("composes active evidence and issue vocabulary without host-native values", () => {
    const network: NetworkRecord = {
      id: "network_1",
      transport: "fetch",
      url: "https://example.test/refunds",
      method: "POST",
      outcome: "failed",
      startedAt: 1,
      finishedAt: 43,
      durationMs: 42,
      status: 503,
      componentId,
    };
    const error: ErrorRecord = {
      id: "error_1",
      source: "window-error",
      message: "Request failed",
      componentId,
      timestamp: 2,
    };
    const interaction: InteractionRecord = {
      id: "interaction_1",
      type: "submit",
      componentId,
      target: { tagName: "form", elementId: "refund-request" },
      timestamp: 3,
    };
    const issueType: IssueType = "network_error";
    const marker: SerializedMarker = { $type: "unsupported" };
    const record: SerializedRecord = { issueType, marker };

    expect(() => JSON.stringify({ error, interaction, network, record })).not.toThrow();
  });

  it("keeps required identity fields enforced at compile time", () => {
    // @ts-expect-error Phase 2 records cannot omit their definition link.
    const missingUseSiteId: ComponentIndexRecord = {
      id: componentId,
      displayName: "RefundPanel",
      childrenIds: [],
      flags: {},
      lastSeenAt: 1,
    };
    const missingColumn: DebugUseSiteDefinition = {
      useSiteId,
      displayName: "RefundPanel",
      // @ts-expect-error Definitions require a zero-based source column.
      source: { file: "src/RefundPanel.tsx", line: 12 },
    };

    expect(missingUseSiteId).toBeDefined();
    expect(missingColumn).toBeDefined();
  });
});
