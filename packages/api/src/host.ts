/** @aiPurpose Own one loopback HTTP listener, finite admission and resource closure for composed capabilities. */
import type {RuntimePage, RuntimeSession} from "@dancingai/inspection-contracts/protocol";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { Duplex } from "node:stream";
import { setTimeout, clearTimeout } from "node:timers";
import {portableCors} from "./service/http.js";
import {nodeHttpInput} from "./service/node-http.js";

export type HostAsset = { readonly contentType: string; readonly body: Uint8Array };
export type RouteClaim = { readonly path: string; readonly match: "exact" | "prefix" };
export type HostBinding = {
  readonly routes: readonly RouteClaim[];
  handle(request: IncomingMessage, response: ServerResponse): Promise<boolean>;
  stopAdmission(): void;
  whenDrained(): Promise<void>;
  dispose(): Promise<void>;
};
export type HostInspection = {
  readonly httpRoutes: readonly RouteClaim[];
  readonly websocketPaths: readonly string[];
  open(): Promise<void>;
  close(): Promise<void>;
  handleRequest(request: IncomingMessage, response: ServerResponse): boolean;
  handleUpgrade(request: IncomingMessage, socket: Duplex, head: Buffer): boolean;
  listSessions?(): RuntimeSession[];
  readonly limits?: Readonly<import("./inspection/server/index.js").AuthenticatedTransportLimits>;
  listRuntimePages?(): RuntimePage[];
};
export type ApiHostOptions = {
  readonly context?: import("./context/node.js").ContextHostBinding;
  readonly subjectBootstrap?: HostBinding & {allowsOrigin(origin: string): boolean};
  readonly history?: HostBinding;
  readonly inspection?: HostInspection;
  readonly localFeedback?: HostBinding & {allowsOrigin(origin: string): boolean};
  readonly browser?: HostBinding;
  readonly pageReview?: HostBinding;
  readonly currentFeedback?: HostBinding;
  readonly feedbackService?: HostBinding & {allowsOrigin(origin: string): boolean; bindEndpoint?(endpoint: string): void};
  readonly extensionOrigins?: readonly string[];
  readonly port?: number;
  readonly instanceId?: string;
  readonly runtimeOrigins?: readonly string[];
  readonly pageClientOrigins?: readonly string[];
  readonly assets?: ReadonlyMap<string, HostAsset>;
  readonly closeTimeoutMs?: number;
  readonly maxConcurrent?: number;
};
export type HostCloseResult = { readonly drained: boolean; readonly transportClosed: boolean; readonly providersClosed: boolean; readonly errors: readonly string[] };
export type ApiHost = { start(): Promise<string>; origin(): string | undefined; close(): Promise<HostCloseResult>; whenClosed(): Promise<HostCloseResult> };

/** @aiPurpose Compose owned providers into one terminal listener lifecycle. @aiUsage Provider adapters are application-private; current product construction belongs to the common hosted service. */
export function createApiHost(options: ApiHostOptions): ApiHost {
  if ('pageRecording' in options) throw new TypeError('Page recording has been retired; remove pageRecording configuration.');
  const port = options.port ?? 0, closeTimeout = options.closeTimeoutMs ?? 5000, maxConcurrent = options.maxConcurrent ?? 32;
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new TypeError("Port must be 0..65535");
  if (!Number.isInteger(closeTimeout) || closeTimeout < 1 || closeTimeout > 60000 || !Number.isInteger(maxConcurrent) || maxConcurrent < 1 || maxConcurrent > 128) throw new TypeError("Invalid host limit");
  const runtimeOrigins = new Set((options.runtimeOrigins ?? []).map(value => {
    const url = new URL(value); if (url.origin !== value || !["http:", "https:"].includes(url.protocol)) throw new TypeError("Runtime origins must be exact HTTP origins"); return value;
  }));
  const pageClientOrigins = new Set((options.pageClientOrigins ?? []).map(value => {
    const url = new URL(value); if (url.origin !== value || !["http:", "https:"].includes(url.protocol)) throw new TypeError("Page client origins must be exact HTTP origins"); return value;
  }));
  const extensionOrigins = new Set(options.extensionOrigins ?? []);
  if ([...extensionOrigins].some(value => !/^chrome-extension:\/\/[a-p]{32}$/.test(value))) throw new TypeError("Extension origins must be exact installed Chrome origins");
  if (extensionOrigins.size && !options.browser && !options.localFeedback && !options.feedbackService && !options.inspection?.websocketPaths.includes("/client")) throw new TypeError("Extension access requires an explicit browser or Inspection client binding");
  const assets = new Map([...options.assets ?? []].map(([pathname, asset]) => [pathname, { contentType: asset.contentType, body: Buffer.from(asset.body) }]));
  const claims = [...options.subjectBootstrap?.routes ?? [], ...options.context?.routes ?? [], ...options.history?.routes ?? [], ...options.inspection?.httpRoutes ?? [], ...options.localFeedback?.routes ?? [], ...options.browser?.routes ?? [], ...options.pageReview?.routes ?? [], ...options.currentFeedback?.routes ?? [], ...options.feedbackService?.routes ?? []];
  for (let i = 0; i < claims.length; i++) for (let j = i + 1; j < claims.length; j++) if (overlap(claims[i]!, claims[j]!)) throw new TypeError("Conflicting HTTP route ownership");
  if (new Set(options.inspection?.websocketPaths ?? []).size !== (options.inspection?.websocketPaths.length ?? 0)) throw new TypeError("Conflicting upgrade ownership");
  for (const pathname of assets.keys()) if (!pathname.startsWith("/") || pathname.includes("?") || pathname.includes("#") || pathname.includes("\\") || pathname.includes("..") || claims.some(claim => matches(claim, pathname)) || options.inspection?.websocketPaths.includes(pathname) || pathname === "/api" || pathname.startsWith("/api/") || pathname.startsWith("/workbench/")) throw new TypeError("Static asset conflicts with route ownership");
  let state: "created" | "starting" | "ready" | "closing" | "closed" | "failed" = "created";
  let origin: string | undefined, starting: Promise<string> | undefined, closing: Promise<HostCloseResult> | undefined, finalClose: Promise<HostCloseResult> | undefined, disposing: Promise<HostCloseResult> | undefined;
  const requests = new Set<Promise<void>>(), responses = new Set<ServerResponse>();
  const server = createServer((request, response) => {
    if (state !== "ready" || requests.size >= maxConcurrent) { send(response, 503, "unavailable", "The API is not accepting work"); request.resume(); return; }
    responses.add(response); response.once("close", () => responses.delete(response));
    const running = handle(request, response).catch(() => { send(response, 503, "unavailable", "The requested capability is unavailable"); request.resume(); });
    requests.add(running); void running.finally(() => requests.delete(running));
  });
  server.requestTimeout = options.inspection?.limits?.requestTimeoutMs ?? 15000; server.headersTimeout = server.requestTimeout; server.maxHeadersCount = options.inspection?.limits ? 64 : 32; server.keepAliveTimeout = 1000; server.maxConnections = options.inspection?.limits?.maxConnections ?? 128;
  server.on("upgrade", (request, socket, head) => {
    socket.on("error", () => socket.destroy());
    const pathname = route(request);
    if (state !== "ready" || !origin || !pathname || !safeHost(request, origin) || !options.inspection?.websocketPaths.includes(pathname)) { rejectUpgrade(socket); return; }
    const instance = new URL(request.url!, origin).searchParams;
    if (pathname === "/client" && instance.has("instanceId") && (instance.getAll("instanceId").length !== 1 || instance.get("instanceId") !== options.instanceId)) { rejectUpgrade(socket); return; }
    const supplied = request.headers.origin;
    const allowed = supplied === undefined || supplied === origin || pathname === "/runtime" && runtimeOrigins.has(supplied) || pathname === "/client" && (extensionOrigins.has(supplied ?? "") || pageClientOrigins.has(supplied ?? ""));
    if (!allowed) { rejectUpgrade(socket); return; }
    try { if (!options.inspection?.handleUpgrade(request, socket, head)) rejectUpgrade(socket); } catch { socket.destroy(); }
  });

  async function handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const pathname = route(request);
    const asset = request.method === "GET" && pathname ? assets.get(pathname === "/" ? "/index.html" : pathname) : undefined;
    // An explicit top-level navigation may open the configured UI, without invoking a domain binding.
    const documentNavigation = asset && asset.contentType.split(";", 1)[0]?.trim().toLowerCase() === "text/html" &&
      request.headers["sec-fetch-mode"] === "navigate" && request.headers["sec-fetch-dest"] === "document" &&
      !claims.some(claim => matches(claim, pathname!)) && !options.inspection?.websocketPaths.includes(pathname!);
    const extension = request.headers.origin;
    const browserBinding = options.browser;
    const browserRoute = pathname !== undefined && browserBinding?.routes.some(claim => matches(claim, pathname));
    const localRoute = pathname !== undefined && options.localFeedback?.routes.some(claim => matches(claim, pathname));
    const allowedLocal = localRoute && typeof extension === 'string' && (extension === origin || options.localFeedback!.allowsOrigin(extension));
    const contextRoute = pathname !== undefined && options.context?.routes.some(claim => matches(claim, pathname));
    const allowedContext = contextRoute && typeof extension === "string" && options.context!.allowsOrigin(extension);
    const feedbackServiceRoute = pathname !== undefined && options.feedbackService?.routes.some(claim => matches(claim, pathname));
    const allowedFeedbackService = feedbackServiceRoute && typeof extension === 'string' && (extension === origin || options.feedbackService!.allowsOrigin(extension));
    const subjectRoute = pathname !== undefined && options.subjectBootstrap?.routes.some(claim => matches(claim, pathname));
    const allowedSubject = subjectRoute && typeof extension === 'string' && options.subjectBootstrap!.allowsOrigin(extension);
    const inspectionRoute = pathname !== undefined && options.inspection?.httpRoutes.some(claim => matches(claim, pathname));
    const allowedInspection = inspectionRoute && typeof extension === 'string' && (extension === origin || extensionOrigins.has(extension) || pageClientOrigins.has(extension) || runtimeOrigins.has(extension));
    const allowedExtension = browserRoute && typeof extension === "string" && extensionOrigins.has(extension);
    if (!origin || !safeHost(request, origin) || !documentNavigation && !allowedExtension && !allowedLocal && !allowedContext && !allowedFeedbackService && !allowedInspection && !allowedSubject && (extension !== undefined && extension !== origin || request.headers["sec-fetch-site"] === "cross-site")) { send(response, 403, "forbidden", "Host or Origin is not allowed"); request.resume(); return; }
    if (documentNavigation) { securityHeaders(response); sendAsset(response, asset); return; }
    if (contextRoute) {
      if (extension !== undefined && !allowedContext || request.method !== "GET" && !allowedContext) {send(response, 403, "forbidden", "Context origin is not configured"); request.resume(); return;}
      if (request.method !== 'OPTIONS' && !await options.context!.authorize(request)) {send(response, 401, 'forbidden', 'Context authentication failed'); request.resume(); return;}
      if (allowedContext) {response.setHeader("access-control-allow-origin", extension!); response.setHeader("vary", "Origin");}
      if (request.method === "OPTIONS") {
        if (!["GET", "POST"].includes(String(request.headers["access-control-request-method"])) || String(request.headers["access-control-request-headers"] ?? "").split(",").some(value => value.trim() && !['content-type', 'authorization'].includes(value.trim().toLowerCase()))) {send(response, 403, "forbidden", "Unsupported context preflight"); request.resume(); return;}
        response.setHeader("access-control-allow-methods", "GET, POST"); response.setHeader("access-control-allow-headers", "content-type, authorization"); response.statusCode = 204; response.end(); return;
      }
      securityHeaders(response); if (await options.context!.handle(request, response)) return;
    }
    if (localRoute) {
      if (!allowedLocal) {send(response, 403, "forbidden", "Local-file origin is not configured"); request.resume(); return;}
      response.setHeader("access-control-allow-origin", extension!); response.setHeader("vary", "Origin");
      if (request.method === "OPTIONS") {
        if (request.headers["access-control-request-method"] !== "POST" || String(request.headers["access-control-request-headers"] ?? "").split(",").some(value => value.trim() && value.trim().toLowerCase() !== "content-type")) {send(response, 403, "forbidden", "Unsupported local-file preflight"); request.resume(); return;}
        response.setHeader("access-control-allow-methods", "POST"); response.setHeader("access-control-allow-headers", "content-type"); response.statusCode = 204; response.end(); return;
      }
      securityHeaders(response); if (await options.localFeedback!.handle(request, response)) return;
    }
    if (browserRoute) {
      // Browser operations require the independently configured extension origin, even on loopback.
      if (!allowedExtension) {send(response, 403, "forbidden", "Browser origin is not configured"); request.resume(); return;}
      response.setHeader("access-control-allow-origin", extension!); response.setHeader("vary", "Origin");
      if (request.method === "OPTIONS") {
        if (!["GET", "POST"].includes(String(request.headers["access-control-request-method"])) || String(request.headers["access-control-request-headers"] ?? "").split(",").some(value => value.trim() && value.trim().toLowerCase() !== "content-type")) {send(response, 403, "forbidden", "Unsupported browser preflight"); request.resume(); return;}
        response.setHeader("access-control-allow-methods", "GET, POST"); response.setHeader("access-control-allow-headers", "content-type"); response.statusCode = 204; response.end(); return;
      }
      securityHeaders(response); if (await browserBinding!.handle(request, response)) return;
    }
    if (feedbackServiceRoute) {
      if (extension !== undefined && !allowedFeedbackService) {send(response, 403, 'forbidden', 'Feedback service origin is not configured'); request.resume(); return;}
      const cors = portableCors(nodeHttpInput(request), origin, allowedFeedbackService ? [extension!] : []);
      for (const [header, value] of Object.entries(cors.headers)) response.setHeader(header, value);
      if (cors.status) {request.resume(); response.writeHead(cors.status).end(); return;}
      securityHeaders(response); if (await options.feedbackService!.handle(request, response)) return;
    }
    if (subjectRoute) {
      if (!allowedSubject) {send(response, 403, 'forbidden', 'Subject bootstrap Origin is not configured'); request.resume(); return;}
      response.setHeader('access-control-allow-origin', extension!); response.setHeader('vary','Origin');
      if (request.method === 'OPTIONS') {
        if (request.headers['access-control-request-method'] !== 'POST' || String(request.headers['access-control-request-headers'] ?? '').split(',').some(value => value.trim() && value.trim().toLowerCase() !== 'content-type')) {send(response,403,'forbidden','Unsupported subject bootstrap preflight'); request.resume(); return;}
        response.setHeader('access-control-allow-methods','POST'); response.setHeader('access-control-allow-headers','content-type'); response.statusCode=204;response.end();return;
      }
      securityHeaders(response); if (await options.subjectBootstrap!.handle(request,response)) return;
    }
    if (inspectionRoute) {
      if (extension !== undefined && !allowedInspection) {send(response, 403, 'forbidden', 'Inspection origin is not configured'); request.resume(); return;}
      if (extension && extension !== origin) {response.setHeader('access-control-allow-origin', extension); response.setHeader('vary', 'Origin');}
      if (request.method === 'OPTIONS') {
        if (!allowedInspection || request.headers['access-control-request-method'] !== 'POST' || String(request.headers['access-control-request-headers'] ?? '').split(',').some(value => value.trim() && !['content-type','authorization'].includes(value.trim().toLowerCase()))) {send(response, 403, 'forbidden', 'Unsupported Inspection preflight'); request.resume(); return;}
        response.setHeader('access-control-allow-methods', 'POST'); response.setHeader('access-control-allow-headers', 'content-type, authorization'); response.statusCode = 204; response.end(); return;
      }
      securityHeaders(response); if (options.inspection!.handleRequest(request, response)) return;
    }
    if (!pathname) { send(response, 400, "invalid-request", "Invalid request path"); request.resume(); return; }
    securityHeaders(response);
    if (await options.history?.handle(request, response)) return;
    if (await options.currentFeedback?.handle(request, response)) return;
    if (await options.pageReview?.handle(request, response)) return;
    if (pathname.startsWith("/api/")) {
      if (request.method !== "GET" || request.url?.includes("?")) { send(response, 400, "invalid-request", "This read accepts GET without query parameters"); request.resume(); return; }
      send(response, 404, "not-found", "Unknown API route"); return;
    }
    if (options.inspection?.handleRequest(request, response)) return;
    if (asset) { sendAsset(response, asset); return; }
    send(response, 404, "not-found", "Unknown application route"); request.resume();
  }

  async function dispose(): Promise<HostCloseResult> {
    const errors: string[] = [];
    let transportClosed = !server.listening, providersClosed = false;
    const transport = server.listening ? new Promise<void>(resolve => server.close(() => { transportClosed = true; resolve(); })) : Promise.resolve();
    server.closeIdleConnections();
    options.subjectBootstrap?.stopAdmission();
    options.context?.stopAdmission();
    options.history?.stopAdmission();
    options.localFeedback?.stopAdmission();
    options.currentFeedback?.stopAdmission();
    options.feedbackService?.stopAdmission();
    options.pageReview?.stopAdmission();
    options.browser?.stopAdmission();
    await options.currentFeedback?.whenDrained();
    try {await options.currentFeedback?.dispose();} catch {errors.push("Current Feedback close failed");}
    await options.feedbackService?.whenDrained();
    try {await options.feedbackService?.dispose();} catch {errors.push("Feedback Service close failed");}
    await options.pageReview?.whenDrained();
    try { await options.pageReview?.dispose(); } catch { errors.push("Page review close failed"); }
    await options.subjectBootstrap?.whenDrained();
    try {await options.subjectBootstrap?.dispose();} catch {errors.push("Subject bootstrap close failed");}
    await options.context?.whenDrained();
    try {await options.context?.dispose();} catch {errors.push("Context close failed");}
    await options.localFeedback?.whenDrained();
    try {await options.localFeedback?.dispose();} catch {errors.push("Local Feedback close failed");}
    const stopInspection = options.inspection?.close().catch(() => { errors.push("Inspection close failed"); });
    await Promise.allSettled([...requests]);
    await options.browser?.whenDrained();
    try {await options.browser?.dispose();} catch {errors.push("Browser binding close failed");}
    try {await options.history?.whenDrained(); await options.history?.dispose();} catch {errors.push("History readers close failed");}
    await stopInspection;
    providersClosed = errors.length === 0;
    server.closeAllConnections();
    await transport;
    state = "closed"; origin = undefined;
    return { drained: true, transportClosed, providersClosed, errors };
  }
  const release = () => disposing ??= dispose();
  const close = (): Promise<HostCloseResult> => {
    if (closing) return closing;
    if (finalClose) return closing = boundedClose(finalClose);
    state = "closing";
    options.subjectBootstrap?.stopAdmission();
    options.context?.stopAdmission();
    options.history?.stopAdmission();
    options.localFeedback?.stopAdmission();
    options.currentFeedback?.stopAdmission();
    options.feedbackService?.stopAdmission();
    options.pageReview?.stopAdmission();
    options.browser?.stopAdmission();
    finalClose = (async () => { if (starting) await starting.catch(() => undefined); return release(); })();
    return closing = boundedClose(finalClose);
  };
  function boundedClose(completion: Promise<HostCloseResult>): Promise<HostCloseResult> {
    return bounded(completion, closeTimeout).then(result => {
      if (result) return result;
      for (const response of responses) response.destroy();
      server.closeAllConnections();
      return { drained: false, transportClosed: false, providersClosed: false, errors: [] };
    });
  }
  return {
    origin: () => state === "ready" ? origin : undefined,
    start: () => {
      if (state === "ready") return Promise.resolve(origin!);
      if (state === "starting" && starting) return starting;
      if (state !== "created") return Promise.reject(new Error("API lifecycle is terminal"));
      state = "starting";
      starting = (async () => {
        try {
          await options.inspection?.open();
          if (state !== "starting") throw new Error("API closed during startup");
          await new Promise<void>((resolve, reject) => { const error = (cause: Error) => reject(cause); server.once("error", error); server.listen(port, "127.0.0.1", () => { server.off("error", error); resolve(); }); });
          if (state !== "starting") throw new Error("API closed during startup");
          const address = server.address(); if (!address || typeof address === "string") throw new Error("Missing listener address");
          origin = `http://127.0.0.1:${address.port}`;
          options.feedbackService?.bindEndpoint?.(origin + "/");
          state = "ready"; return origin;
        } catch (error) {
          if (!closing) { state = "failed"; finalClose = release(); await finalClose; }
          throw error;
        }
      })();
      return starting;
    },
    close,
    whenClosed: () => finalClose ?? (close(), finalClose!),
  };
}
function route(request: IncomingMessage): string | undefined { const value = request.url; if (!value?.startsWith("/") || value.startsWith("//") || value.includes("\\")) return undefined; try { return new URL(value, "http://localhost").pathname; } catch { return undefined; } }
function safeHost(request: IncomingMessage, origin: string): boolean { return request.headers.host === new URL(origin).host; }
function sendAsset(response: ServerResponse, asset: HostAsset): void { response.statusCode = 200; response.setHeader("content-type", asset.contentType); response.end(asset.body); }
function matches(claim: RouteClaim, pathname: string): boolean { return claim.match === "exact" ? claim.path === pathname : pathname.startsWith(claim.path); }
function overlap(a: RouteClaim, b: RouteClaim): boolean { return matches(a, b.path) || matches(b, a.path); }
function securityHeaders(response: ServerResponse): void { response.setHeader("cache-control", "no-store"); response.setHeader("x-content-type-options", "nosniff"); response.setHeader("referrer-policy", "no-referrer"); response.setHeader("content-security-policy", "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'"); }
function json(response: ServerResponse, status: number, value: unknown): void { if (response.headersSent || response.destroyed) return; const encoded = JSON.stringify(value); if (Buffer.byteLength(encoded) > 1048576) throw new Error("Application view exceeds its 1 MiB budget"); securityHeaders(response); response.statusCode = status; response.setHeader("content-type", "application/json; charset=utf-8"); response.end(encoded); }
function send(response: ServerResponse, status: number, code: "forbidden" | "invalid-request" | "not-found" | "unavailable", message: string): void { json(response, status, { error: { code, message } }); }
function rejectUpgrade(socket: Duplex): void { socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n"); }
async function bounded<T>(promise: Promise<T>, ms: number): Promise<T | undefined> { let cancel: (() => void) | undefined; try { return await Promise.race([promise, new Promise<undefined>(resolve => { const timer = setTimeout(() => resolve(undefined), ms); cancel = () => clearTimeout(timer); })]); } finally { cancel?.(); } }
