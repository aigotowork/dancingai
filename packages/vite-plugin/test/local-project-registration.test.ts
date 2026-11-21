/** @aiPurpose Bound Node registration retries and prevent stale/private host data from reaching pages. */
import type { IncomingMessage, ServerResponse } from "node:http";
import { afterEach, expect, it, vi } from "vitest";
import {
  createLocalProjectRegistration,
  LOCAL_PROJECT_PATH,
} from "../src/local-project/registration.js";

afterEach(() => vi.useRealTimers());
it("shares one registration, projects safe fields, rejects foreign page access and aborts on close", async () => {
  vi.useFakeTimers();
  const connect = vi.fn(async () => ({
    projectId: "p",
    appName: "App",
    runtimeUrl: "ws://localhost/runtime",
    descriptorPath: "/private/project.json",
  }));
  const registration = createLocalProjectRegistration({
    registration: {
      connect,
      readProject: async () => ({ projectId: "p", appName: "App" }),
    },
  });
  const response = () => ({
    setHeader: vi.fn(),
    writeHead: vi.fn(),
    end: vi.fn(),
    destroyed: false,
  });
  const request = (headers: Record<string, string> = {}) =>
    ({
      url: LOCAL_PROJECT_PATH,
      method: "GET",
      headers: { host: "localhost:1234", ...headers },
      socket: {},
    }) as IncomingMessage;
  try {
    const a = response(),
      b = response(),
      foreign = response();
    registration.middleware(request(), a as unknown as ServerResponse, vi.fn());
    registration.middleware(request(), b as unknown as ServerResponse, vi.fn());
    registration.middleware(
      request({ origin: "https://other.example" }),
      foreign as unknown as ServerResponse,
      vi.fn(),
    );
    await vi.advanceTimersByTimeAsync(0);
    expect(connect).toHaveBeenCalledTimes(1);
    expect(a.end.mock.calls).toEqual(b.end.mock.calls);
    expect(a.end.mock.calls[0]?.[0]).not.toContain("private");
    expect(foreign.writeHead).toHaveBeenCalledWith(403);
  } finally {
    registration.dispose();
  }
  expect(vi.getTimerCount()).toBe(0);
});
it("bounds ignored-abort registration and stops all scheduled retries on disposal", async () => {
  vi.useFakeTimers();
  const signals: AbortSignal[] = [];
  const registration = createLocalProjectRegistration({
    registration: {
      readProject: async () => ({ projectId: "p", appName: "App" }),
      connect: vi.fn((signal: AbortSignal) => {
        signals.push(signal);
        return new Promise<never>(() => {});
      }),
    },
  });
  await vi.advanceTimersByTimeAsync(5_000);
  expect(signals[0]?.aborted).toBe(true);
  registration.dispose();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(signals).toHaveLength(1);
  expect(vi.getTimerCount()).toBe(0);
});

it.each([
  [{ code: "conflict", reason: "removed" }, "removed"],
  [{ code: "conflict" }, "conflict"],
  [{ code: "project-unavailable" }, "project-unavailable"],
  [{ code: "unavailable" }, "unavailable"],
  [{ code: "future-error" }, "unavailable"],
] as const)("preserves a safe original failure during backoff: %j", async (cause, code) => {
  vi.useFakeTimers();
  const connect = vi
    .fn()
    .mockRejectedValue(Object.assign(new Error("private /secret/project.json"), cause));
  const registration = createLocalProjectRegistration({
    registration: { connect, readProject: async () => ({ projectId: "p", appName: "App" }) },
  });
  const read = async () => {
    const response = { setHeader: vi.fn(), writeHead: vi.fn(), end: vi.fn(), destroyed: false };
    registration.middleware(
      {
        url: LOCAL_PROJECT_PATH,
        method: "GET",
        headers: { host: "localhost:1234" },
        socket: {},
      } as IncomingMessage,
      response as unknown as ServerResponse,
      vi.fn(),
    );
    await vi.advanceTimersByTimeAsync(0);
    return response.end.mock.calls[0]?.[0] as string;
  };
  try {
    const first = await read();
    expect(JSON.parse(first)).toMatchObject({ error: { code, nextStep: expect.any(String) } });
    expect(first).not.toMatch(/private|secret|retrying/);
    expect(await read()).toBe(first);
    expect(connect).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(500);
    expect(connect).toHaveBeenCalledTimes(2);
    expect(await read()).toBe(first);
  } finally {
    registration.dispose();
  }
  expect(vi.getTimerCount()).toBe(0);
});
