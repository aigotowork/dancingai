import {
  type CreateReviewIssueParams,
  type JsonValue,
  RPC_METHODS,
  type RpcRequest,
} from "@dancingai/inspection-contracts/protocol";
import { expect, it } from "vitest";
import { createLocalRepositories } from "../../../src/inspection/server/index.js";
import { createIssueRpcApplication, type RuntimeCallPort } from "../../../src/inspection/server/issues/application.js";
import { createLiveStorage } from "../../../src/inspection/server/transport/live-storage.js";
import { issueBundle, setupFoundation } from "./service-fixtures.js";

it("keeps queued and interleaved Issue requests bound to their own authority after rejection", async () => {
  const fixture = await setupFoundation(createLocalRepositories());
  let releaseCapture = () => {};
  const blockedCapture = new Promise<void>((resolve) => {
    releaseCapture = resolve;
  });
  const calls: string[] = [];
  try {
    const viewer = await fixture.app.auth.createCredential(fixture.context, {
      principalId: "viewer",
      preset: "viewer",
      issuanceId: "viewer-credential",
    });
    if (viewer.status !== "issued") throw new Error("Expected a fresh viewer credential");
    const viewerContext = await fixture.app.authenticate(viewer.token);
    const viewerStorage = createLiveStorage(fixture.app, viewerContext);
    const writerStorage = createLiveStorage(fixture.app, fixture.context);
    const parallelBinding = await fixture.app.reviews.bindRuntime(fixture.context, {
      reviewSessionId: fixture.review.id,
    });
    const app = createIssueRpcApplication({
      sessions: { getProjectId: () => fixture.project.id },
      storage: viewerStorage,
      storageMode: "volatile",
    });
    function command(id: string, sessionId: string, blocked = false) {
      const bundle = issueBundle(fixture.project.id, sessionId, id);
      if (!bundle.issue.annotation) throw new Error("Expected a manual Issue annotation");
      if (bundle.issue.target.type === "page") throw new Error("Expected a selectable fixture target");
      const params: CreateReviewIssueParams = {
        clientMutationId: id,
        selection: { selectionId: id, target: bundle.issue.target, selectedAt: 100 },
        annotation: bundle.issue.annotation,
      };
      const request: RpcRequest = {
        id,
        type: "request",
        method: RPC_METHODS.createReviewIssue,
        sessionId,
        params: params as unknown as JsonValue,
      };
      const runtime: RuntimeCallPort = {
        async callRuntime<T>(target: string, method: string) {
          expect(target).toBe(sessionId);
          expect(method).toBe(RPC_METHODS.createReviewIssueCapture);
          calls.push(id);
          if (blocked) await blockedCapture;
          return {
            result: { status: "created", issue: bundle.issue },
            receipt: {
              clientMutationId: id,
              events: bundle.events.slice(0, -1),
              lifecycle: bundle.events.at(-1),
            },
          } as T;
        },
      };
      return { request, runtime };
    }

    const denied = command("denied", fixture.binding.id, true);
    const first = app.handle(denied.request, denied.runtime, viewerStorage);
    await expect.poll(() => calls).toEqual(["denied"]);
    const queued = command("queued", fixture.binding.id);
    const second = app.handle(queued.request, queued.runtime, writerStorage);
    const parallel = command("parallel", parallelBinding.id);
    const independent = await app.handle(parallel.request, parallel.runtime, writerStorage);
    expect(independent).toMatchObject({ ok: true, result: { status: "created" } });
    expect(calls).toEqual(["denied", "parallel"]);

    releaseCapture();
    expect(await first).toMatchObject({ ok: false });
    expect(await second).toMatchObject({ ok: true, result: { status: "created" } });
    expect(calls).toEqual(["denied", "parallel", "queued"]);
    expect(await fixture.app.live.list(fixture.context, fixture.binding.id, {})).toMatchObject({
      issues: [{ id: "queued" }],
    });
    expect(await fixture.app.live.list(fixture.context, parallelBinding.id, {})).toMatchObject({
      issues: [{ id: "parallel" }],
    });
    app.clear();
  } finally {
    releaseCapture();
    await fixture.app.dispose();
  }
});
