import { describe, expect, it } from "vitest";
import {
  DEFAULT_OPERATION_QUERY_LIMIT,
  type GetComponentOperationsParams,
  type InvokeComponentOperationParams,
  isComponentOperationDescriptor,
  isGetComponentOperationsResult,
  isGetRecentOperationTracesResult,
  isInvokeComponentOperationParams,
  isInvokeComponentOperationResult,
  isOperationMethod,
  isOperationPolicyDecision,
  isOperationTrace,
  MAX_OPERATION_ARGUMENTS,
  MAX_OPERATION_DESCRIPTORS,
  MAX_OPERATION_JSON_DEPTH,
  MAX_OPERATION_JSON_STRING_LENGTH,
  MAX_OPERATION_PROVIDER_ERRORS,
  MAX_OPERATION_QUERY_LIMIT,
  MAX_OPERATION_TRACE_MESSAGE_LENGTH,
  type OperationEvidence,
  type OperationPolicyDecision,
  type OperationTrace,
  RPC_METHODS,
  validateOperationRequest,
} from "../../../src/protocol/index.js";

const componentId = "component:checkout";
const operationId = "operation:set-count";
const revision = "12:4:8";

const localOperation = {
  id: operationId,
  componentId,
  name: "setCount",
  source: "controlled-props",
  safety: "local-state",
  description: "Set the visible item count",
  parameters: [
    {
      name: "count",
      type: "number",
      required: true,
      description: "Next item count",
    },
  ],
  sourceLocation: { file: "src/Checkout.tsx", line: 24, column: 8 },
} as const;

function policy(
  safety: OperationPolicyDecision["safety"],
  outcome: OperationPolicyDecision["outcome"],
  reason: OperationPolicyDecision["reason"],
  confirmed: boolean,
): OperationPolicyDecision {
  return { safety, outcome, reason, confirmed };
}

function trace(
  terminal: OperationTrace["terminal"],
  decision: OperationPolicyDecision,
  overrides: Partial<OperationTrace> = {},
): OperationTrace {
  const resolvedIdentity = {
    componentId,
    operationId,
    operationName: "setCount",
    providerId: "react-public-operations",
    discoveryRevision: revision,
  };
  const earlyIdentity =
    decision.reason === "invalid-request"
      ? {}
      : decision.reason === "aborted"
        ? { componentId, discoveryRevision: revision }
        : { componentId, operationId, discoveryRevision: revision };
  const hasResolvedIdentity =
    decision.outcome === "allowed" ||
    decision.reason === "invalid-arguments" ||
    decision.reason === "confirmation-required" ||
    decision.reason === "dangerous-denied" ||
    decision.reason === "unclassified-denied";
  const usesEmptyArgs =
    decision.outcome === "denied" &&
    decision.reason !== "confirmation-required" &&
    decision.reason !== "dangerous-denied" &&
    decision.reason !== "unclassified-denied";
  const evidenceShape =
    decision.outcome === "denied"
      ? {}
      : terminal.status === "rejected" &&
          (terminal.code === "aborted" || terminal.code === "stale-discovery")
        ? { before: evidence("before") }
        : { before: evidence("before"), after: evidence("after") };

  return {
    traceId: "operation:trace-1",
    ...(hasResolvedIdentity ? resolvedIdentity : earlyIdentity),
    initiator: "human",
    args: usesEmptyArgs ? [] : [3],
    policy: decision,
    terminal,
    ...evidenceShape,
    startedAt: 100,
    completedAt: 105,
    durationMs: 5,
    ...overrides,
  };
}

function evidence(phase: "before" | "after"): OperationEvidence {
  return {
    state: { status: "missing", reason: "collector-not-registered" },
    visual: { status: "missing", references: [] },
    errors: [],
    capturedAt: phase === "before" ? 101 : 104,
  };
}

describe("Phase 5 operation request contracts", () => {
  it("publishes a dedicated operation method set and requires session scope", () => {
    expect(isOperationMethod(RPC_METHODS.getComponentOperations)).toBe(true);
    expect(isOperationMethod(RPC_METHODS.invokeComponentOperation)).toBe(true);
    expect(isOperationMethod(RPC_METHODS.getRecentOperationTraces)).toBe(true);
    expect(isOperationMethod(RPC_METHODS.getRecentTimeline)).toBe(false);

    expect(
      validateOperationRequest({
        id: "request-1",
        type: "request",
        method: RPC_METHODS.getComponentOperations,
        params: { componentId },
      }),
    ).toMatchObject({ ok: false, error: { code: "INVALID_PARAMS" } });

    expect(
      validateOperationRequest({
        id: "request-2",
        type: "request",
        method: RPC_METHODS.getRecentOperationTraces,
        sessionId: "session-1",
        params: { componentId: ` ${componentId} ` },
      }),
    ).toEqual({
      ok: true,
      method: RPC_METHODS.getRecentOperationTraces,
      params: { componentId, limit: DEFAULT_OPERATION_QUERY_LIMIT },
    });

    expect(
      validateOperationRequest({
        id: "request-3",
        type: "request",
        method: RPC_METHODS.getRecentTimeline,
        sessionId: "session-1",
        params: {},
      }),
    ).toMatchObject({ ok: false, error: { code: "METHOD_NOT_FOUND" } });
  });

  it("requires explicit confirmation and bounded serialized arguments", () => {
    const valid = {
      componentId: ` ${componentId} `,
      operationId: ` ${operationId} `,
      discoveryRevision: revision,
      args: [{ next: [1, true, null] }],
      confirmed: false,
      initiator: "ai",
    };

    expect(isInvokeComponentOperationParams(valid)).toBe(true);
    expect(isInvokeComponentOperationParams({ ...valid, confirmed: undefined })).toBe(false);
    expect(isInvokeComponentOperationParams({ ...valid, args: [() => undefined] })).toBe(false);
    expect(isInvokeComponentOperationParams({ ...valid, selector: "#checkout" })).toBe(false);

    let accessorRead = false;
    const accessorArgument = {};
    Object.defineProperty(accessorArgument, "value", {
      enumerable: true,
      get() {
        accessorRead = true;
        return "hidden";
      },
    });
    expect(isInvokeComponentOperationParams({ ...valid, args: [accessorArgument] })).toBe(false);
    expect(accessorRead).toBe(false);

    let nestedAccessorReads = 0;
    const nestedAccessorArgument = {};
    Object.defineProperty(nestedAccessorArgument, "value", {
      enumerable: true,
      get() {
        nestedAccessorReads += 1;
        return "hidden";
      },
    });
    expect(
      validateOperationRequest({
        id: "request-accessor",
        type: "request",
        method: RPC_METHODS.invokeComponentOperation,
        sessionId: "session-1",
        params: { ...valid, args: [nestedAccessorArgument] },
      }),
    ).toMatchObject({ ok: false, error: { code: "INVALID_PARAMS" } });
    expect(nestedAccessorReads).toBe(0);

    expect(
      isInvokeComponentOperationParams({
        ...valid,
        args: Array.from({ length: MAX_OPERATION_ARGUMENTS + 1 }, () => null),
      }),
    ).toBe(false);
    expect(
      isInvokeComponentOperationParams({
        ...valid,
        args: ["x".repeat(MAX_OPERATION_JSON_STRING_LENGTH + 1)],
      }),
    ).toBe(false);

    let nested: unknown = "leaf";
    for (let depth = 0; depth <= MAX_OPERATION_JSON_DEPTH; depth += 1) nested = [nested];
    expect(isInvokeComponentOperationParams({ ...valid, args: [nested] })).toBe(false);

    expect(
      validateOperationRequest({
        id: "request-4",
        type: "request",
        method: RPC_METHODS.invokeComponentOperation,
        sessionId: "session-1",
        params: valid,
      }),
    ).toEqual({
      ok: true,
      method: RPC_METHODS.invokeComponentOperation,
      params: { ...valid, componentId, operationId },
    });
  });
});

describe("operation discovery contracts", () => {
  const params: GetComponentOperationsParams = { componentId };
  const providerFailure = {
    providerId: "react-public-operations",
    code: "provider-failed" as const,
    message: "Provider discovery threw",
  };

  it("round-trips bounded Shared descriptors and explicit empty results", () => {
    expect(isComponentOperationDescriptor(localOperation, componentId)).toBe(true);
    expect(
      isGetComponentOperationsResult(
        {
          status: "found",
          componentId,
          revision,
          operations: [localOperation],
          cacheStatus: "miss",
          providerErrors: [],
          truncated: false,
        },
        params,
      ),
    ).toBe(true);
    expect(
      isGetComponentOperationsResult(
        {
          status: "empty",
          componentId,
          revision,
          operations: [],
          cacheStatus: "hit",
          providerErrors: [],
          truncated: false,
        },
        params,
      ),
    ).toBe(true);
  });

  it("enforces exact public descriptors and explicit truncation", () => {
    expect(isComponentOperationDescriptor({ ...localOperation, safety: "unclassified" })).toBe(
      false,
    );
    expect(isComponentOperationDescriptor({ ...localOperation, selector: "button.save" })).toBe(
      false,
    );
    expect(isComponentOperationDescriptor({ ...localOperation, invoke: () => undefined })).toBe(
      false,
    );

    const operations = Array.from({ length: MAX_OPERATION_DESCRIPTORS }, (_, index) => ({
      ...localOperation,
      id: `operation:${index}`,
      name: `operation${index}`,
    }));
    expect(
      isGetComponentOperationsResult(
        {
          status: "truncated",
          componentId,
          revision,
          operations,
          cacheStatus: "miss",
          providerErrors: [],
          truncated: true,
        },
        params,
      ),
    ).toBe(true);
    expect(
      isGetComponentOperationsResult(
        {
          status: "truncated",
          componentId,
          revision,
          operations: operations.slice(0, -1),
          cacheStatus: "miss",
          providerErrors: [],
          truncated: true,
        },
        params,
      ),
    ).toBe(false);
  });

  it("preserves explicit Core failure outcomes without fabricating a successful catalog", () => {
    const errorResult = {
      status: "error" as const,
      componentId,
      error: {
        code: "discovery-failed" as const,
        message: "Operation discovery did not complete",
      },
      providerErrors: [providerFailure],
    };

    expect(isGetComponentOperationsResult({ status: "not-found", componentId }, params)).toBe(true);
    expect(
      isGetComponentOperationsResult(
        { status: "unavailable", componentId, reason: "provider-not-registered" },
        params,
      ),
    ).toBe(true);
    expect(isGetComponentOperationsResult(errorResult, params)).toBe(true);
    expect(JSON.parse(JSON.stringify(errorResult))).toEqual(errorResult);
    expect(
      validateOperationRequest({
        id: "request-discovery-outcome",
        type: "request",
        method: RPC_METHODS.getComponentOperations,
        sessionId: "session-1",
        params: { componentId: ` ${componentId} ` },
      }),
    ).toEqual({
      ok: true,
      method: RPC_METHODS.getComponentOperations,
      params,
    });
  });

  it("fails closed for malformed discovery failure discriminants, bounds, and correlation", () => {
    const errorResult = {
      status: "error" as const,
      componentId,
      error: { code: "collection-invalidated" as const, message: "Discovery was invalidated" },
      providerErrors: [providerFailure],
    };

    expect(
      isGetComponentOperationsResult(
        { status: "not-found", componentId: "component:other" },
        params,
      ),
    ).toBe(false);
    expect(
      isGetComponentOperationsResult({ status: "not-found", componentId, operations: [] }, params),
    ).toBe(false);
    expect(
      isGetComponentOperationsResult(
        { status: "unavailable", componentId, reason: "provider-failed" },
        params,
      ),
    ).toBe(false);
    expect(
      isGetComponentOperationsResult(
        { ...errorResult, error: { code: "unknown", message: "Discovery failed" } },
        params,
      ),
    ).toBe(false);
    expect(
      isGetComponentOperationsResult(
        {
          ...errorResult,
          error: {
            code: "discovery-failed",
            message: "x".repeat(MAX_OPERATION_TRACE_MESSAGE_LENGTH + 1),
          },
        },
        params,
      ),
    ).toBe(false);
    expect(
      isGetComponentOperationsResult(
        {
          ...errorResult,
          providerErrors: Array.from({ length: MAX_OPERATION_PROVIDER_ERRORS + 1 }, (_, index) => ({
            ...providerFailure,
            providerId: `provider-${index}`,
          })),
        },
        params,
      ),
    ).toBe(false);
    expect(isGetComponentOperationsResult({ ...errorResult, revision }, params)).toBe(false);
    expect(isGetComponentOperationsResult({ ...errorResult, status: "unknown" }, params)).toBe(
      false,
    );
  });
});

describe("operation invocation outcomes", () => {
  const unconfirmed: InvokeComponentOperationParams = {
    componentId,
    operationId,
    discoveryRevision: revision,
    args: [3],
    confirmed: false,
    initiator: "human",
  };
  const confirmed: InvokeComponentOperationParams = { ...unconfirmed, confirmed: true };

  it("distinguishes policy rejection from stale and unsupported results", () => {
    const deniedPolicy = policy("mutation", "denied", "confirmation-required", false);
    const deniedTrace = trace(
      {
        status: "rejected",
        category: "policy",
        code: "confirmation-required",
        message: "Explicit confirmation is required",
      },
      deniedPolicy,
    );
    expect(
      isInvokeComponentOperationResult(
        {
          status: "rejected",
          invocationId: deniedTrace.traceId,
          traceId: deniedTrace.traceId,
          policy: deniedPolicy,
          rejection: {
            category: "policy",
            code: "confirmation-required",
            message: "Explicit confirmation is required",
          },
          trace: deniedTrace,
        },
        unconfirmed,
      ),
    ).toBe(true);

    const abortedPolicy = policy("unclassified", "denied", "aborted", false);
    const abortedTrace = trace(
      {
        status: "rejected",
        category: "aborted",
        code: "aborted",
        message: "Operation invocation was aborted before discovery",
      },
      abortedPolicy,
      { traceId: "operation:trace-aborted", args: [] },
    );
    expect(
      isInvokeComponentOperationResult(
        {
          status: "rejected",
          invocationId: abortedTrace.traceId,
          traceId: abortedTrace.traceId,
          policy: abortedPolicy,
          rejection: {
            category: "aborted",
            code: "aborted",
            message: "Operation invocation was aborted before discovery",
          },
          trace: abortedTrace,
        },
        unconfirmed,
      ),
    ).toBe(true);
    expect(
      isOperationTrace({
        ...abortedTrace,
        traceId: "operation:trace-discovery-aborted",
        operationId,
      }),
    ).toBe(true);

    const stalePolicy = policy("unclassified", "denied", "stale-discovery", false);
    const staleTrace = trace(
      {
        status: "rejected",
        category: "stale",
        code: "stale-discovery",
        message: "Operation discovery revision is stale",
      },
      stalePolicy,
      { traceId: "operation:trace-stale" },
    );
    expect(
      isInvokeComponentOperationResult(
        {
          status: "rejected",
          invocationId: staleTrace.traceId,
          traceId: staleTrace.traceId,
          policy: stalePolicy,
          rejection: {
            category: "stale",
            code: "stale-discovery",
            message: "Operation discovery revision is stale",
          },
          trace: staleTrace,
        },
        unconfirmed,
      ),
    ).toBe(true);
    const unsupportedPolicy = policy("mutation", "allowed", "confirmed", true);
    const unsupportedTrace = trace(
      {
        status: "rejected",
        category: "unsupported",
        code: "provider-unsupported",
        message: "Provider no longer supports the operation",
      },
      unsupportedPolicy,
      { traceId: "operation:trace-unsupported" },
    );
    expect(
      isInvokeComponentOperationResult(
        {
          status: "rejected",
          invocationId: unsupportedTrace.traceId,
          traceId: unsupportedTrace.traceId,
          policy: unsupportedPolicy,
          rejection: {
            category: "unsupported",
            code: "provider-unsupported",
            message: "Provider no longer supports the operation",
          },
          trace: unsupportedTrace,
        },
        confirmed,
      ),
    ).toBe(true);

    const invalidPolicy = policy("local-state", "denied", "invalid-arguments", false);
    const invalidTrace = trace(
      {
        status: "rejected",
        category: "invalid",
        code: "invalid-arguments",
        message: "Argument type mismatch",
      },
      invalidPolicy,
      { traceId: "operation:trace-invalid", args: [] },
    );
    expect(
      isInvokeComponentOperationResult(
        {
          status: "rejected",
          invocationId: invalidTrace.traceId,
          traceId: invalidTrace.traceId,
          policy: invalidPolicy,
          rejection: {
            category: "invalid",
            code: "invalid-arguments",
            message: "Argument type mismatch",
          },
          trace: invalidTrace,
        },
        unconfirmed,
      ),
    ).toBe(true);
  });

  it("accepts confirmed success or execution error with correlated terminal evidence", () => {
    const allowedPolicy = policy("mutation", "allowed", "confirmed", true);
    const succeededTrace = trace({ status: "succeeded", value: { count: 3 } }, allowedPolicy, {
      before: {
        state: { status: "captured" },
        visual: {
          status: "captured",
          references: [{ kind: "visual-snapshot", id: "visual:before", capturedAt: 101 }],
        },
        errors: [],
        capturedAt: 101,
      },
      after: {
        state: { status: "missing", reason: "collector-not-registered" },
        visual: { status: "failed", references: [] },
        errors: [
          {
            providerId: "visual",
            phase: "after",
            code: "provider-failed",
            message: "Visual evidence unavailable",
          },
        ],
        capturedAt: 104,
      },
    });
    expect(
      isInvokeComponentOperationResult(
        {
          status: "succeeded",
          invocationId: succeededTrace.traceId,
          traceId: succeededTrace.traceId,
          policy: allowedPolicy,
          value: { count: 3 },
          trace: succeededTrace,
        },
        confirmed,
      ),
    ).toBe(true);

    const errorTrace = trace(
      { status: "error", code: "provider-failed", message: "Provider threw" },
      allowedPolicy,
      { traceId: "operation:trace-error" },
    );
    expect(
      isInvokeComponentOperationResult(
        {
          status: "error",
          invocationId: errorTrace.traceId,
          traceId: errorTrace.traceId,
          policy: allowedPolicy,
          error: { code: "provider-failed", message: "Provider threw" },
          trace: errorTrace,
        },
        confirmed,
      ),
    ).toBe(true);
  });

  it("fails closed for dangerous/unclassified policy and contradictory trace claims", () => {
    const impossiblePolicies: OperationPolicyDecision[] = [
      policy("dangerous", "allowed", "confirmed", true),
      policy("unclassified", "allowed", "confirmed", true),
      policy("read", "denied", "confirmation-required", false),
      policy("mutation", "denied", "confirmation-required", true),
      policy("mutation", "denied", "dangerous-denied", false),
      policy("dangerous", "denied", "unclassified-denied", false),
      policy("local-state", "denied", "invalid-request", false),
      policy("unclassified", "denied", "invalid-request", true),
      policy("unclassified", "denied", "invalid-arguments", false),
    ];
    for (const impossiblePolicy of impossiblePolicies) {
      expect(isOperationPolicyDecision(impossiblePolicy)).toBe(false);
    }
    expect(isOperationPolicyDecision(policy("dangerous", "denied", "dangerous-denied", true))).toBe(
      true,
    );
    const dangerousPolicy = policy("dangerous", "denied", "dangerous-denied", true);
    const dangerousTrace = trace(
      {
        status: "rejected",
        category: "policy",
        code: "dangerous-denied",
        message: "Dangerous operations are denied by default",
      },
      dangerousPolicy,
      { traceId: "operation:trace-dangerous" },
    );
    expect(
      isInvokeComponentOperationResult(
        {
          status: "rejected",
          invocationId: dangerousTrace.traceId,
          traceId: dangerousTrace.traceId,
          policy: dangerousPolicy,
          rejection: {
            category: "policy",
            code: "dangerous-denied",
            message: "Dangerous operations are denied by default",
          },
          trace: dangerousTrace,
        },
        confirmed,
      ),
    ).toBe(true);

    const allowedPolicy = policy("mutation", "allowed", "confirmed", true);
    const succeededTrace = trace({ status: "succeeded", value: 3 }, allowedPolicy);
    expect(
      isInvokeComponentOperationResult(
        {
          status: "succeeded",
          invocationId: succeededTrace.traceId,
          traceId: succeededTrace.traceId,
          policy: allowedPolicy,
          value: 4,
          trace: succeededTrace,
        },
        confirmed,
      ),
    ).toBe(false);
    expect(
      isInvokeComponentOperationResult(
        {
          status: "succeeded",
          invocationId: succeededTrace.traceId,
          traceId: succeededTrace.traceId,
          policy: allowedPolicy,
          value: 3,
          trace: { ...succeededTrace, componentId: "component:other" },
        },
        confirmed,
      ),
    ).toBe(false);
    expect(
      isInvokeComponentOperationResult(
        {
          status: "succeeded",
          invocationId: succeededTrace.traceId,
          traceId: succeededTrace.traceId,
          policy: allowedPolicy,
          value: 3,
          trace: { ...succeededTrace, args: [999] },
        },
        confirmed,
      ),
    ).toBe(false);

    const mismatchedTerminalTrace = trace(
      {
        status: "rejected",
        category: "policy",
        code: "confirmation-required",
        message: "Wrong rejection for dangerous policy",
      },
      dangerousPolicy,
    );
    expect(isOperationTrace(mismatchedTerminalTrace)).toBe(false);
    expect(isOperationTrace({ ...succeededTrace, completedAt: 99, durationMs: 0 })).toBe(false);
    expect(isOperationTrace({ ...succeededTrace, durationMs: 4 })).toBe(false);

    const missingProvider: Partial<OperationTrace> = { ...succeededTrace };
    delete missingProvider.providerId;
    expect(isOperationTrace(missingProvider)).toBe(false);
    expect(isOperationTrace({ ...dangerousTrace, before: evidence("before") })).toBe(false);
  });
});

describe("recent operation trace query", () => {
  it("represents empty, filtered, and truncated terminal histories explicitly", () => {
    expect(
      isGetRecentOperationTracesResult(
        {
          status: "empty",
          componentId,
          limit: 2,
          traces: [],
          truncated: false,
        },
        { componentId, limit: 2 },
      ),
    ).toBe(true);

    const allowedPolicy = policy("local-state", "allowed", "allowed-by-default", false);
    const newest = trace({ status: "succeeded", value: 3 }, allowedPolicy, {
      traceId: "operation:trace-new",
      initiator: "ai",
      completedAt: 200,
      startedAt: 190,
      durationMs: 10,
    });
    const older = trace(
      {
        status: "rejected",
        category: "unsupported",
        code: "provider-unsupported",
        message: "Provider unavailable",
      },
      allowedPolicy,
      {
        traceId: "operation:trace-old",
        initiator: "ai",
        completedAt: 150,
        startedAt: 145,
        durationMs: 5,
      },
    );
    expect(
      isGetRecentOperationTracesResult(
        {
          status: "truncated",
          componentId,
          limit: 2,
          traces: [newest, older],
          truncated: true,
        },
        { componentId, limit: 2 },
      ),
    ).toBe(true);
    expect(
      isGetRecentOperationTracesResult(
        {
          status: "found",
          componentId,
          limit: 2,
          traces: [older, { ...newest, traceId: older.traceId }],
          truncated: false,
        },
        { componentId, limit: 2 },
      ),
    ).toBe(false);
  });

  it("bounds trace limits and rejects fabricated or malformed evidence", () => {
    expect(
      validateOperationRequest({
        id: "request-5",
        type: "request",
        method: RPC_METHODS.getRecentOperationTraces,
        sessionId: "session-1",
        params: { limit: MAX_OPERATION_QUERY_LIMIT + 1 },
      }),
    ).toMatchObject({ ok: false, error: { code: "INVALID_PARAMS" } });

    const allowedPolicy = policy("local-state", "allowed", "allowed-by-default", false);
    const validTrace = trace({ status: "succeeded", value: 3 }, allowedPolicy);
    expect(isOperationTrace(validTrace)).toBe(true);
    expect(
      isOperationTrace({
        ...validTrace,
        before: {
          state: { status: "captured", snapshot: { arbitrary: true } },
          visual: { status: "missing", references: [] },
          errors: [],
          capturedAt: 101,
        },
      }),
    ).toBe(false);
    expect(
      isOperationTrace({
        ...validTrace,
        before: {
          state: { status: "captured" },
          visual: {
            status: "captured",
            references: [{ kind: "dom-node", id: "node", capturedAt: 101 }],
          },
          errors: [],
          capturedAt: 101,
        },
      }),
    ).toBe(false);
    expect(
      isOperationTrace({
        ...validTrace,
        before: {
          state: { status: "failed", message: "Collection failed" },
          visual: { status: "failed", references: [] },
          errors: [
            {
              providerId: "visual",
              phase: "after",
              code: "provider-failed",
              message: "Wrong phase",
            },
          ],
          capturedAt: 101,
        },
      }),
    ).toBe(false);
  });
});
