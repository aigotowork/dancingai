import {
  AUTHENTICATION_CLOCK_SKEW_MS,  type AuthenticateParams,
  isConnectionTicketCurrent,
  isConnectionTicketResult,
  isSaasBinding,
  isPrivateNetworkOrigin,
  inspectionWebSocketBasePath,
  isSaasResponse,
  PROTOCOL_VERSION,
  RPC_METHODS,
} from "@dancingai/inspection-contracts/protocol";
import { DevtoolsTransportError, type DevtoolsTransportFailure } from "../contracts.js";
import type {
  DevtoolsAuthenticatedAuthority,
  DevtoolsAuthenticationFailureReason,
  DevtoolsAuthenticationOptions,
} from "./contracts.js";

export interface PreparedTicket {
  readonly params: AuthenticateParams;
  readonly issuedAt: number;
  readonly expiresAt: number;
}

/** Settle cancellation locally even when a host supplier ignores its AbortSignal. */
export async function acquireFreshTicket(
  options: DevtoolsAuthenticationOptions,
  signal: AbortSignal,
): Promise<PreparedTicket> {
  const value = await new Promise<unknown>((resolve, reject) => {
    const abort = (): void => {
      signal.removeEventListener("abort", abort);
      reject(new DevtoolsTransportError(authenticationFailure("ticket-acquisition")));
    };
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) {
      abort();
      return;
    }
    try {
      Promise.resolve(options.acquireTicket({ binding: options.binding, signal })).then(
        (result) => {
          signal.removeEventListener("abort", abort);
          resolve(result);
        },
        abort,
      );
    } catch {
      abort();
    }
  });
  if (signal.aborted) throw new DevtoolsTransportError(authenticationFailure("ticket-acquisition"));
  return prepareTicket(value, options);
}

/** Capture separately trusted scope before invoking the broker or opening the socket. */
export function captureAuthentication(
  options: DevtoolsAuthenticationOptions,
  endpoint: string,
): DevtoolsAuthenticationOptions {
  if (
    !options ||
    !isSaasBinding(options.binding) ||
    options.binding.role !== "client" ||
    options.binding.origin === null ||
    typeof options.acquireTicket !== "function"
  ) {
    throw new TypeError(
      "DevTools authentication requires a trusted browser client binding and supplier",
    );
  }
  const binding = Object.freeze({ ...options.binding });
  const url = new URL(endpoint);
  const origin = new URL(binding.origin);
  inspectionWebSocketBasePath(endpoint, "client");
  const loopback = (host: string): boolean =>
    host === "localhost" || host === "127.0.0.1" || host === "[::1]";
  const local =
    url.protocol === "ws:" &&
    loopback(url.hostname) &&
    origin.protocol === "http:" &&
    loopback(origin.hostname);
  const lan = options.allowLanHttp === true && url.protocol === "ws:" && origin.protocol === "http:" && isPrivateNetworkOrigin(url.origin.replace(/^ws/, "http")) && isPrivateNetworkOrigin(origin.origin);
  if (
    (url.protocol !== "wss:" && !local && !lan) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    (globalThis.location && globalThis.location.origin !== binding.origin)
  ) {
    throw new TypeError("DevTools authenticated endpoint or browser origin is not permitted");
  }
  return Object.freeze({ binding, allowLanHttp: options.allowLanHttp === true, acquireTicket: options.acquireTicket });
}

export function prepareTicket(
  value: unknown,
  options: DevtoolsAuthenticationOptions,
): PreparedTicket {
  if (
    !isConnectionTicketResult(value, options.binding) ||
    !isConnectionTicketCurrent(value, Date.now())
  ) {
    throw new DevtoolsTransportError(authenticationFailure("invalid-ticket"));
  }
  return {
    params: {
      protocolVersion: PROTOCOL_VERSION,
      profile: options.binding.profile,
      role: "client",
      ticket: value.ticket,
    },
    issuedAt: value.issuedAt,
    expiresAt: value.expiresAt,
  };
}

export function readAuthenticationResponse(
  message: unknown,
  requestId: string,
  ticket: PreparedTicket,
  options: DevtoolsAuthenticationOptions,
  generation: number,
): DevtoolsAuthenticatedAuthority {
  const request = {
    type: "request" as const,
    id: requestId,
    method: RPC_METHODS.authenticate,
    params: ticket.params,
  };
  if (
    !isSaasResponse(message, request, {
      projectId: options.binding.projectId,
      binding: options.binding,
    })
  ) {
    throw new DevtoolsTransportError(authenticationFailure("invalid-response"));
  }
  if (!message.ok) {
    throw new DevtoolsTransportError({
      ...authenticationFailure("rejected"),
      code: message.error.code,
      provenance: "remote-protocol",
    });
  }
  const result = message.result;
  const now = Date.now();
  if (
    !result ||
    result.authenticatedAt < ticket.issuedAt ||
    result.authenticatedAt >= ticket.expiresAt ||
    result.authenticatedAt > now + AUTHENTICATION_CLOCK_SKEW_MS ||
    result.expiresAt <= now ||
    !result.methods.includes(RPC_METHODS.listAuthenticatedSessions)
  ) {
    throw new DevtoolsTransportError(authenticationFailure("invalid-response"));
  }
  return Object.freeze({
    generation,
    binding: options.binding,
    authenticatedAt: result.authenticatedAt,
    expiresAt: result.expiresAt,
    methods: Object.freeze([...result.methods]),
  });
}

export function authenticationFailure(
  reason: DevtoolsAuthenticationFailureReason,
): DevtoolsTransportFailure {
  return {
    code: reason === "deadline" ? "REQUEST_TIMEOUT" : "CONNECTION_CLOSED",
    message: "DevTools authentication is unavailable",
    provenance: "transport",
    stage: "authentication",
    authenticationReason: reason,
  };
}
