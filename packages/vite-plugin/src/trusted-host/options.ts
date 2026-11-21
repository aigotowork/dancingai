import { AUTHENTICATION_CLOCK_SKEW_MS, isSaasBinding, isPrivateNetworkOrigin, inspectionWebSocketBasePath, normalizeInspectionBasePath } from "@dancingai/inspection-contracts/protocol";
import { validateApplicationEntryOption } from "../application-entry/root-relative-entry.js";
import type { ResolvedTrustedDevelopmentHost, TrustedDevelopmentHostOptions } from "./contracts.js";

/** Validate and snapshot configuration without invoking either trusted port. */
export function resolveTrustedDevelopmentHost(
  options: TrustedDevelopmentHostOptions,
  serverUrl: string | undefined,
  framework: "vite" | "vinext" = "vite",
): ResolvedTrustedDevelopmentHost {
  if (
    !options ||
    !isSaasBinding(options.binding) ||
    options.binding.role !== "runtime" ||
    options.binding.profile !== "durable-v1" ||
    typeof options.binding.origin !== "string" ||
    typeof options.authorizeDocument !== "function" ||
    typeof options.issueTicket !== "function"
  ) {
    throw new TypeError("authentication requires durable runtime binding and trusted host ports");
  }
  const origin = new URL(options.binding.origin);
  if (origin.origin !== options.binding.origin || !safeProtocol(origin, "http:", "https:", options.allowLanHttp))
    throw new TypeError("authentication requires an exact secure development origin");
  if (typeof serverUrl !== "string")
    throw new TypeError("authentication requires an explicit runtime serverUrl");
  const basePath = inspectionWebSocketBasePath(serverUrl, "runtime");
  if (options.basePath !== undefined && normalizeInspectionBasePath(options.basePath) !== basePath)
    throw new TypeError("authentication basePath must match the Runtime endpoint");
  const runtime = new URL(serverUrl);
  if (
    !safeProtocol(runtime, "ws:", "wss:", options.allowLanHttp) ||
    runtime.username ||
    runtime.password ||
    runtime.search ||
    runtime.hash
  )
    throw new TypeError("authentication requires a secure credential-free Runtime URL");
  if (framework !== "vinext" && typeof options.applicationEntry !== "string")
    throw new TypeError("authentication requires applicationEntry");
  if (framework === "vinext" && options.applicationEntry !== undefined)
    throw new TypeError("vinext owns its application entry");
  if (options.applicationEntry !== undefined)
    validateApplicationEntryOption("authentication.applicationEntry", options.applicationEntry);
  if (options.tokenStorageOrigin !== undefined && options.tokenStorageOrigin !== runtime.origin.replace(/^ws/, "http"))
    throw new TypeError("Token storage origin must match the authenticated Server");
  if (options.pageClient) {
    const client = options.pageClient;
    const endpoint = new URL(client.url);
    if (!isSaasBinding(client.binding) || client.binding.role !== "client" ||
      client.binding.profile !== "durable-v1" || client.binding.projectId !== options.binding.projectId ||
      client.binding.origin !== options.binding.origin || typeof client.authorizeDocument !== "function" ||
      typeof client.issueTicket !== "function" || inspectionWebSocketBasePath(client.url, "client") !== basePath ||
      endpoint.origin !== runtime.origin || endpoint.search || endpoint.hash || endpoint.username || endpoint.password)
      throw new TypeError("authentication.pageClient requires independent matching Client authority");
    if (client.issueReaderOrigin !== undefined && client.issueReaderOrigin !== runtime.origin.replace(/^ws/, "http"))
      throw new TypeError("authentication.pageClient.issueReaderOrigin must match the authenticated Server origin");
  }
  const deadlineMs = options.deadlineMs ?? 10_000;
  const maxConcurrent = options.maxConcurrent ?? 8;
  const maxClockSkewMs = options.maxClockSkewMs ?? 0;
  if (
    !Number.isInteger(deadlineMs) ||
    deadlineMs < 50 ||
    deadlineMs > 15_000 ||
    !Number.isInteger(maxConcurrent) ||
    maxConcurrent < 1 ||
    maxConcurrent > 32 ||
    !Number.isInteger(maxClockSkewMs) || maxClockSkewMs < 0 || maxClockSkewMs > AUTHENTICATION_CLOCK_SKEW_MS
  )
    throw new TypeError("authentication host bounds are invalid");
  return Object.freeze({
    basePath,
    allowLanHttp: options.allowLanHttp === true,
    binding: Object.freeze({ ...options.binding }),
    ...(options.tokenStorageOrigin === undefined ? {} : {tokenStorageOrigin: options.tokenStorageOrigin}),
    ...(options.applicationEntry === undefined ? {} : {applicationEntry: options.applicationEntry}),
    ...(options.pageClient ? {pageClient: Object.freeze({
      ...options.pageClient,
      binding: Object.freeze({...options.pageClient.binding}),
      authorizeDocument: options.pageClient.authorizeDocument.bind(options.pageClient),
      issueTicket: options.pageClient.issueTicket.bind(options.pageClient),
    })} : {}),
    deadlineMs,
    maxConcurrent,
    maxClockSkewMs,
    authorizeDocument: options.authorizeDocument.bind(options),
    issueTicket: options.issueTicket.bind(options),
  });
}

function safeProtocol(url: URL, local: string, secure: string, allowLanHttp = false): boolean {
  return (
    url.protocol === secure ||
    (url.protocol === local && (["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) || allowLanHttp && isPrivateNetworkOrigin(url.origin.replace(/^ws/, "http"))))
  );
}
