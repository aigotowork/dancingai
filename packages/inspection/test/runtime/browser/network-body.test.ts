/** @aiPurpose Check body content, independent stream lifetime, transport bounds and unchanged application effects. */

import type { NetworkRecord } from "@dancingai/inspection-contracts/values";
import { expect, it } from "vitest";
import { type BrowserGlobal, createNetworkRecorder } from "../../../src/runtime/browser/index.js";
import { BodySampler } from "../../../src/runtime/browser/network/BodySampler.js";
import { fitInlineRecord } from "../../../src/runtime/browser/network/inline-record.js";

it("preserves original fetch Promise/Response and business body/value fields in frozen completion", async () => {
  const original = new Response('{"body":{"value":"business secret=kept"}}', {
    headers: { "content-type": "application/json" },
  });
  const promise = Promise.resolve(original);
  const global: BrowserGlobal = Object.assign(new EventTarget(), { fetch: () => promise });
  const records: NetworkRecord[] = [];
  const timeline: unknown[] = [];
  const recorder = createNetworkRecorder({
    realm: { global: global as BrowserGlobal },
    networkCapture: { request: true, response: true },
    networkSink: { emit: (r) => records.push(r) },
    timelineSink: { emit: (r) => timeline.push(r.payload) },
  });
  recorder.install();
  try {
    expect(global.fetch?.("/api", { method: "POST", body: '{"value":42}' })).toBe(promise);
    expect(await promise).toBe(original);
    expect(await original.json()).toEqual({ body: { value: "business secret=kept" } });
    await expect.poll(() => records.length).toBe(2);
    expect(records[0]?.bodyCapture?.response.state).toBe("pending");
    expect(records[1]?.bodyCapture?.response.text).toBe(
      '{"body":{"value":"business secret=kept"}}',
    );
    expect(records[1]?.bodyCapture?.request.text).toBe('{"value":42}');
    expect(records[1]?.bodyCapture?.requestId).toBe(records[0]?.id);
    expect(records[1]?.id).not.toBe(records[0]?.id);
    expect(timeline[1]).toEqual(records[1]);
    expect(Object.isFrozen(records[1]?.bodyCapture?.response)).toBe(true);
  } finally {
    recorder.dispose();
  }
});

it("bounds a never-ending clone branch, without cancelling the business stream", async () => {
  let originalCancelled = false;
  const original = new Response(
    new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(new TextEncoder().encode("business"));
      },
      cancel() {
        originalCancelled = true;
      },
    }),
  );
  const sampler = new BodySampler({ response: true, timeoutMs: 10 }, Date.now);
  const sample = sampler.fetch(original, "/", "GET");
  const result = await sample.done;
  expect(result).toMatchObject({ state: "truncated", reason: "deadline", text: "business" });
  expect(originalCancelled).toBe(false);
  if (!original.body) throw Error("expected body");
  const reader = original.body.getReader();
  expect(new TextDecoder().decode((await reader.read()).value)).toBe("business");
  await reader.cancel();
  sampler.dispose();
});

it("distinguishes disabled, empty, scope, byte, total and concurrent budgets", async () => {
  const sampler = new BodySampler(
    { request: true, response: true, maxBodyBytes: 5, maxTotalBytes: 8, methods: ["POST"] },
    Date.now,
  );
  expect(sampler.request("secret", "/", "GET").current).toMatchObject({
    state: "disabled",
    reason: "outside-scope",
  });
  expect(sampler.request("", "/", "POST").current).toMatchObject({ state: "empty", totalBytes: 0 });
  expect(sampler.request("你好世界", "/", "POST").current).toMatchObject({
    state: "truncated",
    text: "你",
    capturedBytes: 3,
  });
  expect(sampler.request("12345", "/", "POST").current.state).toBe("complete");
  expect(sampler.request("x", "/", "POST").current.reason).toBe("total-byte-budget");
  expect(
    new BodySampler(undefined, Date.now).fetch(new Response("private"), "/", "GET").current.state,
  ).toBe("disabled");
  const concurrent = new BodySampler(
    { response: true, maxConcurrentReads: 1, timeoutMs: 10 },
    Date.now,
  );
  const stream = new Response(new ReadableStream());
  const first = concurrent.fetch(stream, "/", "GET");
  expect(concurrent.fetch(new Response("second"), "/", "GET").current.reason).toBe(
    "concurrency-budget",
  );
  expect((await first.done)?.reason).toBe("deadline");
  void stream.body?.cancel();
  concurrent.dispose();
});

it("reports failed streams/unsupported/consumed data and cancels pending samples on disposal", async () => {
  const sampler = new BodySampler({ response: true, request: true }, Date.now);
  expect(sampler.request(new ReadableStream(), "/", "POST").current.state).toBe("unavailable");
  const failed = new Response(
    new ReadableStream({
      start(c) {
        c.error(new Error("source failed"));
      },
    }),
  );
  expect((await sampler.fetch(failed, "/", "GET").done)?.state).toBe("failed");
  const consumed = new Response("used");
  await consumed.text();
  expect(sampler.fetch(consumed, "/", "GET").current.reason).toBe("body-already-consumed");
  expect(
    sampler.fetch(
      new Response("binary", { headers: { "content-type": "application/octet-stream" } }),
      "/",
      "GET",
    ).current.reason,
  ).toBe("unsupported-media-type");
  const original = new Response(new ReadableStream());
  const pending = sampler.fetch(original, "/", "GET");
  sampler.dispose();
  expect((await pending.done)?.reason).toBe("disposed");
  void original.body?.cancel();
});

it("admits larger configured bodies then fits actual escaped UTF-8 bytes to the 65KiB wire", () => {
  const sampler = new BodySampler(
    { request: true, response: true, maxBodyBytes: 61_440, maxTotalBytes: 200_000 },
    Date.now,
  );
  expect(sampler.request("x".repeat(20_000), "/", "POST").current.capturedBytes).toBe(20_000);
  const request = sampler.request("\u0001".repeat(61_440), "/", "POST").current;
  const response = sampler.request("多".repeat(20_000), "/", "POST").current;
  const record = fitInlineRecord({
    id: "n",
    method: "POST",
    url: "/",
    transport: "fetch",
    outcome: "succeeded",
    startedAt: 1,
    bodyCapture: { policy: sampler.policy, requestId: "n", phase: "complete", request, response },
  });
  expect(new TextEncoder().encode(JSON.stringify(record)).length).toBeLessThanOrEqual(65_536);
  expect(record.bodyCapture?.request.reason).toBe("transport-byte-budget");
});

it("preserves a UTF-8 BOM and reports invalid or unsupported XHR representations honestly", async () => {
  const sampler = new BodySampler({ request: true, response: true }, Date.now);
  expect(sampler.request("\uFEFFbusiness", "/", "POST").current).toMatchObject({
    text: "\uFEFFbusiness",
    capturedBytes: 11,
  });
  expect(await sampler.fetch(new Response("\uFEFFbusiness"), "/", "GET").done).toMatchObject({
    state: "complete",
    text: "\uFEFFbusiness",
    capturedBytes: 11,
    totalBytes: 11,
  });
  expect(await sampler.fetch(new Response(new Uint8Array([255])), "/", "GET").done).toMatchObject({
    state: "failed",
    reason: "invalid-utf8",
    capturedBytes: 0,
  });
  sampler.dispose();
});
