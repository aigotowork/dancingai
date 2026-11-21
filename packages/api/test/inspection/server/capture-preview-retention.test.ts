/** @aiPurpose Verify complete frozen multi-image Issue retention across restart and atomic failure without create replay. */
import { mkdtemp, rm } from "node:fs/promises";
import { once } from "node:events";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { WebSocket } from "ws";
import {
  isAuthenticatedRuntimeSession,
  isRpcRequest,
  isRpcResponse,
  PROTOCOL_VERSION,
  RPC_METHODS,
  type JsonValue,
  type GetIssueScreenshotResult,
  type RpcRequest,
  type RpcResponse,
} from "@dancingai/inspection-contracts/protocol";
import {
  createAuthenticatedInspectionBinding,
  createFilesystemBlobStore,
  createLocalRepositories,
  FileStorage,
  StorageCoordinator,
  StorageError,
  type IssueCreateFailureDiagnostic,
} from "../../../src/inspection/server/index.js";
import { createIssueRpcApplication, type RuntimeCallPort } from "../../../src/inspection/server/issues/application.js";
import { issueBundle, OPERATOR_SECRET, ORIGIN } from "./service-fixtures.js";

const PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
const scope = { projectId: "preview-project", sessionId: "original-session" };

it.each([false, true])(
  "atomically retains three original screenshot roles or refuses missing bytes (missing=%s)",
  async (missing) => {
    const directory = await mkdtemp(join(tmpdir(), "preview-retention-"));
    const storage = new FileStorage({ directory });
    const coordinator = new StorageCoordinator(storage);
    const app = createIssueRpcApplication({
      sessions: { getProjectId: () => scope.projectId },
      storage: coordinator,
      storageMode: "persistent",
    });
    const { issue, events } = issueBundle(scope.projectId, scope.sessionId);
    issue.previewId = "preview-original";
    issue.previewFacts = {
      state: { status: "captured", capturedAt: 90, value: { count: 1 } },
      visual: { status: "unavailable", reason: "source-map-not-found" },
      timeline: { status: "captured", capturedAt: 90, value: [], coverage: { partial: true, truncated: false, limitations: ["timeline-evicted"] } },
    };
    const images: Extract<GetIssueScreenshotResult, { status: "found" }>[] = (
      ["component", "parent", "page"] as const
    ).map((role, i) => ({
      status: "found",
      ...scope,
      issueId: issue.id,
      referenceId: `image-${role}`,
      role,
      ...(role === "parent" ? { sourceComponentId: "component_parent" } : {}),
      mimeType: "image/png",
      width: 1,
      height: 1,
      base64: PNG,
      capturedAt: 90 + i,
    }));
    issue.evidence.screenshot = {
      status: "captured",
      capturedAt: 90,
      references: images.map((image) => ({
        ...scope,
        id: image.referenceId,
        kind: "screenshot",
        capturedAt: image.capturedAt,
        role: image.role!,
        ...(image.sourceComponentId === undefined
          ? {}
          : { sourceComponentId: image.sourceComponentId }),
      })),
      partial: false,
      truncated: false,
      limitations: [],
    };
    const params = {
      clientMutationId: "mutation",
      previewId: issue.previewId,
      selection: { selectionId: "selection", selectedAt: 89, target: issue.target },
      annotation: issue.annotation,
      includeScreenshot: true,
    };
    const calls: string[] = [];
    const runtime: RuntimeCallPort = {
      async callRuntime<T>(_session: string, method: string, value?: unknown) {
        calls.push(method);
        if (method === RPC_METHODS.getIssueScreenshot) {
          const image = images.find(
            (image) => image.referenceId === (value as { referenceId: string }).referenceId,
          )!;
          if (missing && image.role === "parent") throw new Error("lost original parent bytes");
          return image as T;
        }
        if (method !== RPC_METHODS.createReviewIssueCapture)
          throw new Error("Unexpected fallback or recapture");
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
      await storage.open();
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
      expect(result.ok).toBe(!missing);
      expect(
        calls.filter((method) => method === RPC_METHODS.createReviewIssueCapture),
      ).toHaveLength(1);
      const retained = await storage.issues.list(scope, {});
      expect(retained).toMatchObject({ status: missing ? "empty" : "found" });
      await storage.dispose();
      await storage.open();
      if (!missing) {
        expect(await storage.issues.trace(scope, { issueId: issue.id })).toMatchObject({
          status: "found",
          trace: { issue: { previewFacts: issue.previewFacts } },
        });
        for (const image of images)
          expect(
            await storage.issues.readScreenshot!(scope, {
              issueId: issue.id,
              referenceId: image.referenceId,
            }),
          ).toEqual(image);
        expect(calls).toEqual([
          RPC_METHODS.createReviewIssueCapture,
          ...images.map(() => RPC_METHODS.getIssueScreenshot),
        ]);
        const another = { ...issue, id: "another" };
        await expect(
          storage.issues.create(
            scope,
            another,
            events,
            images.slice(0, 2).map((image) => ({ ...image, issueId: another.id })),
          ),
        ).rejects.toThrow("Incomplete original preview");
        await expect(
          storage.issues.create(
            scope,
            { ...issue, id: "wrong-role" },
            events,
            images.map((image) => ({ ...image, issueId: "wrong-role", role: "page" })),
          ),
        ).rejects.toThrow("original Issue");
      } else {
        expect(
          await storage.issues.readScreenshot!(scope, {
            issueId: issue.id,
            referenceId: images[0]!.referenceId,
          }),
        ).toMatchObject({ status: "not-found" });
      }
    } finally {
      await storage.dispose();
      await rm(directory, { recursive: true, force: true });
    }
  },
);

// This wire peer supplies fixture PNGs. It verifies the authenticated create boundary,
// not browser collection; public asset persistence remains a separate operation.
it.each(["complete", "missing-original", "commit-failure"] as const)(
  "authenticated frozen preview preserves its original batch (%s)",
  async (scenario) => {
    const directory = await mkdtemp(join(tmpdir(), "authenticated-preview-"));
    const diagnostics: IssueCreateFailureDiagnostic[] = [];
    const createBinding = () => createAuthenticatedInspectionBinding({
      mode: "authenticated-local",
      profile: "durable-v1",
      foundation: {
        repositories: createLocalRepositories({ directory: join(directory, "repository") }),
        operatorSecret: OPERATOR_SECRET,
        operations: { blobStore: createFilesystemBlobStore({ directory: join(directory, "blobs") }) },
      },
      issueDiagnosticSink(entry) {
        diagnostics.push(entry);
        throw new Error("An observational sink cannot change the original result");
      },
    });
    let binding = createBinding();
    const sockets: WebSocket[] = [];
    const http = createServer((request, response) => {
      if (!binding.handleRequest(request, response)) response.writeHead(404).end();
    });
    http.on("upgrade", (request, socket, head) => {
      if (!binding.handleUpgrade(request, socket, head)) socket.destroy();
    });
    try {
      await binding.open();
      http.listen(0, "127.0.0.1");
      await once(http, "listening");
      const address = http.address();
      if (!address || typeof address === "string") throw new Error("Expected TCP listener");
      const origin = `http://127.0.0.1:${address.port}`;
      const service = binding.service;
      const operator = service.authenticateOperator(OPERATOR_SECRET);
      const project = await service.projects.create(operator, {
        name: "Preview fixture", allowedOrigins: [ORIGIN], mutationId: "fixture-project",
      });
      const owner = await service.forProject(operator, project.id);
      const credential = await service.auth.createCredential(owner, {
        principalId: "fixture-member", preset: "admin", issuanceId: "fixture-admin",
      });
      if (credential.status !== "issued") throw new Error("Expected fresh credential");
      const context = await service.authenticate(credential.token);
      const review = await service.reviews.create(context, {
        label: "Preview fixture", mutationId: "fixture-review",
      });
      const connect = async (role: "runtime" | "client", targetSessionId?: string) => {
        const ticketScope = { origin: ORIGIN, profile: "durable-v1" as const };
        // Runtime joins the Review; Client is scoped through the admitted Runtime target.
        const input = role === "runtime"
          ? { ...ticketScope, role, reviewSessionId: review.id }
          : { ...ticketScope, role, ...(targetSessionId === undefined ? {} : { targetSessionId }) };
        const ticket = await service.auth.issueTicket(context, input);
        expect(ticket.binding).toEqual({ ...input, projectId: project.id });
        const socket = new WebSocket(`ws://127.0.0.1:${address.port}/${role}`, { origin: ORIGIN });
        sockets.push(socket);
        await once(socket, "open");
        const response = await exchangePreview(socket, {
          id: `auth-${role}`, type: "request", method: RPC_METHODS.authenticate,
          params: { protocolVersion: PROTOCOL_VERSION, profile: "durable-v1", role, ticket: ticket.ticket },
        });
        expect(response).toMatchObject({ ok: true });
        return socket;
      };
      const runtime = await connect("runtime");
      const registration = {
        protocolVersion: PROTOCOL_VERSION, role: "runtime" as const,
        appName: "Preview fixture", route: "/", url: ORIGIN + "/",
      };
      const registered = await exchangePreview(runtime, {
        id: "register-preview", type: "request", method: RPC_METHODS.registerAuthenticatedRuntime,
        params: registration,
      });
      if (!registered.ok || !isAuthenticatedRuntimeSession(registered.result, { projectId: project.id }, registration))
        throw new Error("Expected authenticated Runtime registration");
      const sessionId = registered.result.session.id;
      const fixtureScope = { projectId: project.id, sessionId };
      const { issue, events } = issueBundle(project.id, sessionId, "preview-issue");
      issue.previewId = "fixture-preview";
      issue.previewFacts = {
        state: { status: "captured", capturedAt: 90, value: { count: 1 } },
        visual: { status: "unavailable", reason: "source-map-not-found" },
        timeline: { status: "captured", capturedAt: 90, value: [], coverage: { partial: false, truncated: false, limitations: [] } },
      };
      const images: Extract<GetIssueScreenshotResult, { status: "found" }>[] = (
        ["component", "parent", "page"] as const
      ).map((role, index) => ({
        status: "found", ...fixtureScope, issueId: issue.id, referenceId: `preview-${role}`,
        role, mimeType: "image/png", width: 1, height: 1, base64: PNG, capturedAt: 90 + index,
        ...(role === "parent" ? { sourceComponentId: "component_parent" } : {}),
        ...(role === "page" ? {} : {
          sampling: {
            kind: "component-viewport-intersection" as const,
            componentRect: { x: 0, y: 0.125, width: 1, height: 0.5 },
            rect: { x: 0, y: 0.125, width: 1, height: 0.5 },
            viewport: { width: 4, height: 4, deviceScaleFactor: 1 },
          },
        }),
      }));
      issue.evidence.screenshot = {
        status: "captured", capturedAt: 90,
        references: images.map(image => ({
          ...fixtureScope, id: image.referenceId, kind: "screenshot", capturedAt: image.capturedAt,
          role: image.role!,
          ...(image.sourceComponentId === undefined ? {} : { sourceComponentId: image.sourceComponentId }),
          ...(image.sampling === undefined ? {} : { sampling: image.sampling }),
        })),
        partial: false, truncated: false, limitations: [],
      };
      const params = {
        clientMutationId: "fixture-preview-create", previewId: issue.previewId,
        selection: { selectionId: "fixture-selection", selectedAt: 89, target: issue.target },
        annotation: issue.annotation, includeScreenshot: true,
      };
      const calls: string[] = [];
      runtime.on("message", data => {
        const request: unknown = JSON.parse(String(data));
        if (!isRpcRequest(request)) return;
        expect(request.sessionId).toBe(sessionId);
        calls.push(request.method);
        let value: unknown;
        if (request.method === RPC_METHODS.createReviewIssueCapture) {
          expect(request.params).toEqual(params);
          value = {
            result: { status: "created", issue },
            receipt: { clientMutationId: params.clientMutationId, events: events.slice(0, -1), lifecycle: events.at(-1) },
          };
        } else if (request.method === RPC_METHODS.getIssueScreenshot) {
          const image = images.find(image => image.referenceId === (request.params as { referenceId: string }).referenceId);
          if (!image) throw new Error("Unexpected original screenshot selection");
          value = scenario === "missing-original" && image.role === "parent"
            ? { status: "unavailable", reason: "artifact-unavailable", ...fixtureScope, issueId: issue.id, referenceId: image.referenceId }
            : image;
        } else throw new Error(`Unexpected fallback or recapture: ${request.method}`);
        runtime.send(JSON.stringify({ id: request.id, type: "response", ok: true, result: value }));
      });
      const commit = vi.spyOn(service.live, "create");
      if (scenario === "commit-failure")
        commit.mockRejectedValueOnce(new StorageError("STORAGE_WRITE_FAILED", "private storage details"));
      const client = await connect("client", sessionId);
      const created = await exchangePreview(client, {
        id: "fixture-create-request", type: "request", method: RPC_METHODS.createReviewIssue,
        sessionId, params: params as unknown as JsonValue,
      });
      expect(calls.filter(method => method === RPC_METHODS.createReviewIssueCapture)).toHaveLength(1);
      expect(calls).toEqual([
        RPC_METHODS.createReviewIssueCapture,
        ...images.slice(0, scenario === "missing-original" ? 2 : 3).map(() => RPC_METHODS.getIssueScreenshot),
      ]);
      expect(commit).toHaveBeenCalledTimes(scenario === "missing-original" ? 0 : 1);
      if (scenario !== "missing-original")
        expect(commit).toHaveBeenCalledWith(expect.anything(), sessionId, { issue, events, screenshots: images });
      const history = await service.issues.listHistory(context, review.id);
      if (scenario !== "complete") {
        expect(created).toMatchObject({ ok: false, error: { code: scenario === "commit-failure" ? "INTERNAL_ERROR" : "INVALID_PARAMS" } });
        expect(history.records).toEqual([]);
        expect((await service.issues.recentHistory(context, review.id)).records).toEqual([]);
        if (scenario === "commit-failure") {
          expect(diagnostics).toHaveLength(1);
          expect(diagnostics[0]).toMatchObject({
            requestId: "fixture-create-request", clientMutationId: params.clientMutationId,
            sessionId, storageMode: "persistent", stage: "storage-commit",
            cause: "storage-write", storageCode: "STORAGE_WRITE_FAILED",
          });
          expect(JSON.stringify(diagnostics)).not.toContain("private storage details");
          expect(created).toMatchObject({ error: { message: "Issue storage operation failed" } });
        } else expect(diagnostics).toEqual([]);
        return;
      }
      expect(created).toMatchObject({ ok: true, result: { status: "created", issue } });
      expect(history.records).toEqual([issue]);
      expect(diagnostics).toEqual([]);
      const post = async (path: string, request: RpcRequest) => {
        const response = await fetch(origin + path, {
          method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${credential.token}` },
          body: JSON.stringify(request),
        });
        expect(response.status).toBe(200);
        const value: unknown = await response.json();
        if (!isRpcResponse(value) || !value.ok) throw new Error("Expected successful asset response");
        return value.result as { status: string; asset: { assetId: string }; base64?: string };
      };
      const reads: RpcRequest[] = [];
      for (const image of images) {
        const locator = { projectId: project.id, reviewSessionId: review.id, runtimeSessionId: sessionId, issueId: issue.id, referenceId: image.referenceId };
        expect(await service.assets.find(context, locator)).toBeUndefined();
        const stored = await post("/api/v1/issue-assets/persist", {
          id: `persist-${image.role}`, type: "request", method: RPC_METHODS.persistIssueScreenshot,
          params: { ...locator, mutationId: `fixture-asset-${image.role}` },
        });
        expect(stored.status).toBe("stored");
        reads.push({ id: `read-${image.role}`, type: "request", method: RPC_METHODS.readIssueAsset, params: { ...locator, assetId: stored.asset.assetId } });
      }
      const callsBeforeClose = [...calls];
      await binding.close();
      expect(http.listening).toBe(true);
      binding = createBinding();
      await binding.open();
      for (const request of reads)
        expect(await post("/api/v1/issue-assets/read", request)).toMatchObject({ status: "found", base64: PNG });
      const recoveredContext = await binding.service.authenticate(credential.token);
      expect((await binding.service.issues.listHistory(recoveredContext, review.id)).records).toEqual([issue]);
      expect(calls).toEqual(callsBeforeClose);
      expect(calls.filter(method => method === RPC_METHODS.createReviewIssueCapture)).toHaveLength(1);
    } finally {
      for (const socket of sockets) socket.terminate();
      await binding.close();
      http.closeAllConnections();
      if (http.listening) await new Promise<void>(resolve => http.close(() => resolve()));
      await rm(directory, { recursive: true, force: true });
    }
  },
  20_000,
);

async function exchangePreview(socket: WebSocket, request: RpcRequest): Promise<RpcResponse<unknown>> {
  const response = once(socket, "message");
  socket.send(JSON.stringify(request));
  const value: unknown = JSON.parse(String((await response)[0]));
  if (!isRpcResponse(value) || value.id !== request.id) throw new Error("Unexpected response correlation");
  return value;
}
