/** @aiPurpose Compose one persistent project token with separate role ticket brokers and optional Document approval. */
import { timingSafeEqual } from "node:crypto";
import { constants, openSync, closeSync, fstatSync, readFileSync } from "node:fs";
import { resolve, relative, isAbsolute } from "node:path";
import type { Server } from "node:net";
import type { IncomingMessage } from "node:http";
import type { Plugin } from "vite";
import { AUTHENTICATION_CLOCK_SKEW_MS, normalizeInspectionBasePath, inspectionWebSocketUrl } from "@dancingai/inspection-contracts/protocol";
import { createVitePlugin } from "../lifecycle/vite-plugin.js";
import type { DebugToolsPluginOptions } from "../plugin-options.js";
import { createServerTicketIssuer } from "./server-ticket-issuer.js";
import { createDocumentApproval, listenForDocumentApproval, type PendingDevelopmentDocument } from "./document-approval.js";
import { resolveTrustedDevelopmentHost } from "./options.js";

/** @aiPurpose Define a private, origin-specific developer configuration. @aiUsage Keep configuration outside Vite roots; default token mode selects the project editor credential. */
export interface RemoteDevelopmentConfiguration {
  readonly basePath?: string;
  readonly serverOrigin: string;
  readonly runtimeServerUrl: string;
  readonly clientServerUrl: string;
  readonly projectId: string;
  readonly reviewSessionId: string;
  readonly origin: string;
  readonly runtimeCredential: string;
  readonly clientCredential: string;
  readonly allowLoopbackHttp?: boolean;
}

/** @aiPurpose Select development-only composition. @aiUsage Vite supplies applicationEntry; vinext owns its browser entry. Invoke only for serve. */
export interface RemoteDevelopmentHostOptions extends Omit<DebugToolsPluginOptions, "authentication" | "localProject" | "serverUrl" | "projectId"> {
  readonly configFile: string;
  readonly approvalSocket?: string;
  /** Defaults to persistent browser token; LAN trusts the configured origin after broker checks; approval is a legacy operator mode. */
  readonly accessMode?: "token" | "document-approval";
  /** Root-relative Vite module; dependency scanning is prepared before its authenticated dynamic import. */
  readonly applicationEntry?: string;
  readonly approvalLifetimeMs?: number;
  readonly onPendingDocument?: (document: PendingDevelopmentDocument) => void;
}

/** @aiPurpose Load bounded private credentials on Node. @aiUsage Never expose this result via Vite define/env, application modules, logs or HTTP. */
export function readRemoteDevelopmentConfiguration(path: string): RemoteDevelopmentConfiguration {
  const fail = () => new Error("Remote Inspection configuration must be a private owner-readable JSON file");
  let descriptor: number | undefined;
  try {
    descriptor = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW);
    const stat = fstatSync(descriptor);
    if (!stat.isFile() || stat.size > 16384 || (stat.mode & 0o077) || (process.getuid && stat.uid !== process.getuid())) throw fail();
    const value = JSON.parse(readFileSync(descriptor, "utf8"));
    if (!value || typeof value !== "object" || Array.isArray(value)) throw fail();
    for (const field of ["serverOrigin", "runtimeServerUrl", "clientServerUrl", "projectId", "reviewSessionId", "origin", "runtimeCredential", "clientCredential"])
      if (typeof value[field] !== "string" || !value[field]) throw fail();
    const origin = new URL(value.serverOrigin);
    const basePath = normalizeInspectionBasePath(value.basePath);
    if (origin.origin !== value.serverOrigin || value.runtimeServerUrl !== inspectionWebSocketUrl(value.serverOrigin, "runtime", basePath) || value.clientServerUrl !== inspectionWebSocketUrl(value.serverOrigin, "client", basePath))
      throw fail();
    if (value.allowLoopbackHttp !== undefined && typeof value.allowLoopbackHttp !== "boolean") throw fail();
    return Object.freeze({...(value.basePath === undefined ? {} : {basePath}), serverOrigin: value.serverOrigin, runtimeServerUrl: value.runtimeServerUrl, clientServerUrl: value.clientServerUrl, projectId: value.projectId, reviewSessionId: value.reviewSessionId, origin: value.origin, runtimeCredential: value.runtimeCredential, clientCredential: value.clientCredential, ...(value.allowLoopbackHttp === undefined ? {} : {allowLoopbackHttp: value.allowLoopbackHttp})});
  } catch { throw fail(); }
  finally { if (descriptor !== undefined) closeSync(descriptor); }
}

/** @aiPurpose Return development-only plugins without projecting configured secrets. @aiUsage Default mode prompts once for a project token; select document-approval explicitly for the operator socket workflow. */
export function createRemoteDevelopmentHost(options: RemoteDevelopmentHostOptions): {readonly plugins: Plugin[]} {
  const configFile = resolve(options.configFile);
  const config = readRemoteDevelopmentConfiguration(configFile);
  const tokenMode = options.accessMode === undefined || options.accessMode === "token";
  const approvalMode = options.accessMode === "document-approval";
  if (options.accessMode !== undefined && !["token", "document-approval"].includes(options.accessMode)) throw new TypeError("Invalid remote access mode");
  if (approvalMode && !options.approvalSocket) throw new TypeError("Document approval requires approvalSocket");
  const token = process.env.DANCINGAI_TOKEN ?? config.clientCredential;
  const expectedAuthorization = Buffer.from(`Bearer ${token}`);
  const lifetimeMs = options.approvalLifetimeMs ?? 60 * 60_000;
  if (!Number.isInteger(lifetimeMs) || lifetimeMs < 1000 || lifetimeMs > 8 * 60 * 60_000)
    throw new TypeError("Document approval lifetime must be 1 second to 8 hours");
  const createAuthority = () => createDocumentApproval({lifetimeMs, onPending: options.onPendingDocument ?? (pending => {
    console.info(`[DancingAI] Waiting for local approval: ${pending.binding.role} ${pending.documentId}; project=${pending.binding.projectId}; origin=${pending.binding.origin}. Compare the page ID, then use dancingai-approve <socket> approve <role> <document>.`);
  })});
  let authority = createAuthority();
  const authorizeDocument = async (context: Parameters<typeof authority.authorizeDocument>[0] & {request: IncomingMessage}) => {
    // The bounded broker has already enforced the exact configured Host, Origin and Fetch Metadata.
    if (approvalMode) return authority.authorizeDocument(context);
    const values = context.request.rawHeaders.filter((_, index, headers) => index % 2 === 1 && headers[index - 1]?.toLowerCase() === "authorization");
    const supplied = Buffer.from(values.length === 1 ? values[0]! : "");
    return supplied.length === expectedAuthorization.length && timingSafeEqual(supplied, expectedAuthorization);
  };
  const allowLanHttp = false;
  const issuer = (credential: string) => createServerTicketIssuer({allowLanHttp,...(config.basePath === undefined ? {} : {basePath: config.basePath}), serverOrigin: config.serverOrigin, credential, maxClockSkewMs: AUTHENTICATION_CLOCK_SKEW_MS, ...(config.allowLoopbackHttp === undefined ? {} : {allowLoopbackHttp: config.allowLoopbackHttp})});
  const binding = {role: "runtime" as const, profile: "durable-v1" as const, projectId: config.projectId, reviewSessionId: config.reviewSessionId, origin: config.origin};
  const authentication = resolveTrustedDevelopmentHost({
    allowLanHttp,
    ...(config.basePath === undefined ? {} : {basePath: config.basePath}), binding, ...(options.applicationEntry === undefined ? {} : {applicationEntry: options.applicationEntry}), deadlineMs: 15_000, maxClockSkewMs: AUTHENTICATION_CLOCK_SKEW_MS,
    ...(tokenMode ? {tokenStorageOrigin: config.serverOrigin} : {}),
    authorizeDocument, issueTicket: issuer(tokenMode ? token : config.runtimeCredential),
    pageClient: {allowLanHttp, url: config.clientServerUrl, issueReaderOrigin: config.serverOrigin, binding: {role: "client", profile: "durable-v1", projectId: config.projectId, origin: config.origin}, deadlineMs: 15_000, maxClockSkewMs: AUTHENTICATION_CLOCK_SKEW_MS, authorizeDocument, issueTicket: issuer(tokenMode ? token : config.clientCredential)},
  }, config.runtimeServerUrl, options.framework);
  const {configFile: _file, approvalSocket, accessMode: _mode, applicationEntry: _entry, approvalLifetimeMs: _lifetime, onPendingDocument: _pending, ...toolOptions} = options;
  let approvalServer: Server | undefined;
  let closing: Promise<void> | undefined;
  const dispose = () => {
    authority.dispose();
    if (!closing) {
      const server = approvalServer;
      approvalServer = undefined;
      closing = server ? new Promise<void>(done => server.close(() => done())) : Promise.resolve();
    }
    return closing;
  };
  const host: Plugin = {
    name: "@dancingai/remote-development-host",
    apply: "serve",
    config() { return {server: {strictPort: true, cors: false, fs: {deny: [".env", ".env.*", "*.{crt,pem}", "**/.git/**", configFile]}}}; },
    configResolved(vite) {
      const inside = (path: string) => {const part = relative(vite.root, resolve(path)); return !part.startsWith("..") && !isAbsolute(part);};
      if (inside(configFile) || (approvalSocket !== undefined && inside(approvalSocket))) throw new TypeError("Remote credentials and approval socket must be outside the Vite root");
      const origin = new URL(config.origin);
      if (String(vite.server.port) !== origin.port) throw new TypeError("Vite port must match the approved development origin");
    },
    async configureServer(server) {
      if (closing) { await closing; closing = undefined; authority = createAuthority(); }
      if (approvalMode) approvalServer = await listenForDocumentApproval(approvalSocket!, authority);
      server.httpServer?.once("close", dispose);
    },
    closeBundle: dispose,
  };
  return {plugins: [host, createVitePlugin({...toolOptions, authentication, serverUrl: config.runtimeServerUrl})]};
}
