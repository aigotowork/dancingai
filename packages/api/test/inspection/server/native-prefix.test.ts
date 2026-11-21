/** Real durable HTTP/WS boundary; the wire peer supplies fixture bytes, not browser capture evidence. */
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer, request as httpRequest } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  createInspectionPaths, isSaasResponse, PROTOCOL_VERSION, RPC_METHODS,
  type ConnectionTicketResult, type GetIssueScreenshotResult, type SaasBinding,
  type SaasMethod, type SaasRequest, type SaasResult, type SaasResultContext,
} from "@dancingai/inspection-contracts/protocol";
import { expect, it } from "vitest";
import { WebSocket } from "ws";
import {
  createAuthenticatedInspectionBinding, createFilesystemBlobStore,
  createSqliteRepositories, migrateSqliteRepositories,
} from "../../../src/inspection/server/index.js";
import { issueBundle, OPERATOR_SECRET, ORIGIN } from "./service-fixtures.js";

const paths = createInspectionPaths("/team/tools/inspect/");
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

function result<M extends SaasMethod>(value: unknown, request: SaasRequest<M>, context: SaasResultContext): SaasResult<M> {
  expect(value).toMatchObject({id: request.id, type: "response", ok: true});
  if (!isSaasResponse(value, request, context) || !value.ok || value.result === undefined)
    throw new Error("Invalid or unsuccessful native response");
  return value.result;
}

it("keeps durable tickets, both roles, history, images and navigation under the selected native mount", async () => {
  const directory = await mkdtemp(join(tmpdir(), "native-prefix-durable-"));
  const filename = join(directory, "inspection.sqlite");
  await migrateSqliteRepositories({filename});
  const createBinding = () => createAuthenticatedInspectionBinding({
    basePath: paths.basePath, mode: "hosted", profile: "durable-v1",
    foundation: {
      repositories: createSqliteRepositories({filename}), operatorSecret: OPERATOR_SECRET,
      operations: {blobStore: createFilesystemBlobStore({directory: join(directory, "blobs")})},
    },
  });
  let binding = createBinding();
  const sockets: WebSocket[] = [];
  const http = createServer((request, response) => {
    if (!binding.handleRequest(request, response)) {
      response.writeHead(418);
      response.end("host-route");
    }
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
    const wsOrigin = `ws://127.0.0.1:${address.port}`;
    const service = binding.service;
    const operator = service.authenticateOperator(OPERATOR_SECRET);
    const project = await service.projects.create(operator, {name: "Mounted project", allowedOrigins: [ORIGIN], mutationId: "project"});
    const owner = await service.forProject(operator, project.id);
    const credential = await service.auth.createCredential(owner, {principalId: "test-member", preset: "admin", issuanceId: "admin"});
    if (credential.status !== "issued") throw new Error("Expected fresh credential");
    const context = await service.authenticate(credential.token);
    const review = await service.reviews.create(context, {label: "Mounted review", mutationId: "review"});
    const scope = {projectId: project.id};
    let sequence = 0;

    const post = async (path: string, request: SaasRequest) => {
      const response = await fetch(origin + path, {method: "POST", headers: {
        "content-type": "application/json", authorization: `Bearer ${credential.token}`,
      }, body: JSON.stringify(request)});
      expect(response.status).toBe(200);
      return response.json() as Promise<unknown>;
    };
    const issue = async (binding: SaasBinding): Promise<ConnectionTicketResult> => {
      const request = {type: "request", id: `ticket-${++sequence}`, method: RPC_METHODS.issueConnectionTicket, params: binding} as const;
      return result<typeof RPC_METHODS.issueConnectionTicket>(await post(paths.basePath + "api/v1/connection-tickets", request), request, scope);
    };
    const connect = async (role: "runtime" | "client", actualOrigin = ORIGIN) => {
      const socket = new WebSocket(wsOrigin + paths[role], {origin: actualOrigin});
      sockets.push(socket);
      await once(socket, "open");
      return socket;
    };
    const exchange = async (socket: WebSocket, request: SaasRequest) => {
      const response = once(socket, "message");
      socket.send(JSON.stringify(request));
      return JSON.parse(String((await response)[0])) as unknown;
    };
    const authentication = (ticket: ConnectionTicketResult) => ({type: "request", id: `auth-${++sequence}`,
      method: RPC_METHODS.authenticate, params: {protocolVersion: PROTOCOL_VERSION, profile: ticket.binding.profile, role: ticket.binding.role, ticket: ticket.ticket}} as const);

    const runtimeBinding = {profile: "durable-v1", role: "runtime", ...scope, reviewSessionId: review.id, origin: ORIGIN} as const;
    const runtimeTicket = await issue(runtimeBinding);
    const runtime = await connect("runtime");
    const authRuntime = authentication(runtimeTicket);
    expect(result<typeof RPC_METHODS.authenticate>(await exchange(runtime, authRuntime), authRuntime, {...scope, binding: runtimeBinding}).binding).toEqual(runtimeBinding);
    const registration = {type: "request", id: "register", method: RPC_METHODS.registerAuthenticatedRuntime,
      params: {role: "runtime", protocolVersion: PROTOCOL_VERSION, appName: "Mounted page", route: "/document", url: ORIGIN + "/document"}} as const;
    const registered = result<typeof RPC_METHODS.registerAuthenticatedRuntime>(await exchange(runtime, registration), registration, {...scope, binding: runtimeBinding});
    const runtimeSessionId = registered.session.id;
    const clientBinding = {profile: "durable-v1", role: "client", ...scope, origin: ORIGIN} as const;
    const clientTicket = await issue(clientBinding);
    const client = await connect("client");
    const authClient = authentication(clientTicket);
    result<typeof RPC_METHODS.authenticate>(await exchange(client, authClient), authClient, {...scope, binding: clientBinding});
    const discovery = {type: "request", id: "discovery", method: RPC_METHODS.listAuthenticatedSessions, params: {}} as const;
    expect(result<typeof RPC_METHODS.listAuthenticatedSessions>(await exchange(client, discovery), discovery, {...scope, binding: clientBinding}).sessions).toContainEqual(registered);

    // Seed original retained evidence through the existing trusted foundation port.
    const bundle = issueBundle(project.id, runtimeSessionId);
    const referenceId = "original-screenshot";
    bundle.issue.evidence.screenshot = {status: "captured", capturedAt: 99,
      references: [{...scope, sessionId: runtimeSessionId, id: referenceId, kind: "screenshot", capturedAt: 99}],
      partial: false, truncated: false, limitations: []};
    await service.issues.retain(context, {reviewSessionId: review.id, runtimeSessionId}, bundle, "retain-original");
    const image: Extract<GetIssueScreenshotResult, {status: "found"}> = {status: "found", ...scope,
      sessionId: runtimeSessionId, issueId: bundle.issue.id, referenceId, mimeType: "image/png",
      width: 1, height: 1, base64: PNG, capturedAt: 99};
    let captures = 0;
    runtime.on("message", data => {
      const request = JSON.parse(String(data));
      if (request.type !== "request" || request.method !== RPC_METHODS.getIssueScreenshot) return;
      captures++;
      expect(request.sessionId).toBe(runtimeSessionId);
      expect(request.params).toEqual({issueId: bundle.issue.id, referenceId});
      runtime.send(JSON.stringify({id: request.id, type: "response", ok: true, result: image}));
    });
    const locator = {...scope, reviewSessionId: review.id, runtimeSessionId, issueId: bundle.issue.id, referenceId};
    const persist = {type: "request", id: "persist", method: RPC_METHODS.persistIssueScreenshot, params: {...locator, mutationId: "persist-original"}} as const;
    const persisted = result<typeof RPC_METHODS.persistIssueScreenshot>(await post(paths.basePath + "api/v1/issue-assets/persist", persist), persist, scope);
    expect(persisted.status).toBe("stored");
    if (persisted.status !== "stored") throw new Error("Expected stored original image");
    const read = {type: "request", id: "read", method: RPC_METHODS.readIssueAsset, params: {...locator, assetId: persisted.asset.assetId}} as const;
    const assetScope = {...scope, asset: persisted.asset};
    expect(result<typeof RPC_METHODS.readIssueAsset>(await post(paths.basePath + "api/v1/issue-assets/read", read), read, assetScope)).toMatchObject({status: "found", base64: PNG, asset: persisted.asset});
    expect(captures).toBe(1);
    const history = {type: "request", id: "history", method: RPC_METHODS.getReviewIssues, params: {...scope, reviewSessionId: review.id, limit: 25}} as const;
    const historyResult = result<typeof RPC_METHODS.getReviewIssues>(await post(paths.basePath + "api/v1/review-sessions/issues", history), history, scope);
    expect(historyResult.items).toContainEqual(expect.objectContaining({id: bundle.issue.id, scope: {...scope, sessionId: runtimeSessionId}}));
    expect(result<typeof RPC_METHODS.getReviewIssues>(await exchange(client, history), history, {...scope, binding: clientBinding}).items).toEqual(historyResult.items);

    // One-use and exact Origin admission remain independent of the mount.
    for (const [ticket, actualOrigin] of [[clientTicket, ORIGIN], [await issue(clientBinding), "https://foreign.example"]] as const) {
      const denied = await connect("client", actualOrigin);
      const closed = once(denied, "close");
      const request = authentication(ticket);
      const response = await exchange(denied, request);
      expect(isSaasResponse(response, request, {...scope, binding: clientBinding})).toBe(true);
      expect(response).toMatchObject({id: request.id, ok: false});
      await closed;
    }

    const query = "?project=original%2Fscope&issue=original%20issue";
    const redirect = await fetch(origin + paths.devtools + query, {redirect: "manual"});
    expect(redirect.status).toBe(308);
    expect(redirect.headers.get("location")).toBe(paths.devtoolsBase + query);
    expect((await fetch(origin + paths.devtoolsBase)).status).toBe(200);
    expect((await fetch(origin + paths.devtoolsBase + "missing.js")).status).toBe(404);
    // Node's path option preserves aliases that fetch/URL would normalize before sending.
    for (const path of ["/health", "/team/tools/inspect-other/health", "/other/../team/tools/inspect/health", "/other/%2e%2e/team/tools/inspect/health"]) {
      const status = await new Promise<number | undefined>((resolve, reject) => {
        const request = httpRequest(origin, {path}, response => {response.resume(); resolve(response.statusCode);});
        request.on("error", reject);
        request.end();
      });
      expect(status).toBe(418);
    }

    const runtimeClosed = once(runtime, "close"), clientClosed = once(client, "close");
    await binding.close();
    await Promise.all([runtimeClosed, clientClosed]);
    expect(http.listening).toBe(true);
    expect((await fetch(origin + paths.health)).status).toBe(503);
    expect((await fetch(origin + "/host-route")).status).toBe(418);
    binding = createBinding();
    await binding.open();
    const after = result<typeof RPC_METHODS.getReviewIssues>(await post(paths.basePath + "api/v1/review-sessions/issues", history), history, scope);
    expect(after.items).toEqual(historyResult.items);
    expect(result<typeof RPC_METHODS.readIssueAsset>(await post(paths.basePath + "api/v1/issue-assets/read", read), read, assetScope)).toMatchObject({status: "found", base64: PNG, asset: persisted.asset});
    const renewedTicket = await issue(clientBinding);
    expect(renewedTicket.ticket).not.toBe(clientTicket.ticket);
    const renewed = await connect("client"), renewedAuth = authentication(renewedTicket);
    result<typeof RPC_METHODS.authenticate>(await exchange(renewed, renewedAuth), renewedAuth, {...scope, binding: clientBinding});
    expect(result<typeof RPC_METHODS.listAuthenticatedSessions>(await exchange(renewed, discovery), discovery, {...scope, binding: clientBinding}).sessions).toEqual([]);
    expect(captures).toBe(1);
  } finally {
    for (const socket of sockets) socket.terminate();
    await binding.close();
    http.closeAllConnections();
    await new Promise<void>(resolve => http.close(() => resolve()));
    await rm(directory, {recursive: true, force: true});
  }
}, 30_000);
