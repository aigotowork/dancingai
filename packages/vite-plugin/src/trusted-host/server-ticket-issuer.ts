import { randomUUID } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import { TicketCredentialRefused } from "./issuer-error.js";
import {
  AUTHENTICATION_CLOCK_SKEW_MS,
  isPrivateNetworkOrigin,
  type ConnectionTicketResult,
  isConnectionTicketCurrent,
  isConnectionTicketResult,
  isSaasBinding,
  isSaasResponse,
  createInspectionPaths,
  type SaasBinding,
} from "@dancingai/inspection-contracts/protocol";

/** Node-only HTTP authority. Credentials must never enter generated/browser source. */
export interface ServerTicketIssuerOptions {
  readonly basePath?: string;
  readonly serverOrigin: string;
  readonly credential: string;
  readonly allowLoopbackHttp?: boolean;
  readonly allowLanHttp?: boolean;
  readonly deadlineMs?: number;
  /** Bounded cross-host issuance skew; future tickets wait locally, expiry is never extended. */
  readonly maxClockSkewMs?: number;
}
export interface ServerTicketRequest {
  readonly binding: SaasBinding;
  readonly signal: AbortSignal;
}
export type ServerTicketIssuer = (request: ServerTicketRequest) => Promise<ConnectionTicketResult>;

/** Obtain one fresh, correlated Protocol ticket through the accepted Server HTTP route. */
export function createServerTicketIssuer(options: ServerTicketIssuerOptions): ServerTicketIssuer {
  const failure = () => new Error("DancingAI ticket issuer unavailable");
  let origin: URL;
  try {
    origin = new URL(options.serverOrigin);
  } catch {
    throw failure();
  }
  const deadlineMs = options.deadlineMs ?? 5_000;
  const maxClockSkewMs = options.maxClockSkewMs ?? 0;
  if (
    origin.origin !== options.serverOrigin ||
    (origin.protocol !== "https:" &&
      !(
        origin.protocol === "http:" && (options.allowLoopbackHttp === true && ["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname) || options.allowLanHttp === true && isPrivateNetworkOrigin(origin.origin))
      )) ||
    typeof options.credential !== "string" ||
    !/^[\x21-\x7e]{16,4096}$/.test(options.credential) ||
    !Number.isInteger(deadlineMs) ||
    deadlineMs < 50 ||
    deadlineMs > 15_000 ||
    !Number.isInteger(maxClockSkewMs) || maxClockSkewMs < 0 || maxClockSkewMs > AUTHENTICATION_CLOCK_SKEW_MS
  )
    throw failure();
  const credential = options.credential;
  const route = Object.entries(createInspectionPaths(options.basePath).httpRoutes).find(
    ([, method]) => method === "server.issue_connection_ticket",
  )?.[0];
  if (!route) throw failure();
  const url = new URL(route, origin).href;
  let active = 0;
  return async ({ binding: input, signal: parent }) => {
    if (parent.aborted || !isSaasBinding(input) || active >= 32) throw failure();
    const binding = Object.freeze({ ...input });
    const controller = new AbortController();
    const abort = () => controller.abort();
    parent.addEventListener("abort", abort, { once: true });
    const timer = setTimeout(abort, deadlineMs);
    const startedAt = Date.now();
    const request = {
      type: "request" as const,
      id: randomUUID(),
      method: "server.issue_connection_ticket" as const,
      params: binding,
    };
    active++;
    try {
      const response = await fetch(url, {
        method: "POST",
        redirect: "error",
        cache: "no-store",
        signal: controller.signal,
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${credential}` },
        body: JSON.stringify(request),
      });
      if (response.status === 401 || response.status === 403) throw new TicketCredentialRefused();
      if (
        !response.ok ||
        response.headers.get("content-type")?.split(";")[0] !== "application/json" ||
        !response.body
      )
        throw failure();
      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      let size = 0;
      let value: unknown;
      try {
        while (!controller.signal.aborted) {
          const part = await reader.read();
          if (part.done) break;
          size += part.value.byteLength;
          if (size > 8192) throw failure();
          chunks.push(part.value);
        }
        if (controller.signal.aborted) throw failure();
        value = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      } finally {
        void reader.cancel().catch(() => undefined);
      }
      if (
        !isSaasResponse(value, request, { projectId: binding.projectId, binding }) ||
        !("result" in value) ||
        !isConnectionTicketResult(value.result, binding) ||
        value.result.issuedAt < startedAt - maxClockSkewMs ||
        value.result.issuedAt > Date.now() + maxClockSkewMs ||
        parent.aborted ||
        controller.signal.aborted
      )
        throw failure();
      // Wait out a small upstream clock lead instead of widening browser/Protocol
      // guards or rewriting a signed authority's timestamps. Original deadline applies.
      while (value.result.issuedAt > Date.now())
        await wait(value.result.issuedAt - Date.now(), undefined, {signal: controller.signal});
      if (!isConnectionTicketCurrent(value.result, Date.now()) || parent.aborted || controller.signal.aborted)
        throw failure();
      return {
        binding,
        ticket: value.result.ticket,
        issuedAt: value.result.issuedAt,
        expiresAt: value.result.expiresAt,
      };
    } catch (error) {
      if (error instanceof TicketCredentialRefused) throw error;
      throw failure();
    } finally {
      clearTimeout(timer);
      parent.removeEventListener("abort", abort);
      controller.abort();
      active--;
    }
  };
}
