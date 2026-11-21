import {
  type CreateReviewIssueParams,
  type CreateReviewIssueResult,
  type IssueRecord,
  type IssueCaptureReceipt,
  type JsonValue,
  RPC_METHODS,
  type RpcRequest,
  type TimelineEvent,
} from "@dancingai/inspection-contracts/protocol";
import { describe, expect, it } from "vitest";
import {
  type IssueStore,
  type ServerStorage,
  StorageCoordinator,
  StorageError,
  type StorageScope,
  VolatileStorage,
} from "../../../src/inspection/server/index.js";
import { createIssueRpcApplication, type RuntimeCallPort } from "../../../src/inspection/server/issues/application.js";
import {
  createIssueCreateDiagnosticError,
  type IssueCreateFailureDiagnostic,
} from "../../../src/inspection/server/issues/diagnostics.js";

const scope: StorageScope = { projectId: "project-a", sessionId: "session-a" };

describe("Server Issue-create diagnostics", () => {
  it.each([
    {
      name: "runtime capture invalid result",
      captureResult: () => ({result: {status: "created"}}),
      stage: "runtime-create-result",
      cause: "invalid-result",
    },
    {
      name: "runtime capture missing receipt",
      captureResult: (issue: IssueRecord) => ({result: {status: "created", issue}}),
      stage: "runtime-create-result",
      cause: "invalid-result",
    },
    {
      name: "runtime receipt mutation mismatch",
      receipt: {clientMutationId: "different-mutation"},
      stage: "runtime-create-result",
      cause: "invalid-result",
    },
    {
      name: "runtime receipt unresolved evidence",
      receipt: {events: []},
      withTrace: true,
      stage: "runtime-create-result",
      cause: "invalid-result",
    },
    {
      name: "runtime receipt lifecycle identity mismatch",
      receipt: {lifecycle: {...lifecycleEvent("lifecycle-conflict"), correlationId: "other-issue"}},
      stage: "runtime-create-result",
      cause: "invalid-result",
    },
    {
      name: "storage commit parse failure",
      createError: new StorageError("STORAGE_CORRUPT", "raw parse details"),
      stage: "storage-commit",
      cause: "storage-parse",
      storageCode: "STORAGE_CORRUPT",
    },
    {
      name: "storage commit write failure",
      createError: new StorageError("STORAGE_WRITE_FAILED", "raw write details"),
      stage: "storage-commit",
      cause: "storage-write",
      storageCode: "STORAGE_WRITE_FAILED",
    },
    {
      name: "storage commit rename failure",
      createError: new StorageError("STORAGE_RENAME_FAILED", "raw rename details"),
      stage: "storage-commit",
      cause: "storage-rename",
      storageCode: "STORAGE_RENAME_FAILED",
    },
    {
      name: "stored result validation failure",
      storedResult: (issue: IssueRecord) => ({status: "created", issue: {...issue, annotation: {content: "different annotation", severity: "bug"}}}),
      stage: "stored-result-validation",
      cause: "invalid-result",
    },
    {
      name: "unexpected typed failure",
      createError: createIssueCreateDiagnosticError("unexpected", "unexpected"),
      stage: "unexpected",
      cause: "unexpected",
    },
  ])("emits exactly one safe record for $name", async (scenario) => {
    const diagnostics: IssueCreateFailureDiagnostic[] = [];
    const backing = new VolatileStorage();
    await backing.open();
    const issue = makeIssue(scenario.withTrace === true);
    const storage = createStorage(backing, scenario);
    const coordinator = new StorageCoordinator(storage);
    coordinator.registerSession(scope.sessionId, scope.projectId);
    const app = createIssueRpcApplication({
      sessions: {
        getProjectId: (sessionId) => (sessionId === scope.sessionId ? scope.projectId : undefined),
      },
      storage: coordinator,
      storageMode: "volatile",
      issueDiagnosticSink(diagnostic) {
        diagnostics.push(diagnostic);
      },
    });
    const params = makeParams();
    const request: RpcRequest = {
      id: "request-diagnostic-1",
      type: "request",
      method: RPC_METHODS.createReviewIssue,
      sessionId: scope.sessionId,
      params: params as unknown as JsonValue,
    };

    try {
      const runtime = createRuntime(scenario, issue);
      const response = await app.handle(request, runtime);
      expect(runtime.methods).toEqual([RPC_METHODS.createReviewIssueCapture]);
      expect(response).toEqual({
        id: request.id,
        type: "response",
        ok: false,
        error: { code: "INTERNAL_ERROR", message: "Issue storage operation failed" },
      });
      expect(diagnostics).toHaveLength(1);
      expect(diagnostics[0]).toMatchObject({
        kind: "issue-create-failure",
        requestId: request.id,
        clientMutationId: params.clientMutationId,
        sessionId: scope.sessionId,
        storageMode: "volatile",
        stage: scenario.stage,
        cause: scenario.cause,
        ...(scenario.storageCode === undefined ? {} : { storageCode: scenario.storageCode }),
      });
      expect(JSON.stringify(diagnostics[0])).not.toContain("raw");
      expect(JSON.stringify(diagnostics[0])).not.toContain("annotation secret");
      expect(diagnostics[0]?.componentId).toBe("component:button");
    } finally {
      await backing.dispose();
    }
  });

  it("does not diagnose validation, missing sessions, or forwarded runtime failures", async () => {
    const diagnostics: IssueCreateFailureDiagnostic[] = [];
    const backing = new VolatileStorage();
    await backing.open();
    const coordinator = new StorageCoordinator(backing);
    coordinator.registerSession(scope.sessionId, scope.projectId);
    const app = createIssueRpcApplication({
      sessions: {
        getProjectId: (sessionId) => (sessionId === scope.sessionId ? scope.projectId : undefined),
      },
      storage: coordinator,
      storageMode: "volatile",
      issueDiagnosticSink: (diagnostic) => diagnostics.push(diagnostic),
    });
    const invalid = await app.handle(
      {
        id: "invalid-request",
        type: "request",
        method: RPC_METHODS.createReviewIssue,
        sessionId: scope.sessionId,
        params: {},
      },
      throwingRuntime(),
    );
    const missingSession = await app.handle(
      {
        id: "missing-session",
        type: "request",
        method: RPC_METHODS.createReviewIssue,
        sessionId: "session-missing",
        params: makeParams() as unknown as JsonValue,
      },
      throwingRuntime(),
    );
    const forwarded = await app.handle(
      {
        id: "forwarded-runtime",
        type: "request",
        method: RPC_METHODS.createReviewIssue,
        sessionId: scope.sessionId,
        params: makeParams() as unknown as JsonValue,
      },
      {
        async callRuntime(_sessionId: string, _method: string, _params?: unknown) {
          const error = new Error("raw runtime exception");
          error.name = "DebugServerRpcError";
          Object.assign(error, { code: "REQUEST_TIMEOUT" });
          throw error;
        },
      },
    );
    expect(invalid).toMatchObject({ ok: false, error: { code: "INVALID_PARAMS" } });
    expect(missingSession).toMatchObject({ ok: false, error: { code: "SESSION_NOT_FOUND" } });
    expect(forwarded).toMatchObject({ ok: false, error: { code: "REQUEST_TIMEOUT" } });
    expect(diagnostics).toEqual([]);
    await backing.dispose();
  });
});

interface Scenario {
  captureResult?: (issue: IssueRecord) => unknown;
  receipt?: Partial<IssueCaptureReceipt>;
  withTrace?: boolean;
  createError?: unknown;
  storedResult?: (issue: IssueRecord) => unknown;
  stage: string;
  cause: string;
  storageCode?: string;
}

function createRuntime(
  scenario: Scenario,
  issue: IssueRecord,
): RuntimeCallPort & { methods: string[] } {
  const methods: string[] = [];
  return {
    methods,
    async callRuntime<T>(_sessionId: string, method: string, _params?: unknown) {
      methods.push(method);
      if (method !== RPC_METHODS.createReviewIssueCapture)
        throw new Error(`unexpected runtime method: ${method}`);
      return (scenario.captureResult?.(issue) ?? {
        result: {status: "created", issue},
        receipt: {
          clientMutationId: makeParams().clientMutationId,
          events: issue.evidence.timeline.status === "captured" ? [evidenceEvent()] : [],
          lifecycle: lifecycleEvent("lifecycle-commit"),
          ...scenario.receipt,
        },
      }) as T;
    },
  };
}

function createStorage(backing: VolatileStorage, scenario: Scenario): ServerStorage {
  const issues: IssueStore = {
    create: async (requestedScope, issue, events) => {
      if (scenario.createError !== undefined) throw scenario.createError;
      if (scenario.storedResult !== undefined)
        return scenario.storedResult(issue) as CreateReviewIssueResult;
      return backing.issues.create(requestedScope, issue, events);
    },
    list: (requestedScope, params) => backing.issues.list(requestedScope, params),
    trace: (requestedScope, params) => backing.issues.trace(requestedScope, params),
    resolve: (requestedScope, params) => backing.issues.resolve(requestedScope, params),
  };
  return {
    mode: "volatile",
    issues,
    timeline: backing.timeline,
    open: () => backing.open(),
    dispose: () => backing.dispose(),
    hasScope: (requestedScope) => backing.hasScope(requestedScope),
    listScopes: (projectId, options) => backing.listScopes(projectId, options),
  };
}

function makeParams(): CreateReviewIssueParams {
  return {
    clientMutationId: "mutation-diagnostic-1",
    selection: {
      selectionId: "selection-diagnostic-1",
      target: { type: "component", componentId: "component:button" },
      selectedAt: 10,
    },
    annotation: { content: "annotation secret", severity: "bug" },
  };
}

function makeIssue(withTrace: boolean): IssueRecord {
  const params = makeParams();
  return {
    id: "issue-a",
    revision: 1,
    scope,
    type: "manual_review",
    target: params.selection.target,
    component: { id: "component:button", displayName: "Button" },
    annotation: params.annotation,
    evidence: {
      state: { status: "not-requested" },
      visual: { status: "not-requested" },
      screenshot: { status: "not-requested" },
      operation: { status: "not-requested" },
      browser: { status: "not-requested" },
      anomaly: { status: "not-requested" },
      diff: { status: "not-requested" },
      timeline: withTrace
        ? {
            status: "captured",
            capturedAt: 10,
            references: [{ id: "timeline-reference", type: "interaction", occurredAt: 10 }],
            partial: false,
            truncated: false,
            limitations: [],
          }
        : { status: "not-requested" },
      limitations: [],
    },
    resolution: { status: "open" },
    createdAt: 10,
  };
}

function evidenceEvent(): TimelineEvent {
  return {id: "timeline-reference", ...scope, type: "interaction", occurredAt: 10, summary: "Original interaction", evidence: []};
}

function lifecycleEvent(id: string): TimelineEvent {
  return {
    id,
    ...scope,
    type: "issue_created",
    occurredAt: 10,
    componentId: "component:button",
    correlationId: "issue-a",
    summary: "Issue created",
    evidence: [],
  };
}

function throwingRuntime(): RuntimeCallPort {
  return {
    async callRuntime() {
      throw new Error("runtime should not be called");
    },
  };
}
