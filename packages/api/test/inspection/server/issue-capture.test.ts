import {RPC_METHODS, type JsonValue, type RpcRequest} from "@dancingai/inspection-contracts/protocol";
import {describe, expect, it, vi} from "vitest";
import {DebugServerRpcError, StorageCoordinator, StorageError, VolatileStorage} from "../../../src/inspection/server/index.js";
import {createIssueRpcApplication, type RuntimeCallPort} from "../../../src/inspection/server/issues/application.js";
import {issueBundle} from "./service-fixtures.js";

const scope = {projectId: "receipt-project", sessionId: "receipt-session"};

async function harness() {
  const backing = new VolatileStorage();
  await backing.open();
  const storage = new StorageCoordinator(backing);
  storage.registerSession(scope.sessionId, scope.projectId);
  const commit = vi.spyOn(storage, "createIssue");
  const app = createIssueRpcApplication({
    sessions: {getProjectId: sessionId => sessionId === scope.sessionId ? scope.projectId : undefined},
    storage, storageMode: "volatile",
  });
  return {app, backing, commit};
}

function command(kind: "create" | "promote") {
  const {issue, events} = issueBundle(scope.projectId, scope.sessionId);
  if (issue.annotation === undefined) throw new Error("Expected original annotation");
  const mutationId = "original-mutation";
  const promotion = {
    requestId: mutationId, origin: "manual" as const, findingId: "original-finding",
    taxonomy: {domain: "general" as const, source: "manual" as const},
    issueType: "manual_review" as const, explicit: true as const, requestedAt: 99,
  };
  const params = kind === "create" ? {
    clientMutationId: mutationId,
    selection: {selectionId: "original-selection", target: issue.target, selectedAt: 99},
    annotation: issue.annotation,
  } : promotion;
  const request: RpcRequest = {
    id: `request-${kind}`, type: "request", sessionId: scope.sessionId,
    method: kind === "create" ? RPC_METHODS.createReviewIssue : RPC_METHODS.promoteIssue,
    params: params as unknown as JsonValue,
  };
  const lifecycle = events.at(-1);
  if (lifecycle === undefined) throw new Error("Expected original lifecycle");
  return {
    request, issue,
    method: kind === "create" ? RPC_METHODS.createReviewIssueCapture : RPC_METHODS.promoteIssueCapture,
    absentResult: kind === "create"
      ? {status: "unavailable", code: "session-unavailable", message: "Original source unavailable", ...scope}
      : {status: "not-found", ...scope, promotion: {...promotion, scope}},
    captured: {
      result: {status: "created" as const, issue, ...(kind === "promote" ? {promotion: {...promotion, scope}} : {})},
      receipt: {clientMutationId: mutationId, events: events.slice(0, -1), lifecycle},
    },
  };
}

describe.each(["create", "promote"] as const)("Server %s requires the producer receipt", kind => {
  it.each(["METHOD_NOT_FOUND", "REQUEST_TIMEOUT", "CONNECTION_CLOSED"] as const)(
    "forwards %s after one capture call without another mutation", async code => {
      const {app, backing, commit} = await harness();
      const {request, method} = command(kind);
      const calls: string[] = [];
      const runtime: RuntimeCallPort = {
        async callRuntime(_sessionId, calledMethod) {
          calls.push(calledMethod);
          throw new DebugServerRpcError({code, message: "Original capture failed"});
        },
      };
      try {
        expect(await app.handle(request, runtime)).toMatchObject({
          id: request.id, ok: false, error: {code, message: "Original capture failed"},
        });
        expect(calls).toEqual([method]);
        expect(commit).not.toHaveBeenCalled();
        expect(await backing.issues.list(scope, {})).toMatchObject({status: "empty"});
      } finally {
        app.clear();
        await backing.dispose();
      }
    },
  );

  it("preserves an explicit absent producer outcome without requiring a mutation receipt", async () => {
    const {app, backing, commit} = await harness();
    const {request, method, absentResult} = command(kind);
    const calls: string[] = [];
    const runtime: RuntimeCallPort = {
      async callRuntime<T>(_sessionId: string, calledMethod: string) {
        calls.push(calledMethod);
        return {result: absentResult} as T;
      },
    };
    try {
      expect(await app.handle(request, runtime)).toMatchObject({ok: true, result: absentResult});
      expect(calls).toEqual([method]);
      expect(commit).not.toHaveBeenCalled();
    } finally {
      app.clear();
      await backing.dispose();
    }
  });

  it.each(["missing", "mutation", "evidence", "lifecycle"] as const)(
    "rejects a %s receipt without retention or recovery calls", async invalid => {
      const {app, backing, commit} = await harness();
      const {request, method, captured} = command(kind);
      const {receipt, ...withoutReceipt} = captured;
      const payload = invalid === "missing" ? withoutReceipt : {
        ...captured,
        receipt: {
          ...receipt,
          ...(invalid === "mutation" ? {clientMutationId: "other-mutation"} : {}),
          ...(invalid === "evidence" ? {events: []} : {}),
          ...(invalid === "lifecycle" ? {lifecycle: {...receipt.lifecycle, correlationId: "other-issue"}} : {}),
        },
      };
      const calls: string[] = [];
      const runtime: RuntimeCallPort = {
        async callRuntime<T>(_sessionId: string, calledMethod: string) {
          calls.push(calledMethod);
          return payload as T;
        },
      };
      try {
        expect(await app.handle(request, runtime)).toMatchObject({ok: false, error: {code: "INTERNAL_ERROR"}});
        expect(calls).toEqual([method]);
        expect(commit).not.toHaveBeenCalled();
        expect(await backing.issues.list(scope, {})).toMatchObject({status: "empty"});
      } finally {
        app.clear();
        await backing.dispose();
      }
    },
  );

  it("retains the producer’s exact facts after an explicit retry of a failed commit", async () => {
    const {app, backing, commit} = await harness();
    const {request, method, captured, issue} = command(kind);
    commit.mockRejectedValueOnce(new StorageError("STORAGE_WRITE_FAILED", "Commit unavailable"));
    const calls: string[] = [];
    const runtime: RuntimeCallPort = {
      async callRuntime<T>(_sessionId: string, calledMethod: string) {
        calls.push(calledMethod);
        return {
          ...captured,
          result: {...captured.result, status: calls.length === 1 ? "created" : "existing"},
        } as T;
      },
    };
    try {
      expect(await app.handle(request, runtime)).toMatchObject({ok: false, error: {code: "INTERNAL_ERROR"}});
      expect(calls).toEqual([method]);
      expect(await backing.issues.trace(scope, {issueId: issue.id})).toMatchObject({status: "not-found"});
      expect(await app.handle({...request, id: "explicit-original-retry"}, runtime)).toMatchObject({
        ok: true, result: {status: "existing", issue},
      });
      expect(calls).toEqual([method, method]);
      expect(commit.mock.calls[1]?.[2]).toEqual([...captured.receipt.events, captured.receipt.lifecycle]);
      const retained = await backing.issues.trace(scope, {issueId: issue.id});
      expect(retained).toMatchObject({status: "found", trace: {issue}});
    } finally {
      app.clear();
      await backing.dispose();
    }
  });
});
