import {
  AUTHENTICATION_DEADLINE_MS,
  AUTHENTICATION_CLOCK_SKEW_MS,
  type AuthenticateResult,
  CONNECTION_TICKET_TTL_MS,
  type ConnectionTicketResult,
  createSaasError,
  PROTOCOL_VERSION,
  RPC_METHODS,
  type RpcRequest,
  type RuntimeSession,
  rpcSuccess,
} from "@dancingai/inspection-contracts/protocol";
import { ComponentDebugBus } from "@dancingai/inspection/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  connectRuntimeToServer,
  prepareRuntimeWsAuthentication,
  RpcRemoteError,
  type RuntimeWsAuthenticatedBinding,
  type RuntimeWsAuthentication,
  type RuntimeWsClientOptions,
  type RuntimeWsConnection,
  type RuntimeWsLifecycleObservation,
} from "../../src/transport/index.js";
import { MemoryWebSocket } from "./fixtures/memory-websocket.js";

const NOW = 1_000_000;
const BINDING: RuntimeWsAuthenticatedBinding = {
  role: "runtime",
  profile: "durable-v1",
  projectId: "authorized-project",
  reviewSessionId: "durable-review",
  origin: "http://localhost:5178",
};
const SESSION: RuntimeSession = {
  id: "runtime-epoch-1",
  projectId: BINDING.projectId,
  appName: "different-app-name",
  route: "/test",
  url: "http://localhost:5178/test",
  connectedAt: NOW,
};
const connections: RuntimeWsConnection[] = [];

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
afterEach(() => {
  for (const connection of connections.splice(0)) connection.dispose();
  vi.useRealTimers();
});

function ticket(binding: RuntimeWsAuthenticatedBinding = BINDING): ConnectionTicketResult {
  return {
    binding: { ...binding },
    ticket: "one-use-test-ticket-0123456789abcdef",
    issuedAt: NOW,
    expiresAt: NOW + CONNECTION_TICKET_TTL_MS,
  };
}

function createConnection(overrides: Partial<RuntimeWsClientOptions> = {}) {
  const socket = new MemoryWebSocket();
  const bus = new ComponentDebugBus({
    appName: SESSION.appName,
    projectId: BINDING.projectId,
    ...(SESSION.route === undefined ? {} : { route: SESSION.route }),
    ...(SESSION.url === undefined ? {} : { url: SESSION.url }),
  });
  const connection = connectRuntimeToServer({
    url: "ws://localhost:5179/runtime",
    bus,
    authentication: prepareRuntimeWsAuthentication(ticket(), BINDING),
    webSocketFactory: () => socket,
    ...overrides,
  });
  connections.push(connection);
  const readyError = connection.ready.catch((error: unknown) => error);
  return { connection, socket, bus, readyError };
}

function sent(socket: MemoryWebSocket, index: number): RpcRequest {
  return JSON.parse(socket.sent[index] ?? "null") as RpcRequest;
}

function authResult(overrides: Partial<AuthenticateResult> = {}): AuthenticateResult {
  return {
    binding: { ...BINDING },
    authenticatedAt: NOW,
    expiresAt: NOW + 60_000,
    methods: [RPC_METHODS.registerAuthenticatedRuntime],
    ...overrides,
  };
}

async function authenticate(socket: MemoryWebSocket, result: unknown = authResult()) {
  socket.open();
  socket.receive(rpcSuccess(sent(socket, 0).id, result as never));
  await vi.advanceTimersByTimeAsync(0);
}

async function register(socket: MemoryWebSocket, session: RuntimeSession = SESSION) {
  socket.receive(rpcSuccess(sent(socket, 1).id, { binding: BINDING, session } as never));
  await vi.advanceTimersByTimeAsync(0);
}

describe("trusted runtime authentication bootstrap", () => {
  it("snapshots broker input before producer construction and sends auth first", async () => {
    const source = ticket();
    const authentication = prepareRuntimeWsAuthentication(source, BINDING);
    expect(Object.isFrozen(authentication)).toBe(true);
    expect(Object.isFrozen(authentication.binding)).toBe(true);
    expect(Object.isFrozen(authentication.ticket)).toBe(true);
    source.binding.projectId = "tampered";
    source.ticket = "changed";
    const { connection, socket } = createConnection({ authentication });
    const observations: RuntimeWsLifecycleObservation[] = [];
    connection.subscribeLifecycle((value) => observations.push(value));
    connection.sendEvent("drop-before-open");
    socket.open();
    expect(sent(socket, 0)).toEqual({
      id: expect.any(String),
      type: "request",
      method: RPC_METHODS.authenticate,
      params: {
        protocolVersion: PROTOCOL_VERSION,
        role: "runtime",
        profile: "durable-v1",
        ticket: ticket().ticket,
      },
    });
    socket.open();
    expect(socket.sent).toHaveLength(1);
    expect(connection.authenticated).toBeUndefined();
    socket.receive(rpcSuccess(sent(socket, 0).id, authResult() as never));
    await vi.advanceTimersByTimeAsync(0);
    expect(sent(socket, 1).method).toBe(RPC_METHODS.registerAuthenticatedRuntime);
    expect(sent(socket, 1).params).toEqual({
      role: "runtime",
      protocolVersion: PROTOCOL_VERSION,
      appName: SESSION.appName,
      route: SESSION.route,
      url: SESSION.url,
    });
    expect(observations).toEqual([]);
    expect(connection.authenticated).toBeUndefined();
    connection.sendEvent("drop-before-register");
    await register(socket);
    expect(await connection.ready).toEqual(SESSION);
    expect(connection.authenticated?.binding.projectId).not.toBe(SESSION.appName);
    expect(Object.isFrozen(connection.authenticated)).toBe(true);
    expect(Object.isFrozen(connection.authenticated?.binding)).toBe(true);
    expect(observations).toEqual([
      {
        state: "ready",
        sessionId: SESSION.id,
        authenticated: connection.authenticated,
      },
    ]);
    const replay = vi.fn();
    connection.subscribeLifecycle(replay);
    expect(replay).toHaveBeenCalledWith(observations[0]);
    connection.sendEvent("ready-event");
    expect(JSON.parse(socket.sent[2] ?? "null")).toMatchObject({
      type: "event",
      sessionId: SESSION.id,
      event: "ready-event",
    });
  });

  it.each([
    ["foreign project", { ...ticket(), binding: { ...BINDING, projectId: "foreign" } }],
    ["client role", { ...ticket(), binding: { ...BINDING, role: "client" } }],
    ["unknown profile", { ...ticket(), binding: { ...BINDING, profile: "future-v2" } }],
    [
      "missing durable review",
      { ...ticket(), binding: { ...BINDING, reviewSessionId: undefined } },
    ],
    ["foreign review", { ...ticket(), binding: { ...BINDING, reviewSessionId: "foreign" } }],
    ["foreign origin", { ...ticket(), binding: { ...BINDING, origin: "https://foreign.test" } }],
    [
      "future ticket",
      { ...ticket(), issuedAt: NOW + 1, expiresAt: NOW + 1 + CONNECTION_TICKET_TTL_MS },
    ],
    ["expired ticket", { ...ticket(), issuedAt: NOW - CONNECTION_TICKET_TTL_MS, expiresAt: NOW }],
    ["extra authority", { ...ticket(), principal: "operator" }],
  ])("rejects %s before opening any socket", (_label, input) => {
    const factory = vi.fn(() => new MemoryWebSocket());
    expect(() =>
      createConnection({
        authentication: { binding: BINDING, ticket: input } as RuntimeWsAuthentication,
        webSocketFactory: factory,
      }),
    ).toThrow("Invalid or expired runtime authentication bootstrap");
    expect(factory).not.toHaveBeenCalled();
  });

  it("supports explicitly authenticated local profile without a review", async () => {
    const binding: RuntimeWsAuthenticatedBinding = {
      role: "runtime",
      profile: "authenticated-v1",
      projectId: BINDING.projectId,
      origin: BINDING.origin,
    };
    const { connection, socket } = createConnection({
      authentication: prepareRuntimeWsAuthentication(ticket(binding), binding),
    });
    await authenticate(socket, authResult({ binding }));
    socket.receive(rpcSuccess(sent(socket, 1).id, { binding, session: SESSION } as never));
    expect(await connection.ready).toEqual(SESSION);
    expect(connection.authenticated?.binding).toEqual(binding);
  });

  it("rejects invalid metadata before opening a socket", () => {
    const factory = vi.fn(() => new MemoryWebSocket());
    expect(() =>
      createConnection({ registration: { appName: "" }, webSocketFactory: factory }),
    ).toThrow("Invalid authenticated runtime registration metadata");
    expect(factory).not.toHaveBeenCalled();
  });
});

it("accepts bounded future authentication while keeping original expiry and ticket scope", async () => {
  const {connection, socket} = createConnection();
  await authenticate(socket, authResult({authenticatedAt: NOW + AUTHENTICATION_CLOCK_SKEW_MS}));
  await register(socket);
  expect(await connection.ready).toEqual(SESSION);
  expect(connection.authenticated?.authenticatedAt).toBe(NOW + AUTHENTICATION_CLOCK_SKEW_MS);
  expect(connection.authenticated?.expiresAt).toBe(NOW + 60_000);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(connection.authenticated).toBeUndefined();
});

describe("authenticated handshake failure boundary", () => {
  it.each(["connecting", "authenticating", "registering"] as const)(
    "never dispatches pre-ready runtime traffic while %s",
    async (stage) => {
      const { connection, socket, readyError, bus } = createConnection();
      const handler = vi.fn();
      const core = vi.spyOn(bus, "getPageSnapshot");
      connection.registerHandler("mutation", handler);
      if (stage === "authenticating") socket.open();
      if (stage === "registering") await authenticate(socket);
      const sentBefore = socket.sent.length;
      socket.receive({ id: "early", type: "request", method: "mutation" });
      socket.receive({
        id: "early-core",
        type: "request",
        method: RPC_METHODS.getPageSnapshot,
        params: {},
      });
      expect(await readyError).toBeInstanceOf(Error);
      expect(handler).not.toHaveBeenCalled();
      expect(core).not.toHaveBeenCalled();
      expect(socket.sent).toHaveLength(sentBefore);
      expect(socket.closes).toHaveLength(1);
      expect(vi.getTimerCount()).toBe(0);
    },
  );

  it.each([
    ["malformed", "{"],
    ["wrong correlation", rpcSuccess("foreign-request", authResult() as never)],
    ["unsolicited event", { type: "event", event: "early-event" }],
  ])("closes on %s before readiness", async (_label, message) => {
    const { socket, readyError } = createConnection();
    socket.open();
    socket.receive(message);
    expect(await readyError).toBeInstanceOf(Error);
    expect(socket.sent).toHaveLength(1);
    expect(socket.closes).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([
    ["foreign binding", authResult({ binding: { ...BINDING, projectId: "foreign" } })],
    [
      "foreign role",
      authResult({
        binding: {
          role: "client",
          profile: "durable-v1",
          projectId: BINDING.projectId,
          origin: BINDING.origin,
        },
      }),
    ],
    ["missing registration capability", authResult({ methods: [] })],
    ["client capability", authResult({ methods: [RPC_METHODS.createProject] })],
    ["expired connection", authResult({ expiresAt: NOW })],
    ["future authentication", authResult({ authenticatedAt: NOW + AUTHENTICATION_CLOCK_SKEW_MS + 1 })],
    ["stale authentication", authResult({ authenticatedAt: NOW - 1 })],
  ])("rejects authentication result: %s", async (_label, result) => {
    const { socket, readyError, connection } = createConnection();
    await authenticate(socket, result);
    expect(await readyError).toBeInstanceOf(Error);
    expect(connection.authenticated).toBeUndefined();
    expect(socket.sent).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([
    ["project inferred from appName", { ...SESSION, projectId: SESSION.appName }],
    ["foreign appName", { ...SESSION, appName: "foreign" }],
    ["foreign route", { ...SESSION, route: "/foreign" }],
    ["foreign url", { ...SESSION, url: "https://foreign.test" }],
  ])("rejects registration with %s", async (_label, session) => {
    const { socket, readyError, connection } = createConnection();
    await authenticate(socket);
    await register(socket, session);
    expect(await readyError).toBeInstanceOf(Error);
    expect(connection.sessionId).toBeUndefined();
    expect(connection.authenticated).toBeUndefined();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("preserves validated remote auth failure without falling back", async () => {
    const { socket, readyError } = createConnection();
    socket.open();
    const error = createSaasError("unauthenticated");
    socket.receive({ id: sent(socket, 0).id, type: "response", ok: false, error });
    expect(await readyError).toBeInstanceOf(RpcRemoteError);
    expect(await readyError).toMatchObject({ code: error.code, data: error.data });
    expect(socket.sent).toHaveLength(1);
  });

  it.each(["connecting", "authenticating", "registering"] as const)(
    "bounds the %s deadline and ignores late success",
    async (stage) => {
      const { socket, readyError, connection } = createConnection();
      const observations = vi.fn();
      connection.subscribeLifecycle(observations);
      if (stage === "authenticating") socket.open();
      if (stage === "registering") await authenticate(socket);
      const id = sent(socket, socket.sent.length - 1)?.id ?? "never-sent";
      await vi.advanceTimersByTimeAsync(
        stage === "registering" ? 10_000 : AUTHENTICATION_DEADLINE_MS,
      );
      expect(await readyError).toBeInstanceOf(Error);
      socket.receive(rpcSuccess(id, authResult() as never));
      socket.open();
      await vi.advanceTimersByTimeAsync(0);
      expect(observations.mock.calls).toEqual([[{ state: "closed" }]]);
      expect(connection.authenticated).toBeUndefined();
      expect(socket.closes).toHaveLength(1);
      expect(vi.getTimerCount()).toBe(0);
    },
  );

  it("rechecks ticket age and response deadline when browser timers are delayed", async () => {
    const first = createConnection();
    vi.setSystemTime(NOW + CONNECTION_TICKET_TTL_MS);
    first.socket.open();
    expect(await first.readyError).toBeInstanceOf(Error);
    expect(first.socket.sent).toHaveLength(0);
    vi.setSystemTime(NOW);
    const second = createConnection();
    second.socket.open();
    vi.setSystemTime(NOW + AUTHENTICATION_DEADLINE_MS);
    second.socket.receive(rpcSuccess(sent(second.socket, 0).id, authResult() as never));
    expect(await second.readyError).toBeInstanceOf(Error);
    expect(second.socket.sent).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("authenticated epoch cleanup", () => {
  it("replays closed rather than expired authority when timers are suspended", async () => {
    const { connection, socket } = createConnection();
    await authenticate(socket);
    await register(socket);
    vi.setSystemTime(NOW + 60_000);
    const observations = vi.fn();
    connection.subscribeLifecycle(observations);
    expect(observations.mock.calls).toEqual([[{ state: "closed" }]]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("re-arms long connection leases without overflowing browser timers", async () => {
    const { connection, socket } = createConnection();
    const age = 2_147_483_647 + 1_000;
    await authenticate(socket, authResult({ expiresAt: NOW + age }));
    await register(socket);
    await vi.advanceTimersByTimeAsync(2_147_483_647);
    expect(connection.sessionId).toBe(SESSION.id);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(connection.authenticated).toBeUndefined();
    expect(socket.closes).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(["authenticating", "registering"] as const)(
    "disposal while %s prevents late success from reopening the epoch",
    async (stage) => {
      const { connection, socket, readyError } = createConnection();
      if (stage === "registering") await authenticate(socket);
      else socket.open();
      const id = sent(socket, socket.sent.length - 1).id;
      connection.dispose();
      socket.receive(
        rpcSuccess(
          id,
          (stage === "registering"
            ? { binding: BINDING, session: SESSION }
            : authResult()) as never,
        ),
      );
      await vi.advanceTimersByTimeAsync(0);
      expect(await readyError).toBeInstanceOf(Error);
      expect(connection.sessionId).toBeUndefined();
      expect(socket.closes).toHaveLength(1);
      expect(vi.getTimerCount()).toBe(0);
    },
  );

  it("rejects duplicate auth response and mismatched registration binding", async () => {
    const first = createConnection();
    await authenticate(first.socket);
    first.socket.receive(rpcSuccess(sent(first.socket, 0).id, authResult() as never));
    expect(await first.readyError).toBeInstanceOf(Error);
    const second = createConnection();
    await authenticate(second.socket);
    second.socket.receive(
      rpcSuccess(sent(second.socket, 1).id, {
        binding: { ...BINDING, reviewSessionId: "foreign-review" },
        session: SESSION,
      } as never),
    );
    expect(await second.readyError).toBeInstanceOf(Error);
    expect(second.connection.authenticated).toBeUndefined();
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(["expiry", "revoke", "dispose", "send-failure"] as const)(
    "%s aborts active mutation, drains queued work and clears authority before notification",
    async (cause) => {
      const { connection, socket } = createConnection();
      await authenticate(socket);
      await register(socket);
      let resolveMutation: (value: unknown) => void = () => undefined;
      let signal: AbortSignal | undefined;
      const mutation = vi.fn((_params, context) => {
        signal = context.signal;
        return new Promise((resolve) => {
          resolveMutation = resolve;
        });
      });
      const queued = vi.fn();
      connection.registerHandler("mutation", mutation);
      connection.registerHandler("queued", queued);
      socket.receive({ id: "active", type: "request", method: "mutation" });
      socket.receive({ id: "queued", type: "request", method: "queued" });
      await vi.advanceTimersByTimeAsync(0);
      const observations: RuntimeWsLifecycleObservation[] = [];
      const cleanupSnapshots: unknown[] = [];
      connection.subscribeLifecycle((observation) => {
        if (observation.state === "ready") return;
        cleanupSnapshots.push({
          sessionId: connection.sessionId,
          authenticated: connection.authenticated,
          aborted: signal?.aborted,
          timers: vi.getTimerCount(),
        });
        observations.push(observation);
      });
      if (cause === "expiry") {
        vi.setSystemTime(NOW + 60_000);
        connection.sendEvent("expired");
      }
      if (cause === "revoke") socket.serverClose();
      if (cause === "dispose") connection.dispose();
      if (cause === "send-failure") {
        socket.sendError = new Error("fixture send failure");
        connection.sendEvent("fail");
      }
      resolveMutation({ applied: true });
      await vi.advanceTimersByTimeAsync(0);
      expect(mutation).toHaveBeenCalledTimes(1);
      expect(queued).not.toHaveBeenCalled();
      expect(socket.sent).toHaveLength(2);
      expect(observations).toEqual([{ state: cause === "dispose" ? "disposed" : "closed" }]);
      expect(cleanupSnapshots).toEqual([
        {
          sessionId: undefined,
          authenticated: undefined,
          aborted: true,
          timers: 0,
        },
      ]);
      connection.dispose();
      connection.dispose();
      expect(vi.getTimerCount()).toBe(0);
    },
  );

  it("expires connection on its own timer and not on ticket TTL", async () => {
    const { connection, socket } = createConnection();
    await authenticate(socket);
    await register(socket);
    await vi.advanceTimersByTimeAsync(CONNECTION_TICKET_TTL_MS);
    expect(connection.sessionId).toBe(SESSION.id);
    await vi.advanceTimersByTimeAsync(60_000 - CONNECTION_TICKET_TTL_MS);
    expect(connection.sessionId).toBeUndefined();
    expect(socket.closes).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("does not publish ready when connection expires during registration", async () => {
    const { connection, socket, readyError } = createConnection();
    await authenticate(socket, authResult({ expiresAt: NOW + 1 }));
    await vi.advanceTimersByTimeAsync(1);
    await register(socket);
    expect(await readyError).toBeInstanceOf(Error);
    expect(connection.authenticated).toBeUndefined();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("drops delayed Blob parsing and queued payloads after disposal", async () => {
    const { connection, socket, readyError } = createConnection();
    socket.open();
    let resolveText: (text: string) => void = () => undefined;
    const blob = new Blob();
    vi.spyOn(blob, "text").mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveText = resolve;
        }),
    );
    socket.receiveData(blob);
    const handler = vi.fn();
    connection.registerHandler("queued", handler);
    socket.receive({ id: "queued", type: "request", method: "queued" });
    connection.dispose();
    resolveText(JSON.stringify(rpcSuccess(sent(socket, 0).id, authResult() as never)));
    await vi.advanceTimersByTimeAsync(0);
    expect(await readyError).toBeInstanceOf(Error);
    expect(socket.sent).toHaveLength(1);
    expect(handler).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("replacement starts with a new ticket and never replays prior work", async () => {
    const first = createConnection();
    first.socket.open();
    first.connection.dispose();
    const fresh = ticket();
    fresh.ticket = "different-one-use-ticket-0123456789abcdef";
    const second = createConnection({
      authentication: prepareRuntimeWsAuthentication(fresh, BINDING),
    });
    await authenticate(second.socket);
    await register(second.socket, { ...SESSION, id: "runtime-epoch-2" });
    first.socket.receive(rpcSuccess(sent(first.socket, 0).id, authResult() as never));
    expect((await second.connection.ready).id).toBe("runtime-epoch-2");
    expect(sent(second.socket, 0).params).toMatchObject({ ticket: fresh.ticket });
    expect(second.socket.sent).toHaveLength(2);
    expect(first.connection.authenticated).toBeUndefined();
  });
});
