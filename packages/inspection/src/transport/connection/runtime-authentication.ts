import {
  AUTHENTICATION_CLOCK_SKEW_MS,  type AuthenticateParams,
  type ConnectionTicketResult,
  isAuthenticatedRuntimeSession,
  isAuthenticateResult,
  isConnectionTicketCurrent,
  isConnectionTicketResult,
  isSaasBinding,
  RPC_METHODS,
  type RuntimeRegistration,
  type RuntimeSession,
} from "@dancingai/inspection-contracts/protocol";
import type {
  RuntimeWsAuthenticatedBinding,
  RuntimeWsAuthenticatedState,
  RuntimeWsAuthentication,
} from "../contracts.js";

/** Validate trusted broker data before constructing scope-dependent producers; never authenticates its delivery channel. */
export function prepareRuntimeWsAuthentication(
  ticket: unknown,
  expectedBinding: RuntimeWsAuthenticatedBinding,
): RuntimeWsAuthentication {
  if (
    !isSaasBinding(expectedBinding) ||
    expectedBinding.role !== "runtime" ||
    !isConnectionTicketResult(ticket, expectedBinding) ||
    !isConnectionTicketCurrent(ticket, Date.now())
  ) {
    throw new TypeError("Invalid or expired runtime authentication bootstrap");
  }
  const binding = Object.freeze({ ...expectedBinding });
  return Object.freeze({
    binding,
    ticket: Object.freeze({ ...ticket, binding }),
  });
}

/** Internal handshake policy only; the connection owns socket state, timers and correlation. */
export function acceptRuntimeAuthentication(
  result: unknown,
  params: AuthenticateParams,
  ticket: Readonly<ConnectionTicketResult>,
): RuntimeWsAuthenticatedState {
  const now = Date.now();
  if (
    !isAuthenticateResult(result, params, ticket.binding) ||
    result.binding.role !== "runtime" ||
    result.authenticatedAt < ticket.issuedAt ||
    result.authenticatedAt >= ticket.expiresAt ||
    result.authenticatedAt > now + AUTHENTICATION_CLOCK_SKEW_MS ||
    result.expiresAt <= now ||
    !result.methods.includes(RPC_METHODS.registerAuthenticatedRuntime)
  ) {
    throw new Error("Server returned an invalid runtime authentication result");
  }
  return Object.freeze({
    binding: Object.freeze({ ...result.binding }),
    authenticatedAt: result.authenticatedAt,
    expiresAt: result.expiresAt,
  });
}

export function acceptAuthenticatedRegistration(
  result: unknown,
  authentication: RuntimeWsAuthenticatedState,
  registration: RuntimeRegistration,
): RuntimeSession {
  if (
    authentication.expiresAt <= Date.now() ||
    !isAuthenticatedRuntimeSession(
      result,
      { projectId: authentication.binding.projectId, binding: authentication.binding },
      registration,
    )
  ) {
    throw new Error("Server returned an invalid authenticated runtime session");
  }
  return { ...result.session };
}
