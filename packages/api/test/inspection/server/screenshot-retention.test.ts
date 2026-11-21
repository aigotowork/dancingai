/** @aiPurpose Verify atomic original image retention, restart reads and independent partial capture failure. */
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { RPC_METHODS, type JsonValue, type GetIssueScreenshotResult } from "@dancingai/inspection-contracts/protocol";
import { createLocalInspectionBinding, FileStorage, StorageCoordinator } from "../../../src/inspection/server/index.js";
import { createIssueRpcApplication, type RuntimeCallPort } from "../../../src/inspection/server/issues/application.js";
import { issueBundle } from "./service-fixtures.js";
const PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
const scope = { projectId: "screenshot-project", sessionId: "original-session" };
const visibleSampling = {
  kind: "component-viewport-intersection" as const,
  componentRect: { x: -20, y: -30, width: 1100, height: 900 },
  rect: { x: 0, y: 0, width: 974, height: 805 },
  viewport: { width: 974, height: 805, deviceScaleFactor: 2 },
};
for (const mode of ["legacy", "missing", "visible", "composite"] as const)
  it(`persists comment and original screenshot availability (${mode}) after restart without collection`, async () => {
    const missing = mode === "missing";
    const metadata = mode === "visible" ? { sampling: visibleSampling } : mode === "composite"
      ? { sampling: { ...visibleSampling, basis: { kind: "rendered-descendant-dom" as const, rootCount: 2 } } } : {};
    const directory = await mkdtemp(join(tmpdir(), "capture-retention-"));
    const storage = new FileStorage({ directory }),
      coordinator = new StorageCoordinator(storage);
    const binding = createLocalInspectionBinding({ projectId: scope.projectId, storage });
    const app = createIssueRpcApplication({
      sessions: { getProjectId: () => scope.projectId },
      storage: coordinator,
      storageMode: "persistent",
    });
    const { issue, events } = issueBundle(scope.projectId, scope.sessionId);
    issue.evidence.screenshot = {
      status: "captured",
      capturedAt: 99,
      references: [{ ...scope, id: "original-image", kind: "screenshot", capturedAt: 99, ...metadata }],
      partial: false,
      truncated: false,
      limitations: [],
    };
    issue.evidence.state = {
      status: "error",
      code: "collection-failed",
      message: "source-map-not-found",
    };
    const params = {
      clientMutationId: "image-mutation",
      selection: { selectionId: "selection", selectedAt: 99, target: issue.target },
      annotation: issue.annotation,
      includeScreenshot: true,
    };
    const image: GetIssueScreenshotResult = {
      status: "found",
      ...scope,
      issueId: issue.id,
      referenceId: "original-image",
      mimeType: "image/png",
      width: 1,
      height: 1,
      base64: PNG,
      capturedAt: 99,
      ...metadata,
    };
    const calls: string[] = [];
    const runtime: RuntimeCallPort = {
      async callRuntime<T>(_session: string, method: string) {
        calls.push(method);
        if (method === RPC_METHODS.getIssueScreenshot) {
          if (missing) throw new Error("lost artifact");
          return image as T;
        }
        return {
          result: { status: "created", issue },
          receipt: {
            clientMutationId: params.clientMutationId,
            events: events.slice(0, -1),
            lifecycle: events.at(-1),
          },
        } as T;
      },
    };
    try {
      await binding.open();
      coordinator.registerSession(scope.sessionId, scope.projectId);
      const result = await app.handle(
        {
          id: "create",
          type: "request",
          method: RPC_METHODS.createReviewIssue,
          sessionId: scope.sessionId,
          params: params as unknown as JsonValue,
        },
        runtime,
      );
      expect(result).toMatchObject({
        ok: true,
        result: {
          status: "created",
          issue: {
            annotation: issue.annotation,
            evidence: { state: { status: "error" }, screenshot: { status: "captured" } },
          },
        },
      });
      expect(calls).toEqual([RPC_METHODS.createReviewIssueCapture, RPC_METHODS.getIssueScreenshot]);
      await binding.close();
      await binding.open();
      const reader = binding.inspection.createRetainedReader({
        authorityId: "test",
        projectId: scope.projectId,
      });
      const selection = {
        retainedSessionId: scope.sessionId,
        issueId: issue.id,
        expectedRevision: 1,
        referenceId: "original-image",
      };
      expect(binding.inspection.listSessions()).toEqual([]);
      const read = await reader.readScreenshot!(selection);
      expect(read).toEqual(
        missing
          ? {
              status: "unavailable",
              reason: "artifact-unavailable",
              ...scope,
              issueId: issue.id,
              referenceId: "original-image",
            }
          : image,
      );
      expect(await reader.readScreenshot!({ ...selection, expectedRevision: 2 })).toMatchObject({
        status: "conflict",
      });
      expect(
        await reader.readScreenshot!({ ...selection, retainedSessionId: "another-session" }),
      ).toMatchObject({ status: "not-found" });
      expect(
        await reader.readScreenshot!({ ...selection, referenceId: "wrong-reference" }),
      ).toMatchObject({ status: "unavailable" });
      expect(calls).toHaveLength(2);
      if (!missing)
        await expect(
          storage.issues.create(scope, { ...issue, id: "foreign" }, events, [
            { ...image, status: "found" },
          ]),
        ).rejects.toThrow("original Issue");
    } finally {
      await binding.close();
      await rm(directory, { recursive: true, force: true });
    }
  });
