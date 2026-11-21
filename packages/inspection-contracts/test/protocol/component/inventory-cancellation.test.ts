import { describe, expect, it } from "vitest";
import {
  correlateInspectionResult,
  inspectionContract,
  isCancellableComponentInventoryParams,
  isCancellableComponentInventoryResult,
  isCancelComponentInventoryParams,
  isCancelComponentInventoryResult,
  isComponentExplorationParams,
  RPC_METHODS,
} from "../../../src/protocol/index.js";

const read = { requestKey: "inventory_original", technical: true };
const cancel = { requestId: "original", requestKey: read.requestKey };
const inventory = { kind: "inventory", components: [], boxes: [], truncated: false };

describe("caller-scoped inventory cancellation", () => {
  it("keeps explicit finite params separate from the unchanged exploration method", () => {
    expect(isCancellableComponentInventoryParams(read)).toBe(true);
    expect(isCancellableComponentInventoryParams({ requestKey: "k" })).toBe(true);
    expect(isComponentExplorationParams(read)).toBe(false);
    expect(isCancellableComponentInventoryParams({ kind: "inventory" })).toBe(false);
    for (const params of [
      {}, { requestKey: "" }, { requestKey: " k" }, { requestKey: "k/other" },
      { requestKey: "k".repeat(129) }, { requestKey: "k", technical: undefined },
      { requestKey: "k", technical: "true" }, { ...read, componentId: "other" },
      { ...read, sessionId: "other" },
    ]) expect(isCancellableComponentInventoryParams(params)).toBe(false);
    expect(isCancelComponentInventoryParams(cancel)).toBe(true);
    for (const requestId of ["", " original", "original\0", "x".repeat(257)]) {
      expect(isCancelComponentInventoryParams({ ...cancel, requestId })).toBe(false);
    }
    expect(isCancelComponentInventoryParams({ ...cancel, method: "effect" })).toBe(false);
  });

  it("does not read accessors or accept hidden fields before parsing", () => {
    let reads = 0;
    const accessor = Object.defineProperty({}, "requestKey", {
      enumerable: true,
      get() { reads++; return "original"; },
    });
    expect(isCancellableComponentInventoryParams(accessor)).toBe(false);
    expect(isCancelComponentInventoryParams(accessor)).toBe(false);
    expect(isCancelComponentInventoryResult(accessor, cancel)).toBe(false);
    expect(isCancellableComponentInventoryResult(accessor)).toBe(false);
    expect(reads).toBe(0);
    const hidden = Object.defineProperty({ ...read }, "other", { value: true });
    expect(isCancellableComponentInventoryParams(hidden)).toBe(false);
  });

  it("preserves the original finite inventory result and rejects other results", () => {
    expect(isCancellableComponentInventoryResult(inventory)).toBe(true);
    expect(isCancellableComponentInventoryResult({ kind: "summary", componentId: "c", state: [], events: [] })).toBe(false);
    expect(isCancellableComponentInventoryResult({ ...inventory, boxes: [
      { componentId: "missing", box: { x: 0, y: 0, width: 1, height: 1 } },
    ] })).toBe(false);
    expect(isCancellableComponentInventoryResult({ ...inventory, current: true })).toBe(false);
    expect(isCancellableComponentInventoryResult({ ...inventory, truncated: undefined })).toBe(false);
  });

  it("correlates both echoed identifiers without claiming remote settlement", () => {
    for (const status of ["requested", "not-pending"]) {
      expect(isCancelComponentInventoryResult({ ...cancel, status }, cancel)).toBe(true);
      expect(isCancelComponentInventoryResult({ ...cancel, requestId: "other", status }, cancel)).toBe(false);
      expect(isCancelComponentInventoryResult({ ...cancel, requestKey: "other", status }, cancel)).toBe(false);
    }
    expect(isCancelComponentInventoryResult({ ...cancel, status: "settled" }, cancel)).toBe(false);
    expect(isCancelComponentInventoryResult({ ...cancel, status: "requested", rolledBack: true }, cancel)).toBe(false);
  });

  it("requires native session scope and inspection permission on both Server methods", () => {
    for (const [method, params] of [
      [RPC_METHODS.getCancellableComponentInventory, read],
      [RPC_METHODS.cancelComponentInventory, cancel],
    ] as const) {
      const procedure = inspectionContract[method];
      const input = procedure["~orpc"].inputSchema;
      if (!input) throw new Error("Expected native input schema");
      expect(input.safeParse({ sessionId: "session", params }).success).toBe(true);
      expect(input.safeParse({ params }).success).toBe(false);
      expect(input.safeParse({ sessionId: " session", params }).success).toBe(false);
      expect(procedure["~orpc"].meta).toMatchObject({ effect: "read", permissions: ["runtime:inspect"] });
    }
    expect(correlateInspectionResult(
      inspectionContract[RPC_METHODS.getCancellableComponentInventory], inventory, read, { sessionId: "session" },
    )).toBe(true);
    expect(correlateInspectionResult(
      inspectionContract[RPC_METHODS.cancelComponentInventory],
      { ...cancel, requestKey: "other", status: "requested" }, cancel, { sessionId: "session" },
    )).toBe(false);
  });
});
