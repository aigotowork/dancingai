/** Native transport locations. Hosts select the mount; paths never confer authority. */
import { z } from "zod";
import { RPC_METHODS } from "../transport/catalog.js";
import type { SaasMethod } from "./model.js";

/** Canonical path segments only; reject URL normalization, encoded separators and dot aliases. */
export function normalizeInspectionBasePath(value: string = "/"): string {
  if (typeof value !== "string" || value.length > 2048 ||
    !/^\/(?:[A-Za-z0-9._~-]+\/)*[A-Za-z0-9._~-]*$/.test(value) ||
    value.split("/").some(segment => segment === "." || segment === ".."))
    throw new TypeError("Invalid Inspection basePath");
  return value.endsWith("/") ? value : `${value}/`;
}

export const InspectionPathConfigurationSchema = z.object({
  basePath: z.string().refine(value => {
    try { return normalizeInspectionBasePath(value) === value; } catch { return false; }
  }),
}).strict();
export type InspectionPathConfiguration = z.infer<typeof InspectionPathConfigurationSchema>;

/** Every entry uses POST + exact RpcRequest body / RpcResponse output; path determines method. */
export const SAAS_HTTP_ROUTES = {
  "/api/v1/connection-tickets": RPC_METHODS.issueConnectionTicket,
  "/api/v1/projects/create": RPC_METHODS.createProject,
  "/api/v1/projects/get": RPC_METHODS.getProject,
  "/api/v1/projects/set-status": RPC_METHODS.setProjectStatus,
  "/api/v1/project-credentials/get": RPC_METHODS.getProjectCredential,
  "/api/v1/project-credentials/list": RPC_METHODS.listProjectCredentials,
  "/api/v1/project-credentials/issuance": RPC_METHODS.getCredentialIssuance,
  "/api/v1/project-credentials/create": RPC_METHODS.createProjectCredential,
  "/api/v1/project-credentials/rotate": RPC_METHODS.rotateProjectCredential,
  "/api/v1/project-credentials/revoke": RPC_METHODS.revokeProjectCredential,
  "/api/v1/review-sessions/create": RPC_METHODS.createReviewSession,
  "/api/v1/review-sessions/list": RPC_METHODS.listReviewSessions,
  "/api/v1/review-sessions/get": RPC_METHODS.getReviewSession,
  "/api/v1/review-sessions/complete": RPC_METHODS.completeReviewSession,
  "/api/v1/review-sessions/issues": RPC_METHODS.getReviewIssues,
  "/api/v1/review-sessions/trace": RPC_METHODS.getReviewTrace,
  "/api/v1/review-sessions/timeline": RPC_METHODS.getReviewTimeline,
  "/api/v1/issue-assets/persist": RPC_METHODS.persistIssueScreenshot,
  "/api/v1/issue-assets/get": RPC_METHODS.getIssueAsset,
  "/api/v1/issue-assets/read": RPC_METHODS.readIssueAsset,
  "/api/v1/issue-assets/remove": RPC_METHODS.removeIssueAsset,
} as const;

export interface InspectionPaths extends InspectionPathConfiguration {
  readonly health: string;
  readonly devtools: string;
  readonly devtoolsBase: string;
  readonly apiBase: string;
  readonly runtime: string;
  readonly client: string;
  readonly httpRoutes: Readonly<Record<string, SaasMethod>>;
}

/** One immutable projection for claims, dispatch, ticket issuance and browser consumers. */
export function createInspectionPaths(basePath: string = "/"): Readonly<InspectionPaths> {
  const base = normalizeInspectionBasePath(basePath);
  return Object.freeze({
    basePath: base,
    health: `${base}health`,
    devtools: `${base}devtools`,
    devtoolsBase: `${base}devtools/`,
    apiBase: `${base}api/`,
    runtime: `${base}runtime`,
    client: `${base}client`,
    httpRoutes: Object.freeze(Object.fromEntries(Object.entries(SAAS_HTTP_ROUTES).map(
      ([path, method]) => [`${base}${path.slice(1)}`, method],
    ))),
  });
}

/** Validate the mounted HTTP ticket route and recover only its canonical base. */
export function inspectionHttpBasePath(path: string, route: "connection-tickets"): string {
  const suffix = route === "connection-tickets" ? "/api/v1/connection-tickets" : "";
  if (!path.endsWith(suffix)) throw new TypeError("Invalid Inspection HTTP endpoint");
  const rawBase = path.slice(0, -suffix.length) || "/";
  const basePath = normalizeInspectionBasePath(rawBase);
  if (createInspectionPaths(basePath).httpRoutes[path] !== RPC_METHODS.issueConnectionTicket)
    throw new TypeError("Invalid Inspection HTTP endpoint");
  return basePath;
}

/** Recover a canonical role path. Pass the original string before URL serialization removes aliases. */
export function inspectionWebSocketBasePath(endpoint: string, role: "runtime" | "client"): string {
  const url = new URL(endpoint);
  const rawPath = /^wss?:\/\/[^/?#]+(\/[^?#]*)?$/.exec(endpoint)?.[1] ?? "/";
  if (!["ws:", "wss:"].includes(url.protocol) || url.username || url.password || url.search || url.hash ||
    rawPath !== url.pathname || !url.pathname.endsWith(`/${role}`))
    throw new TypeError("Invalid Inspection WebSocket endpoint");
  const basePath = normalizeInspectionBasePath(url.pathname.slice(0, -role.length));
  if (createInspectionPaths(basePath)[role] !== url.pathname)
    throw new TypeError("Invalid Inspection WebSocket role path");
  return basePath;
}

/** Compose from a trusted exact HTTP(S) origin and a neutral mount; never use request Host headers. */
export function inspectionWebSocketUrl(origin: string, role: "runtime" | "client", basePath: string = "/"): string {
  const url = new URL(origin);
  if (url.origin !== origin || !["https:", "http:"].includes(url.protocol))
    throw new TypeError("Inspection requires an exact HTTP origin");
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  url.pathname = createInspectionPaths(basePath)[role];
  return url.href;
}
