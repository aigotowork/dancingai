import { describeContract } from "@dancingai/service-contract";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  INSPECTION_RESERVED_METHODS,
  inspectionContract,
  isGetPageSnapshotParams,
  isJsonValue,
  isRpcRequest,
  RPC_METHODS,
  type RpcRequest,
  validateOverlayCommandRequest,
} from "../../../src/protocol/index.js";
import {
  ComponentExplorationResultSchema,
  ComponentSummaryMetaSchema,
  ComponentSummarySchema,
  DiveIntoComponentParamsSchema,
  GetPageSnapshotParamsSchema,
  SearchComponentsParamsSchema,
} from "../../../src/protocol/schema/component.js";
import {
  GetRecentOperationTracesParamsSchema,
  InvokeComponentOperationParamsSchema,
} from "../../../src/protocol/schema/operation.js";
import {
  IssueAnnotationSchema,
  PersistentIssueScopeListResultSchema,
} from "../../../src/protocol/schema/review-issue.js";
import {
  AnomalyMeasurementSchema,
  AuditFindingSchema,
  ComponentOperationSchema,
  ReviewContextProjectionSchema,
} from "../../../src/protocol/schema/shared.js";
import { VisualMeasurementSchema } from "../../../src/protocol/schema/visual.js";

describe("native Inspection contracts", () => {
  it("projects every implemented operation without undefined JSON fields", () => {
    const description = describeContract({ inspection: inspectionContract });
    expect(description.operations).toHaveLength(81);
    expect(description.diagnostics.filter((item) => item.severity === "error")).toEqual([]);
    expect(INSPECTION_RESERVED_METHODS).toEqual([]);
    const list = description.operations.find(
      (item) => item.path.at(-1) === RPC_METHODS.serverListSessions,
    );
    expect(list?.metadata.cli).toEqual({});
  });
  it("projects no-params methods and preserves absence on the wire", () => {
    const input = inspectionContract[RPC_METHODS.serverListSessions]["~orpc"].inputSchema!;
    const schema = z.toJSONSchema(input);
    expect(schema.properties).not.toHaveProperty("params");
    expect(input.safeParse({}).success).toBe(true);
    expect(input.safeParse({ params: {} }).success).toBe(false);
    const info = inspectionContract[RPC_METHODS.getRuntimeInfo]["~orpc"].inputSchema!;
    expect(z.toJSONSchema(info).required).toContain("sessionId");
    expect(info.safeParse({}).success).toBe(false);
  });
  it("keeps bounded safety checks before schema parsing can invoke accessors", () => {
    let reads = 0;
    const input = Object.defineProperty({}, "limit", {
      enumerable: true,
      get() {
        reads++;
        return 5;
      },
    });
    expect(isGetPageSnapshotParams(input)).toBe(false);
    expect(reads).toBe(0);
    expect(
      inspectionContract[RPC_METHODS.getPageSnapshot]["~orpc"].inputSchema!.safeParse({
        sessionId: "original",
        params: { limit: 201 },
      }).success,
    ).toBe(false);
  });
  it("normalizes optional overlay fields into JSON wire values while preserving omission", () => {
    const requests: RpcRequest[] = [
      {
        id: "overlay-original",
        type: "request",
        method: RPC_METHODS.overlaySetInspectMode,
        sessionId: "original",
        params: { enabled: true },
      },
      {
        id: "overlay-lease",
        type: "request",
        method: RPC_METHODS.overlaySetInspectMode,
        sessionId: "original",
        params: { enabled: false, interactionLeaseId: "original-lease" },
      },
      {
        id: "overlay-highlight",
        type: "request",
        method: RPC_METHODS.overlayHighlightComponent,
        sessionId: "original",
        params: { componentId: "  component-one  " },
      },
    ];
    for (const request of requests) {
      const normalized = validateOverlayCommandRequest(request);
      expect(normalized.ok).toBe(true);
      if (!normalized.ok) throw new Error("Expected a valid overlay request");
      expect(isJsonValue({ ...normalized.params })).toBe(true);
      if (request.method === RPC_METHODS.overlaySetInspectMode) {
        expect(normalized.params).toEqual(request.params);
        expect(Object.hasOwn(normalized.params, "interactionLeaseId")).toBe(
          request.id === "overlay-lease",
        );
      } else expect(normalized.params).toEqual({ componentId: "component-one" });
    }
    expect(
      isRpcRequest({
        id: "overlay-invalid",
        type: "request",
        method: RPC_METHODS.overlaySetInspectMode,
        sessionId: "original",
        params: { enabled: true, interactionLeaseId: undefined },
      }),
    ).toBe(false);
  });
  it("keeps absent Review facts optional and rejects explicit undefined fields", () => {
    const context = {
      version: 1,
      scope: { projectId: "project", sessionId: "session" },
      issueId: "issue",
      title: "Review",
      sections: [{ key: "body", title: "Body", content: "Original" }],
      limitations: [],
      generatedAt: 1,
      truncated: false,
    };
    expect(ReviewContextProjectionSchema.safeParse(context).success).toBe(true);
    expect(
      ReviewContextProjectionSchema.safeParse({ ...context, summary: undefined }).success,
    ).toBe(false);
    expect(
      ReviewContextProjectionSchema.safeParse({
        ...context,
        source: { file: "original.ts", line: undefined },
      }).success,
    ).toBe(false);
    expect(
      ReviewContextProjectionSchema.safeParse({
        ...context,
        taxonomy: { domain: "general", source: "manual", category: undefined },
      }).success,
    ).toBe(false);
    expect(
      ReviewContextProjectionSchema.safeParse({
        ...context,
        sections: [{ ...context.sections[0], truncated: undefined }],
      }).success,
    ).toBe(false);
  });
  it("preserves omitted operation facts and nested parameter/source facts", () => {
    const operation = {
      id: "operation",
      componentId: "component",
      name: "Read",
      source: "ref",
      safety: "read",
    };
    expect(ComponentOperationSchema.safeParse(operation).success).toBe(true);
    expect(
      ComponentOperationSchema.safeParse({
        ...operation,
        parameters: [{ name: "value", type: "string" }],
        sourceLocation: { file: "original.ts", line: 1 },
      }).success,
    ).toBe(true);
    for (const field of ["description", "parameters", "sourceLocation"]) {
      expect(ComponentOperationSchema.safeParse({ ...operation, [field]: undefined }).success).toBe(
        false,
      );
    }
    for (const field of ["required", "description"]) {
      expect(
        ComponentOperationSchema.safeParse({
          ...operation,
          parameters: [{ name: "value", type: "string", [field]: undefined }],
        }).success,
      ).toBe(false);
    }
    expect(
      ComponentOperationSchema.safeParse({
        ...operation,
        sourceLocation: { file: "original.ts", line: 1, column: undefined },
      }).success,
    ).toBe(false);
  });
  it("keeps component, retained-page, audit and anomaly facts omission-only", () => {
    const component = {
      id: "component",
      useSiteId: "dus_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      displayName: "Original",
      childCount: 0,
      flags: {},
      lastSeenAt: 1,
    };
    expect(ComponentSummarySchema.safeParse(component).success).toBe(true);
    expect(ComponentSummarySchema.safeParse({ ...component, meta: undefined }).success).toBe(false);
    expect(
      ComponentSummarySchema.safeParse({
        ...component,
        source: { file: "original.ts", line: 1, column: undefined },
      }).success,
    ).toBe(false);
    expect(ComponentSummaryMetaSchema.safeParse({ name: "Original" }).success).toBe(true);
    expect(
      ComponentSummaryMetaSchema.safeParse({ name: "Original", tags: undefined }).success,
    ).toBe(false);
    const page = {
      status: "empty",
      authorization: { projectId: "project", sessionId: "session" },
      limit: 20,
      scopes: [],
      truncated: false,
    };
    expect(PersistentIssueScopeListResultSchema.safeParse(page).success).toBe(true);
    expect(
      PersistentIssueScopeListResultSchema.safeParse({ ...page, nextCursor: undefined }).success,
    ).toBe(false);
    const finding = {
      id: "finding",
      runId: "run",
      scope: page.authorization,
      category: "original",
      ruleId: "rule",
      severity: "minor",
      title: "Original",
      description: "Original",
      status: "open",
      observedAt: 1,
    };
    expect(AuditFindingSchema.safeParse(finding).success).toBe(true);
    expect(AuditFindingSchema.safeParse({ ...finding, target: undefined }).success).toBe(false);
    expect(AnomalyMeasurementSchema.safeParse({ name: "width", value: 1 }).success).toBe(true);
    expect(
      AnomalyMeasurementSchema.safeParse({ name: "width", value: 1, unit: undefined }).success,
    ).toBe(false);
  });
  it("preserves omission at provider query, annotation and measurement boundaries", () => {
    for (const schema of [
      GetPageSnapshotParamsSchema,
      SearchComponentsParamsSchema,
      GetRecentOperationTracesParamsSchema,
    ]) {
      expect(schema.safeParse({}).success).toBe(true);
      expect(schema.safeParse({ limit: undefined }).success).toBe(false);
    }
    expect(
      GetPageSnapshotParamsSchema.safeParse({ cursor: null, depth: 1, limit: 20 }).success,
    ).toBe(true);
    expect(
      SearchComponentsParamsSchema.safeParse({ text: "Original", hasState: false }).success,
    ).toBe(true);
    expect(SearchComponentsParamsSchema.safeParse({ text: undefined }).success).toBe(false);
    for (const text of ["", " \t\n", "x".repeat(257)]) expect(SearchComponentsParamsSchema.safeParse({text}).success).toBe(false);
    expect(SearchComponentsParamsSchema.parse({text: " Counter "}).text).toBe(" Counter ");
    expect(z.toJSONSchema(SearchComponentsParamsSchema).properties?.text).toMatchObject({minLength: 1, maxLength: 256, pattern: "\\S"});
    expect(DiveIntoComponentParamsSchema.safeParse({ componentId: "component" }).success).toBe(
      true,
    );
    expect(
      DiveIntoComponentParamsSchema.safeParse({ componentId: "component", cursor: undefined })
        .success,
    ).toBe(false);
    const invoke = {
      componentId: "component",
      operationId: "operation",
      discoveryRevision: "original",
      args: [],
      confirmed: false,
    };
    expect(InvokeComponentOperationParamsSchema.safeParse(invoke).success).toBe(true);
    expect(
      InvokeComponentOperationParamsSchema.safeParse({ ...invoke, initiator: undefined }).success,
    ).toBe(false);
    expect(
      IssueAnnotationSchema.safeParse({ content: "Original", severity: "question" }).success,
    ).toBe(true);
    expect(
      IssueAnnotationSchema.safeParse({
        content: "Original",
        severity: "question",
        author: undefined,
      }).success,
    ).toBe(false);
    expect(VisualMeasurementSchema.safeParse({ name: "width", value: 1 }).success).toBe(true);
    expect(
      VisualMeasurementSchema.safeParse({ name: "width", value: 1, unit: undefined }).success,
    ).toBe(false);
    const inventory = {
      kind: "inventory",
      components: [],
      boxes: [{ componentId: "component", box: { x: 0, y: 0, width: 1, height: 1 } }],
      truncated: false,
    };
    expect(ComponentExplorationResultSchema.safeParse(inventory).success).toBe(true);
    expect(
      ComponentExplorationResultSchema.safeParse({
        ...inventory,
        boxes: [{ ...inventory.boxes[0], basis: undefined }],
      }).success,
    ).toBe(false);
  });
});
