/** @aiPurpose Verify acknowledged connection state, immutable project retry and terminal cancellation. */
import { afterEach, expect, it, vi } from "vitest";
import { rpcSuccess } from "@dancingai/inspection-contracts/protocol";
import {
  installDebugTools,
  LocalProjectConnectionError,
  type DebugToolsInstance,
  type LocalProjectStatus,
} from "../../../src/client/index.js";
import { MemoryWebSocket } from "./runtime-ws-wire-harness.js";

let instance: DebugToolsInstance | undefined;
const sockets: Socket[] = [];
class Socket extends MemoryWebSocket {
  constructor(readonly url: string) {
    super();
    sockets.push(this);
  }
  register(id: string) {
    this.open();
    const request = JSON.parse(this.sent[0]!);
    this.receive(
      rpcSuccess(request.id, {
        id,
        projectId: "project",
        appName: "App",
        connectedAt: Date.now(),
      }),
    );
  }
}
afterEach(() => {
  instance?.dispose();
  instance = undefined;
  sockets.length = 0;
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("allows a status listener to dispose without leaving a newly scheduled timer", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("WebSocket", Socket);
  instance = installDebugTools({
    localProject: {
      projectId: "project",
      appName: "App",
      connect: async () => ({
        projectId: "project",
        appName: "App",
        runtimeUrl: "ws://localhost/runtime",
      }),
      onStatus: (state) => {
        if (state.state === "connected") instance?.dispose();
      },
    },
  });
  await vi.advanceTimersByTimeAsync(0);
  sockets[0]!.register("session-disposed");
  await expect(instance.ready).rejects.toThrow(/cancelled/);
  expect(vi.getTimerCount()).toBe(0);
});

it("stays offline until acknowledgment, refreshes endpoint/session after close, and clears retry on disposal", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("WebSocket", Socket);
  const states: LocalProjectStatus[] = [];
  let generation = 1;
  const connect = vi.fn(async () => ({
    projectId: "project",
    appName: "App",
    runtimeUrl: `ws://localhost/instance-${generation}/runtime`,
  }));
  instance = installDebugTools({
    localProject: {
      projectId: "project",
      appName: "App",
      connect,
      onStatus: (state) => states.push(state),
    },
  });
  await vi.advanceTimersByTimeAsync(0);
  expect(sockets).toHaveLength(1);
  expect(states.some((state) => state.state === "connected")).toBe(false);
  sockets[0]!.register("session-first");
  await instance.ready;
  expect(states.at(-1)).toMatchObject({
    state: "connected",
    session: { id: "session-first" },
    components: { status: "disabled" },
  });
  generation = 2;
  sockets[0]!.close();
  expect(states.at(-1)?.state).toBe("offline");
  await vi.advanceTimersByTimeAsync(500);
  expect(sockets).toHaveLength(2);
  expect(sockets[1]!.url).toContain("instance-2");
  sockets[1]!.register("session-second");
  await instance.ready;
  expect(states.at(-1)).toMatchObject({
    state: "connected",
    session: { id: "session-second" },
  });
  instance.dispose();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(connect).toHaveBeenCalledTimes(2);
  expect(vi.getTimerCount()).toBe(0);
});

it("retries registration failures but never opens a socket for a changed project", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("WebSocket", Socket);
  const connect = vi.fn().mockRejectedValueOnce(new Error("Server absent")).mockResolvedValue({
    projectId: "foreign",
    appName: "App",
    runtimeUrl: "ws://localhost/runtime",
  });
  const states: LocalProjectStatus[] = [];
  instance = installDebugTools({
    localProject: {
      projectId: "project",
      appName: "App",
      connect,
      onStatus: (state) => states.push(state),
    },
  });
  await expect(instance.ready).rejects.toThrow("Server absent");
  await vi.advanceTimersByTimeAsync(500);
  await expect(instance.ready).rejects.toThrow("项目身份已变化");
  expect(sockets).toHaveLength(0);
  expect(states.every((state) => state.state !== "connected")).toBe(true);
});

it("does not adopt an ignored-abort discovery result after disposal", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("WebSocket", Socket);
  let finish!: (value: { projectId: string; appName: string; runtimeUrl: string }) => void;
  const connect = vi.fn(
    () =>
      new Promise<{ projectId: string; appName: string; runtimeUrl: string }>((resolve) => {
        finish = resolve;
      }),
  );
  instance = installDebugTools({
    localProject: { projectId: "project", appName: "App", connect },
  });
  await vi.advanceTimersByTimeAsync(0);
  const ready = instance.ready;
  instance.dispose();
  finish({
    projectId: "project",
    appName: "App",
    runtimeUrl: "ws://localhost/runtime",
  });
  await expect(ready).rejects.toThrow(/cancelled/);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(sockets).toHaveLength(0);
  expect(vi.getTimerCount()).toBe(0);
});

it.each(["removed", "conflict", "project-unavailable", "forbidden"] as const)(
  "retains %s through retries and clears it only after a real acknowledgment",
  async (code) => {
    vi.useFakeTimers();
    vi.stubGlobal("WebSocket", Socket);
    const states: LocalProjectStatus[] = [];
    const connect = vi
      .fn()
      .mockRejectedValueOnce(new LocalProjectConnectionError(code))
      .mockResolvedValue({
        projectId: "project",
        appName: "App",
        runtimeUrl: "ws://localhost/runtime",
      });
    instance = installDebugTools({
      localProject: {
        projectId: "project",
        appName: "App",
        connect,
        onStatus: (state) => states.push(state),
      },
    });
    await expect(instance.ready).rejects.toBeInstanceOf(LocalProjectConnectionError);
    expect(states.at(-1)).toMatchObject({ state: "offline", diagnostic: { code } });
    await vi.advanceTimersByTimeAsync(500);
    expect(states.at(-1)).toMatchObject({ state: "connecting", diagnostic: { code } });
    expect(sockets).toHaveLength(1);
    sockets[0]!.register("recovered");
    await instance.ready;
    expect(states.at(-1)).toMatchObject({ state: "connected", session: { id: "recovered" } });
    expect(states.at(-1)).not.toHaveProperty("diagnostic");
    instance.dispose();
    expect(vi.getTimerCount()).toBe(0);
  },
);

it("distinguishes a deadline from a private transport error and fences late completion", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("WebSocket", Socket);
  const states: LocalProjectStatus[] = [];
  const connect = vi
    .fn()
    .mockRejectedValueOnce(new Error("secret /private/project.json"))
    .mockImplementation(() => new Promise(() => {}));
  instance = installDebugTools({
    localProject: {
      projectId: "project",
      appName: "App",
      connect,
      onStatus: (state) => states.push(state),
    },
  });
  await expect(instance.ready).rejects.toThrow("secret");
  expect(states.at(-1)).toMatchObject({ state: "offline", diagnostic: { code: "unavailable" } });
  expect(JSON.stringify(states)).not.toContain("private");
  await vi.advanceTimersByTimeAsync(10_500);
  expect(states.at(-1)).toMatchObject({ state: "offline", diagnostic: { code: "timeout" } });
  expect(sockets).toHaveLength(0);
  instance.dispose();
  expect(vi.getTimerCount()).toBe(0);
});
