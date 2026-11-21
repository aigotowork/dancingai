// @vitest-environment node
/** Real headless locator, HTTP client and journal with the shared Ideas editor. No retired SDK UI. */
import {savedBatch} from './service-feedback/fixtures.js';
import {act} from 'react';
import { JSDOM } from "jsdom";
import { afterAll, afterEach, expect, it, vi } from "vitest";
import { mountIdeasWorkspace, createMemoryIdeaStore } from "@dancingai/inspection-page/feedback-ui/ideas";
import {openFeedbackClient, type FeedbackSubmitInput, type FeedbackServiceDiscovery} from "@dancingai/api/feedback";
import {createServiceSubmission, type ServiceAttemptMemory} from "../src/service-feedback/controller.js";
import { mountLocalFeedbackService } from "../src/service-feedback/local/index.js";
import { createContextPersistence } from "../src/context-workspace/persistence.js";
import type { InspectionFeedbackServiceOptions, InspectionServiceState } from "../src/local/index.js";
const endpoint = "https://feedback.test/team/tools/inspection/";
// ReactDOM probes input support on import. Establish the browser before loading
// the editor, while keeping Request and AbortSignal together in the Node realm.
const bootstrapDOM = await vi.hoisted(async () => {
  const { JSDOM } = await import("jsdom");
  const dom = new JSDOM("<!doctype html><body>", { url: "https://feedback.test/app", pretendToBeVisual: true });
  vi.stubGlobal("document", dom.window.document);
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("HTMLElement", dom.window.HTMLElement);
  vi.stubGlobal("navigator", dom.window.navigator);
  return dom;
});
const cleanups: Array<() => void> = [];
afterEach(async () => { vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true); await act(async () => { for (const cleanup of cleanups.splice(0).reverse()) cleanup(); await new Promise(resolve => setImmediate(resolve)); }); vi.unstubAllGlobals(); });
afterAll(() => { bootstrapDOM.window.close(); vi.unstubAllGlobals(); });
function transport(
  identity: { endpoint?: string; serverId?: string; actorId?: string; spaces?: string[] } = {},
) {
  const calls: Request[] = [],
    writes: FeedbackSubmitInput[] = [],
    lookups: unknown[] = [], uploads: {bytes: Uint8Array; requestId: string}[] = [];
  const address = identity.endpoint ?? endpoint;
  const discovery: FeedbackServiceDiscovery = {
    protocol: "feedback-service/v5",
    endpoint: address,
    profile: "feedback-only",
    access: { mode: "session" },
    server: { id: identity.serverId ?? "server", name: "Server" },
    actor: { id: identity.actorId ?? "actor" },
    spaces: (identity.spaces ?? ["one", "two"]).map((id) => ({
      id,
      name: id,
      capabilities: {
        create: true,
        reply: true,
        setStatus: true,
        handling: true,
        observeCurrent: false,
        attachmentUpload: true,
      },
    })),
  };
  let found = false,
    refuse = false;
  let write: ((input: FeedbackSubmitInput, request: Request) => Promise<Response>) | undefined;
  const json = (value: unknown, headers: Record<string, string> = {}) =>
    new Response(JSON.stringify(value), {
      headers: {
        "content-type": "application/json",
        "x-feedback-actor-id": discovery.actor.id,
        ...headers,
      },
    });
  const fetcher: typeof fetch = async (input) => {
    const request = input instanceof Request ? input : new Request(input);
    calls.push(request);
    if (request.url.endsWith("/service.json"))
      return json({
        protocol: "feedback-service/v5",
        endpoint: address,
        server: discovery.server,
        profile: "feedback-only",
        capabilities: { feedback: true, context: true, inspection: false, observeCurrent: false },
      });
    if (refuse)
      return new Response(JSON.stringify({ error: "revoked" }), {
        status: 401,
        headers: { "content-type": "application/json" },
      });
    if (request.url.endsWith("/discovery")) return json(discovery);
    if (request.url.endsWith("/list")) return json({items: [], complete: true});
    if (request.url.endsWith("/attachment-upload")) {
      const metadata = JSON.parse(decodeURIComponent(request.headers.get('x-feedback-upload')!));
      const bytes = new Uint8Array(await request.arrayBuffer());
      uploads.push({bytes, requestId: metadata.requestId});
      const resourceId = 'uploaded/note', readUrl = new URL('api/v1/feedback-service/material', address);
      readUrl.search = new URLSearchParams({resourceId, spaceId: metadata.spaceId}).toString();
      return json({state: 'saved', serverId: discovery.server.id, spaceId: metadata.spaceId, requestId: metadata.requestId,
        attachment: {resourceId, readUrl: readUrl.href, name: metadata.name, mediaType: metadata.mediaType, byteLength: bytes.length, sha256: metadata.sha256}},
        {'x-feedback-request-id': metadata.requestId});
    }
    if (request.url.endsWith("/submit")) {
      const input = (await request.json()) as FeedbackSubmitInput;
      writes.push(input);
      if (write) return write(input, request);
      throw new Error("Response lost after the service accepted the request");
    }
    if (request.url.endsWith("/request")) {
      lookups.push(await request.json());
      return json(
        found
          ? {
              state: "found",
              result: savedBatch(writes[0]!, 'saved/id'),
            }
          : { state: "not-found" },
      );
    }
    throw new Error("Unexpected HTTP request: " + request.url);
  };
  return {
    fetcher,
    calls,
    writes,
    lookups,
    uploads,
    discovery,
    found() {
      found = true;
    },
    refuse() {
      refuse = true;
    },
    write(value: typeof write) {
      write = value;
    },
    json,
  };
}

async function setup(http = transport({ spaces: ["one"] }), options: InspectionFeedbackServiceOptions = {}) {
  const dom = new JSDOM("<!doctype html><body>", { url: "https://feedback.test/app", pretendToBeVisual: true });
  const { document } = dom.window;
  vi.stubGlobal("document", document);
  vi.stubGlobal("window", dom.window);
  vi.stubGlobal("HTMLElement", dom.window.HTMLElement);
  vi.stubGlobal("navigator", dom.window.navigator);
  const container = document.createElement("div"); document.body.append(container);
  const guards = new Set<() => boolean>(), states: InspectionServiceState[] = [], attention: string[] = [], management: Array<string | undefined> = [];
  const lifetime = new AbortController(), ideas = createMemoryIdeaStore();
  const composer = mountIdeasWorkspace({ document, container, presentation: "inline", ideas, persistence: createContextPersistence(document, false), canSwitch: () => [...guards].every(allowed => allowed()) });
  expect(await composer.ready).toBe(true);
  const submissionMemory: ServiceAttemptMemory = new Map();
  const host = { document, submissionMemory, signal: lifetime.signal, editor: async () => composer,
    attention: (message: string) => attention.push(message), managementUrl: (url: string | undefined) => management.push(url),
    guardSwitch(allowed: () => boolean) { guards.add(allowed); return () => { guards.delete(allowed); }; } };
  const configuration = { endpoint, fetch: http.fetcher, onStateChange: (state: InspectionServiceState) => states.push(state), ...options };
  let service = mountLocalFeedbackService(host, configuration);
  cleanups.push(() => { lifetime.abort(); service.dispose(); composer.dispose(); dom.window.close(); });
  const body = () => container.querySelector("[data-harness-ideas]")!.shadowRoot!.querySelector("[data-harness-page-context]")!.shadowRoot!.querySelector<HTMLTextAreaElement>('[aria-label="反馈正文"]')!;
  function edit(value: string) { body().value = value; body().dispatchEvent(new dom.window.Event("input")); }
  return { http, document, submissionMemory, composer, ideas, container, guards, states, attention, management, edit,
    connected: () => vi.waitFor(() => expect(service.isConnected()).toBe(true)),
    async send() { await composer.flush(); return service.submit(composer.getContent()); },
    recover: () => service.recover(composer.getContent()),
    sendMany: (contents: Parameters<typeof service.submitMany>[0]) => service.submitMany(contents),
    original: () => service.original(),
    recoverOriginal: () => service.recover(service.original()!.content),
    configuration: () => service.configuration(),
    selectSpace: (id: string) => service.selectSpace(id),
    history: () => service.history(),
    refresh: (endpoint?: string) => service.refresh(endpoint), disconnect: () => service.disconnect(),
    remount() { service.dispose(); states.length = 0; service = mountLocalFeedbackService(host, configuration); },
  };
}
it('reads the selected service space without a submission and invalidates that reader on disconnect', async () => {
  const ui = await setup(transport(), {spaceId: 'two'}); await ui.connected();
  const source = ui.history()!, signal = new AbortController().signal;
  expect(await source.list(signal)).toEqual({items: [], complete: true});
  const request = ui.http.calls.find(request => request.url.endsWith('/list'))!;
  expect(await request.clone().json()).toEqual({spaceId: 'two', filter: {limit: 500}});
  expect(ui.http.writes).toHaveLength(0);
  ui.disconnect(); await expect(source.list(signal)).rejects.toThrow(/服务已变化/);
  expect(ui.history()).toBeUndefined();
});
it("connects from SDK configuration and recovers the original retained submission without a settings UI or replay", async () => {
  const ui = await setup(); await ui.connected();
  expect(ui.http.writes).toHaveLength(0);
  expect(ui.management.at(-1)).toBe(endpoint + "ui/");
  expect(ui.container.querySelector('[aria-label="反馈空间"]')).toBeNull();
  ui.edit("Keep this local idea");
  expect(ui.composer.addResource({ source: "file", name: "note.txt", mediaType: "text/plain", base64: "aGk=" })).toBe(true);
  expect(await ui.send()).toMatchObject({ state: "unknown" });
  const original = ui.http.writes[0]!;
  expect(original.conversations[0]!.comments[0]!.body).toContain("[#1]");
  expect(original.conversations[0]!.comments[0]!.attachmentRefs).toEqual([{resourceId: "uploaded/note"}]);
  expect(ui.http.uploads[0]?.bytes).toEqual(new Uint8Array([104, 105]));
  const library = await ui.ideas.request({ operation: "read-library" });
  expect(library.ok && library.library.ideas.some((idea) => idea.content.body === ui.composer.getContent().body)).toBe(true);
  expect([...ui.guards].every(allowed => allowed())).toBe(false);
  ui.remount(); await ui.connected();
  expect((await ui.recover()).state).toBe("unknown");
  expect(ui.http.lookups[0]).toEqual({ spaceId: "one", requestId: original.requestId });
  ui.http.found(); expect((await ui.recover()).state).toBe("saved");
  expect([...ui.guards].every(allowed => allowed())).toBe(true);
  expect(ui.http.writes).toHaveLength(1);
  expect(ui.composer.getContent().body).toContain("Keep this local idea");
  ui.remount(); await ui.connected();
  expect(ui.original()?.result?.state).toBe('saved');
  expect(ui.attention.at(-1)).toBe('');
  expect(ui.configuration().message).toBe('');
});
it("keeps the local draft when the offered create grant is revoked before sending", async () => {
  const ui = await setup(); await ui.connected(); ui.edit("Still local");
  Object.assign(ui.http.discovery.spaces[0]!.capabilities, {create: false, attachmentUpload: false});
  expect(await ui.send()).toMatchObject({state: "failed", message: expect.stringContaining("不允许提交和上传")});
  expect(ui.history()).toBeDefined();
  expect(ui.http.writes).toHaveLength(0); expect(ui.http.uploads).toHaveLength(0);
  expect(ui.composer.getContent().body).toBe("Still local");
});
it("withdraws admission on access refusal without losing the local editor", async () => {
  const ui = await setup(); await ui.connected(); ui.edit("Do not lose this"); ui.http.refuse();
  expect((await ui.send()).state).toBe("failed");
  expect(ui.states.at(-1)?.state).toBe("unauthorized");
  expect(ui.http.writes).toHaveLength(0); expect(ui.composer.getContent().body).toBe("Do not lose this");
});
it("aborts actual HTTP on logout, reconnects on refresh and reconciles the original request", async () => {
  const http = transport({ spaces: ["one"] }); let writing: Request | undefined;
  http.write(async (_input, request) => { writing = request; return new Promise((_resolve, reject) => request.signal.addEventListener("abort", () => reject(request.signal.reason), { once: true })); });
  const ui = await setup(http); await ui.connected(); ui.edit("Original before disconnect");
  const pending = ui.send(); await vi.waitFor(() => expect(writing).toBeDefined());
  ui.disconnect(); expect(writing!.signal.aborted).toBe(true); expect((await pending).state).toBe("unknown");
  expect(ui.original()?.content.body).toBe('Original before disconnect');
  await ui.refresh(); await ui.connected(); http.found();
  expect((await ui.recover()).state).toBe("saved"); expect(http.writes).toHaveLength(1);
});
it("uses the configured space among several offered destinations", async () => {
  const ui = await setup(transport(), { spaceId: "two" }); await ui.connected(); ui.edit("Explicit destination"); await ui.send();
  expect(ui.http.writes).toHaveLength(1); expect(ui.http.writes[0]!.spaceId).toBe("two");
});
it("does not guess a space when several are offered and no destination was configured", async () => {
  const ui = await setup(transport()); await ui.connected(); ui.edit("Unassigned idea");
  expect((await ui.send()).state).toBe("failed"); expect(ui.http.writes).toHaveLength(0);
  expect(ui.composer.getContent().body).toBe("Unassigned idea");
});
it("reconnects after an idle actor change but rejects it while an original outcome is unknown", async () => {
  const ui = await setup(); await ui.connected(); ui.edit("Keep across login"); ui.disconnect();
  ui.http.discovery.actor = { id: "next-actor" };
  ui.http.discovery.spaces = [{ ...ui.http.discovery.spaces[0]!, id: "next-space", name: "Next" }];
  await ui.refresh(); await ui.connected(); expect((await ui.send()).state).toBe("unknown");
  const original = ui.original();
  ui.disconnect(); ui.http.discovery.actor = { id: "third-actor" }; await ui.refresh();
  expect(ui.states.at(-1)?.state).toBe("incompatible");
  expect(ui.original()).toEqual(original);
  expect(ui.http.writes).toHaveLength(1); expect(ui.http.lookups).toHaveLength(0);
});

it("sends selected ideas in one batch and exposes the same restored journal snapshot", async () => {
  const ui = await setup(); await ui.connected();
  const contents = [{body: 'First conversation', references: [], nextId: 1, comments: [{id: 'first', body: 'Retained comment', references: [], nextId: 1}]}, {body: 'Second conversation', references: [], nextId: 1}];
  expect((await ui.sendMany(contents)).state).toBe('unknown');
  expect(ui.http.writes).toHaveLength(1);
  expect(ui.http.writes[0]!.conversations.map(item => item.comments.length)).toEqual([2, 1]);
  const before = ui.original();
  expect(before!.contents).toEqual(contents);
  ui.remount(); await ui.connected();
  expect(ui.original()).toEqual(before);
  ui.http.found();
  expect(await ui.recoverOriginal()).toMatchObject({state: 'saved', conversationIds: ['saved/id', 'saved/id/1']});
  expect(ui.http.writes).toHaveLength(1);
});
it("retains native partial receipt through HTTP lookup and blocks recreating saved comments", async () => {
  const http = transport({spaces: ['one']});
  http.write(async input => {
    const receipt = savedBatch(input);
    if (receipt.state !== 'returned' || !receipt.result.ok) throw Error('fixture');
    receipt.result.value.state = 'partial';
    receipt.result.value.steps[0]!.effect = 'unknown';
    return http.json(receipt, {'x-feedback-request-id': input.requestId});
  });
  const ui = await setup(http); await ui.connected(); ui.edit('Original partial');
  expect((await ui.send()).state).toBe('partial');
  const result = ui.original()!.result;
  expect([...ui.guards].every(allowed => allowed())).toBe(false);
  ui.remount(); await ui.connected();
  expect(ui.original()!.result).toEqual(result);
  expect(await ui.recoverOriginal()).toEqual(result);
  expect((await ui.send()).state).toBe('partial');
  expect(http.writes).toHaveLength(1);
  expect(http.lookups).toHaveLength(1);
});

it('rejects an explicit destination change before contacting another service when the original result is unknown', async () => {
  const ui = await setup(); await ui.connected();
  ui.edit('Original destination owns this request');
  expect(await ui.send()).toMatchObject({state:'unknown'});
  const calls = ui.http.calls.length;
  await expect(ui.refresh('https://another.test/dancingai/')).rejects.toThrow(/核对原请求/);
  expect(ui.http.calls).toHaveLength(calls);expect(ui.http.writes).toHaveLength(1);
  expect(ui.original()?.content.body).toContain('Original destination');
});
it('repeated explicit activation of the admitted endpoint leaves the connection and journal unchanged', async () => {
  const ui = await setup(); await ui.connected();
  const calls = ui.http.calls.length;
  await ui.refresh(endpoint);
  expect(ui.http.calls).toHaveLength(calls);expect(ui.http.writes).toHaveLength(0);
});
it('does not carry host credentials or a custom transport to a newly selected endpoint', async () => {
  const ui = await setup(undefined, {headers: {authorization:'Bearer fixture-only'}}); await ui.connected();
  const calls = ui.http.calls.length;
  await expect(ui.refresh('https://another.test/dancingai/')).rejects.toThrow(/宿主管理/);
  expect(ui.http.calls).toHaveLength(calls);expect(ui.http.writes).toHaveLength(0);
});

it('selects the sole writable space at connection time before any submission', async () => {
 const ui=await setup();await ui.connected();
 expect(ui.configuration()).toMatchObject({status:'connected',spaceId:'one',spaces:[{id:'one',name:'one'}]});
 expect(ui.history()).toBeDefined();expect(ui.http.writes).toHaveLength(0);
});
it('allows deliberate selection among writable spaces and rejects unknown destinations',async()=>{
 const ui=await setup(transport());await ui.connected();
 expect(ui.configuration().spaceId).toBe('');
 await expect(ui.selectSpace('missing')).rejects.toThrow();
 await ui.selectSpace('two');expect(ui.configuration().spaceId).toBe('two');
 expect(ui.history()).toBeDefined();expect(ui.http.writes).toHaveLength(0);
 ui.disconnect();expect(ui.configuration().status).toBe('disconnected');
 await expect(ui.selectSpace('one')).rejects.toThrow();
});
it('allows choosing an original space for recovery when several spaces have unfinished submissions', async () => {
  const ui = await setup(transport({spaces: ['one', 'two', 'three']}));
  await ui.connected();
  ui.edit('Keep original feedback in its own space');
  await ui.composer.flush();
  const client = await openFeedbackClient({endpoint, fetch: ui.http.fetcher});
  for (const id of ['one', 'two']) {
    const journal = createServiceSubmission({client, isCurrent: () => true, subscribe: () => () => {}}, ui.document, id, false, ui.submissionMemory);
    try { expect((await journal.submitMany([ui.composer.getContent()])).state).toBe('unknown'); } finally { journal.dispose(); }
  }
  ui.remount(); await ui.connected();
  expect(ui.configuration()).toMatchObject({spaceId: '', locked: true, spaces: [{id: 'one'}, {id: 'two'}]});
  expect(ui.attention.at(-1)).toBe('请选择原反馈空间。');
  await expect(ui.selectSpace('three')).rejects.toThrow();
  await ui.selectSpace('two');
  expect(ui.original()?.content.body).toContain('Keep original feedback');
  expect(ui.http.writes).toHaveLength(2);
});
