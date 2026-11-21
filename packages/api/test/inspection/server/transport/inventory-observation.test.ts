/** Authenticated read classification only; the Runtime is a labelled wire peer. */
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  isAuthenticatedRuntimeSession,
  PROTOCOL_VERSION,
  RPC_METHODS,
  type RpcRequest,
  type RpcResponse,
} from "@dancingai/inspection-contracts/protocol";
import { expect, it } from "vitest";
import { WebSocket } from "ws";
import { createAuthenticatedInspectionBinding, createLocalRepositories } from "../../../../src/inspection/server/index.js";
import { OPERATOR_SECRET, ORIGIN } from "../service-fixtures.js";

it("keeps optional inventory observation under inspect without granting operate or another target", async () => {
  const directory = await mkdtemp(join(tmpdir(), "inventory-observation-auth-"));
  const binding = createAuthenticatedInspectionBinding({
    mode: "authenticated-local",
    profile: "durable-v1",
    foundation: {
      operatorSecret: OPERATOR_SECRET,
      repositories: createLocalRepositories({ directory }),
    },
  });
  const sockets: WebSocket[] = [];
  const http = createServer((request, response) => {
    if (!binding.handleRequest(request, response)) response.writeHead(404).end();
  });
  http.on("upgrade", (request, socket, head) => {
    if (!binding.handleUpgrade(request, socket, head)) socket.destroy();
  });
  async function exchange(socket: WebSocket, request: RpcRequest): Promise<RpcResponse> {
    const reply = once(socket, "message");
    socket.send(JSON.stringify(request));
    return JSON.parse(String((await reply)[0])) as RpcResponse;
  }
  try {
    await binding.open();
    http.listen(0, "127.0.0.1");
    await once(http, "listening");
    const address = http.address();
    if (!address || typeof address === "string") throw new Error("Expected TCP listener");
    const wsOrigin = `ws://127.0.0.1:${address.port}`;
    const service = binding.service,
      operator = service.authenticateOperator(OPERATOR_SECRET);
    const project = await service.projects.create(operator, {
      name: "Observation permissions",
      mutationId: "project",
      allowedOrigins: [ORIGIN],
    });
    const owner = await service.forProject(operator, project.id);
    const admin = await service.auth.createCredential(owner, {
      principalId: "admin",
      preset: "admin",
      issuanceId: "admin",
    });
    const viewer = await service.auth.createCredential(owner, {
      principalId: "viewer",
      preset: "viewer",
      issuanceId: "viewer",
    });
    if (admin.status !== "issued" || viewer.status !== "issued")
      throw new Error("Expected fresh credentials");
    const adminContext = await service.authenticate(admin.token),
      viewerContext = await service.authenticate(viewer.token);
    const review = await service.reviews.create(adminContext, {
      label: "Isolated observation",
      mutationId: "review",
    });
    async function connect(role: "runtime" | "client", targetSessionId?: string) {
      const ticket = await service.auth.issueTicket(
        role === "runtime" ? adminContext : viewerContext,
        role === "runtime"
          ? { role, profile: "durable-v1", origin: ORIGIN, reviewSessionId: review.id }
          : {
              role,
              profile: "durable-v1",
              origin: ORIGIN,
              ...(targetSessionId === undefined ? {} : { targetSessionId }),
            },
      );
      const socket = new WebSocket(`${wsOrigin}/${role}`, { origin: ORIGIN });
      sockets.push(socket);
      await once(socket, "open");
      expect(
        await exchange(socket, {
          id: `auth-${role}`,
          type: "request",
          method: RPC_METHODS.authenticate,
          params: {
            protocolVersion: PROTOCOL_VERSION,
            profile: "durable-v1",
            role,
            ticket: ticket.ticket,
          },
        }),
      ).toMatchObject({ ok: true });
      return socket;
    }
    const runtime = await connect("runtime");
    const registration = {
      protocolVersion: PROTOCOL_VERSION,
      role: "runtime" as const,
      appName: "Wire peer: observation auth classification",
    };
    const registered = await exchange(runtime, {
      id: "registration",
      type: "request",
      method: RPC_METHODS.registerAuthenticatedRuntime,
      params: registration,
    });
    if (
      !registered.ok ||
      !isAuthenticatedRuntimeSession(registered.result, { projectId: project.id }, registration)
    )
      throw new Error("Expected registered Runtime");
    const sessionId = registered.result.session.id,
      forwarded: RpcRequest[] = [];
    runtime.on("message", (data) => {
      const request = JSON.parse(String(data)) as RpcRequest;
      if (request.type !== "request") return;
      forwarded.push(request);
      runtime.send(
        JSON.stringify({
          id: request.id,
          type: "response",
          ok: true,
          result: {
            semantics: "association-before-geometry/v1",
            observationId: "observation",
            inventory: { kind: "inventory", components: [], boxes: [], truncated: false },
            observation: { startedAt: 1, durationMs: 0, groups: [] },
            geometry: { outcomes: [] },
            coverage: {
              initialComponentCount: 0,
              graphTruncated: false,
              targetLimitReached: false,
              unobservedComponents: 0,
              incompleteGroups: 0,
            },
          },
        }),
      );
    });
    const client = await connect("client", sessionId);
    const request: RpcRequest = {
      id: "observation-request",
      type: "request",
      method: RPC_METHODS.getComponentInventoryObservation,
      sessionId,
      params: { observationId: "observation" },
    };
    expect(await exchange(client, request)).toMatchObject({
      id: request.id,
      ok: true,
      result: { observationId: "observation" },
    });
    expect(forwarded).toHaveLength(1);
    expect(forwarded[0]).toMatchObject({
      method: request.method,
      sessionId,
      params: request.params,
    });
    expect(
      await exchange(client, { ...request, id: "denied-effect", method: "custom.effect" }),
    ).toMatchObject({
      id: "denied-effect",
      ok: false,
      error: { code: "AUTHORIZATION_DENIED" },
    });
    expect(
      await exchange(client, { ...request, id: "denied-target", sessionId: "unadmitted-target" }),
    ).toMatchObject({
      id: "denied-target",
      ok: false,
      error: { code: "SCOPED_RESOURCE_NOT_FOUND" },
    });
    expect(forwarded).toHaveLength(1);
  } finally {
    for (const socket of sockets) socket.terminate();
    await binding.close();
    http.closeAllConnections();
    await new Promise<void>((resolve) => http.close(() => resolve()));
    await rm(directory, { recursive: true, force: true });
  }
}, 20_000);
