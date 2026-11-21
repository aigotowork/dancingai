import { createHash } from "node:crypto";
import { TicketCredentialRefused } from "./issuer-error.js";
import type { IncomingMessage, ServerResponse } from "node:http";
import {
  isConnectionTicketCurrent,
  isPrivateNetworkOrigin,
  isConnectionTicketResult,
  type SaasBinding,
} from "@dancingai/inspection-contracts/protocol";
import type { ResolvedTrustedDevelopmentHost } from "./contracts.js";

export const TRUSTED_TICKET_PATH = "/__dancingai/connection-ticket";
export interface TrustedDevelopmentBroker {
  middleware(request: IncomingMessage, response: ServerResponse, next: () => void): void;
  dispose(): void;
}

/** Own bounded host work; ignored port cancellation retains a capacity reservation. */
export function createTrustedDevelopmentBroker(
  options: ResolvedTrustedDevelopmentHost,
): TrustedDevelopmentBroker {
  return createBoundedTicketBroker(options, TRUSTED_TICKET_PATH);
}

/** Shared enforcement only; callers independently validate and capture role-specific authority. */
export function createBoundedTicketBroker<T extends SaasBinding & { readonly origin: string }>(
  options: {
    readonly binding: T;
    readonly allowLanHttp?: boolean;
    readonly deadlineMs: number;
    readonly maxConcurrent: number;
    readonly maxClockSkewMs?: number;
    authorizeDocument(request: {
      request: IncomingMessage;
      documentId: string;
      binding: T;
      signal: AbortSignal;
    }): boolean | Promise<boolean>;
    issueTicket(request: { binding: T; signal: AbortSignal }): Promise<unknown>;
  },
  path: string,
  extension?: { readonly brokerOrigin: string },
): TrustedDevelopmentBroker {
  const active = new Set<AbortController>();
  const documents = new Map<string, AbortController>();
  const seenTickets = new Map<string, number>();
  const host = new URL(extension?.brokerOrigin ?? options.binding.origin).host;
  let disposed = false;

  async function run(
    request: IncomingMessage,
    response: ServerResponse,
    documentId: string,
    controller: AbortController,
  ): Promise<void> {
    const { signal } = controller;
    const startedAt = Date.now();
    const abort = () => controller.abort();
    const refuseAborted = () => {
      reply(response, 503);
      request.destroy();
    };
    const timer = setTimeout(abort, options.deadlineMs);
    request.once("aborted", abort);
    response.once("close", abort);
    signal.addEventListener("abort", refuseAborted, { once: true });
    const context = { request, documentId, binding: options.binding, signal };
    try {
      await readEmptyBody(request, signal);
      if (signal.aborted) return;
      if ((await options.authorizeDocument(context)) !== true) {
        reply(response, 403);
        return;
      }
      if (signal.aborted) return;
      documents.get(documentId)?.abort();
      documents.set(documentId, controller);
      const result = await options.issueTicket({ binding: options.binding, signal });
      if (signal.aborted) return;
      if (
        !isConnectionTicketResult(result, options.binding) ||
        !isConnectionTicketCurrent(result, Date.now()) ||
        result.issuedAt < startedAt - (options.maxClockSkewMs ?? 0)
      ) {
        reply(response, 502);
        return;
      }
      // Copy before awaiting another host port; a mutable upstream object cannot change authority.
      const ticket = {
        binding: options.binding,
        ticket: result.ticket,
        issuedAt: result.issuedAt,
        expiresAt: result.expiresAt,
      };
      const digest = createHash("sha256").update(ticket.ticket).digest("hex");
      if (seenTickets.has(digest)) {
        reply(response, 502);
        return;
      }
      seenTickets.set(digest, ticket.expiresAt);
      if ((await options.authorizeDocument(context)) !== true) {
        reply(response, 403);
        return;
      }
      if (signal.aborted) return;
      if (!isConnectionTicketCurrent(ticket, Date.now())) {
        reply(response, 502);
        return;
      }
      reply(response, 200, ticket);
    } catch (error) {
      reply(response, signal.aborted ? 503 : error instanceof TicketCredentialRefused ? 401 : 502);
    } finally {
      clearTimeout(timer);
      request.removeListener("aborted", abort);
      response.removeListener("close", abort);
      signal.removeEventListener("abort", refuseAborted);
      active.delete(controller);
      if (documents.get(documentId) === controller) documents.delete(documentId);
    }
  }

  return {
    middleware(request, response, next) {
      if (request.url?.split("?")[0] !== path) {
        next();
        return;
      }
      response.setHeader("Cache-Control", "no-store");
      response.setHeader("X-Content-Type-Options", "nosniff");
      if (!extension) response.setHeader("Cross-Origin-Resource-Policy", "same-origin");
      if (disposed) {
        reply(response, 503);
        return;
      }
      if (request.method !== "POST") {
        reply(response, 405);
        return;
      }
      const documentId = singleHeader(
        request,
        extension ? "x-dancingai-extension-instance" : "x-dancingai-document",
      );
      const plainLan = !extension && options.allowLanHttp === true && options.binding.origin.startsWith("http:") && isPrivateNetworkOrigin(options.binding.origin);
      const metadata = (name: string, expected: string) => singleHeader(request, name) === expected || plainLan && singleHeader(request, name) === undefined;
      if (
        request.url !== path ||
        singleHeader(request, "origin") !== options.binding.origin ||
        singleHeader(request, "host") !== host ||
        !metadata("sec-fetch-site", extension ? "none" : "same-origin") ||
        !metadata("sec-fetch-mode", extension ? "cors" : "same-origin") ||
        (extension &&
          (singleHeader(request, "cookie") !== undefined ||
            singleHeader(request, "authorization") !== undefined)) ||
        !metadata("sec-fetch-dest", "empty") ||
        singleHeader(request, "content-type") !== "application/json" ||
        singleHeader(request, "content-encoding") !== undefined ||
        !documentId ||
        !/^[a-f0-9-]{36}$/.test(documentId)
      ) {
        reply(response, 403);
        return;
      }
      const length = singleHeader(request, "content-length");
      if (length !== undefined && (!/^\d+$/.test(length) || Number(length) > 64)) {
        reply(response, 413);
        return;
      }
      for (const [digest, expiry] of seenTickets)
        if (expiry <= Date.now()) seenTickets.delete(digest);
      if (active.size >= options.maxConcurrent || seenTickets.size + active.size >= 256) {
        reply(response, 429);
        return;
      }
      const controller = new AbortController();
      active.add(controller);
      void run(request, response, documentId, controller);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const controller of active) controller.abort();
      documents.clear();
      seenTickets.clear();
    },
  };
}

function singleHeader(request: IncomingMessage, name: string): string | undefined {
  let count = 0;
  for (let index = 0; index < request.rawHeaders.length; index += 2)
    if (request.rawHeaders[index]?.toLowerCase() === name) count += 1;
  const value = request.headers[name];
  return count === 1 && typeof value === "string" ? value : undefined;
}

function reply(response: ServerResponse, status: number, result?: unknown): void {
  if (response.writableEnded || response.destroyed) return;
  response.statusCode = status;
  response.setHeader("Content-Type", "application/json");
  response.end(
    JSON.stringify(status === 200 ? result : { error: "Trusted development ticket unavailable" }),
  );
}

function readEmptyBody(request: IncomingMessage, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    let body = "";
    let size = 0;
    const cleanup = () => {
      request.removeListener("data", data);
      request.removeListener("end", end);
      request.removeListener("error", fail);
      signal.removeEventListener("abort", fail);
    };
    const fail = () => {
      cleanup();
      reject(new Error("Invalid broker request"));
    };
    const data = (chunk: Buffer) => {
      size += chunk.length;
      if (size > 64) {
        fail();
        request.destroy();
        return;
      }
      body += chunk.toString("utf8");
    };
    const end = () => {
      cleanup();
      if (body === "{}") resolve();
      else reject(new Error("Invalid broker request"));
    };
    if (signal.aborted) {
      fail();
      return;
    }
    request.on("data", data);
    request.once("end", end);
    request.once("error", fail);
    signal.addEventListener("abort", fail, { once: true });
  });
}
