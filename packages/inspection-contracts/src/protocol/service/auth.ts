import {checkRuntimeSessionConstraints, checkRuntimeRegistrationConstraints} from "../transport/foundation.js";
import {SaasBindingSchema, SaasProfileSchema, AuthenticateParamsSchema} from "../schema/service.js";
/** Ticket/bootstrap and authenticated publication guards; no credential verification or clocks. */

import { equalReviewJson } from "../review/validation.js";
import { PROTOCOL_VERSION, RPC_METHODS, SAAS_CLIENT_METHODS } from "../transport/catalog.js";
import {
  isRuntimeRegistration,
  isRuntimeSession,
  type RuntimeRegistration,
} from "../transport/foundation.js";
import type {
  AuthenticatedRuntimeSession,
  AuthenticateParams,
  AuthenticateResult,
  ConnectionTicketResult,
  SaasBinding,
  SaasProfile,
  SaasResultContext,
} from "./model.js";
import { isSaasOrigin } from "./origin.js";
import { data, id, optional, record, secret, time } from "./validation.js";

export const CONNECTION_TICKET_TTL_MS = 30_000;
/** Maximum cross-host issuance/authentication clock skew; never extends expiresAt. */
export const AUTHENTICATION_CLOCK_SKEW_MS = 1000;
export const AUTHENTICATION_DEADLINE_MS = 5_000;
export const MAX_AUTHENTICATED_SESSIONS = 100;

export function checkSaasProfileConstraints(value: unknown): value is SaasProfile {
  return value === "authenticated-v1" || value === "durable-v1";
}
export function checkSaasBindingConstraints(value: unknown): value is SaasBinding {
  if (
    !record(value, [
      "profile",
      "role",
      "projectId",
      "origin",
      "reviewSessionId",
      "targetSessionId",
    ]) ||
    !checkSaasProfileConstraints(value.profile) ||
    !id(value.projectId) ||
    !(value.origin === null || isSaasOrigin(value.origin, value.role))
  )
    return false;
  if (value.role === "client")
    return !Object.hasOwn(value, "reviewSessionId") && optional(value, "targetSessionId", id);
  return (
    value.role === "runtime" &&
    !Object.hasOwn(value, "targetSessionId") &&
    (value.profile === "durable-v1"
      ? id(value.reviewSessionId)
      : optional(value, "reviewSessionId", id))
  );
}
export function isConnectionTicketResult(
  value: unknown,
  params: SaasBinding,
): value is ConnectionTicketResult {
  return (
    checkSaasBindingConstraints(params) &&
    record(value, ["binding", "ticket", "issuedAt", "expiresAt"]) &&
    checkSaasBindingConstraints(value.binding) &&
    equalReviewJson(value.binding, params) &&
    secret(value.ticket) &&
    time(value.issuedAt) &&
    time(value.expiresAt) &&
    value.expiresAt === value.issuedAt + CONNECTION_TICKET_TTL_MS
  );
}
export function checkAuthenticateParamsConstraints(value: unknown): value is AuthenticateParams {
  return (
    record(value, ["protocolVersion", "profile", "role", "ticket"]) &&
    value.protocolVersion === PROTOCOL_VERSION &&
    checkSaasProfileConstraints(value.profile) &&
    (value.role === "runtime" || value.role === "client") &&
    secret(value.ticket)
  );
}
export function isAuthenticateResult(
  value: unknown,
  params: AuthenticateParams,
  binding: SaasBinding,
): value is AuthenticateResult {
  if (
    !checkAuthenticateParamsConstraints(params) ||
    !checkSaasBindingConstraints(binding) ||
    binding.role !== params.role ||
    binding.profile !== params.profile ||
    !record(value, ["binding", "authenticatedAt", "expiresAt", "methods"]) ||
    !checkSaasBindingConstraints(value.binding) ||
    !equalReviewJson(value.binding, binding) ||
    !time(value.authenticatedAt) ||
    !time(value.expiresAt) ||
    value.expiresAt <= value.authenticatedAt ||
    !Array.isArray(value.methods) ||
    value.methods.length > SAAS_CLIENT_METHODS.length ||
    new Set(value.methods).size !== value.methods.length
  )
    return false;
  const allowed: readonly string[] =
    binding.role === "runtime" ? [RPC_METHODS.registerAuthenticatedRuntime] : SAAS_CLIENT_METHODS;
  return value.methods.every((method) => typeof method === "string" && allowed.includes(method));
}
export function isAuthenticatedRuntimeSession(
  value: unknown,
  context: SaasResultContext,
  registration?: RuntimeRegistration,
): value is AuthenticatedRuntimeSession {
  if (
    !id(context.projectId) ||
    !record(value, ["binding", "session"]) ||
    !checkSaasBindingConstraints(value.binding) ||
    value.binding.role !== "runtime" ||
    value.binding.projectId !== context.projectId ||
    !checkRuntimeSessionConstraints(value.session) ||
    value.session.projectId !== context.projectId
  )
    return false;
  if (context.binding) {
    if (
      !checkSaasBindingConstraints(context.binding) ||
      context.binding.projectId !== context.projectId ||
      context.binding.profile !== value.binding.profile
    )
      return false;
    if (context.binding.role === "runtime" && !equalReviewJson(value.binding, context.binding))
      return false;
    if (
      context.binding.role === "client" &&
      context.binding.targetSessionId &&
      value.session.id !== context.binding.targetSessionId
    )
      return false;
  }
  return (
    registration === undefined ||
    (checkRuntimeRegistrationConstraints(registration) &&
      value.session.appName === registration.appName &&
      value.session.route === registration.route &&
      value.session.url === registration.url)
  );
}
export function isAuthenticatedSessionList(
  value: unknown,
  context: SaasResultContext,
): value is { sessions: AuthenticatedRuntimeSession[] } {
  return (
    !!context.binding &&
    context.binding.role === "client" &&
    checkSaasBindingConstraints(context.binding) &&
    record(value, ["sessions"]) &&
    Array.isArray(value.sessions) &&
    value.sessions.length <= MAX_AUTHENTICATED_SESSIONS &&
    value.sessions.every((session) => isAuthenticatedRuntimeSession(session, context)) &&
    new Set(value.sessions.map((session) => session.session.id)).size === value.sessions.length
  );
}
/** Validate first: callers provide trusted wall-clock time; this helper never reads a clock. */
export function isConnectionTicketCurrent(ticket: ConnectionTicketResult, now: number): boolean {
  return (
    data(ticket) &&
    isConnectionTicketResult(ticket, ticket.binding) &&
    time(now) &&
    ticket.issuedAt <= now &&
    now < ticket.expiresAt
  );
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isSaasBinding(value: unknown): value is SaasBinding {
  try {return checkSaasBindingConstraints(value) && SaasBindingSchema.safeParse(value).success;} catch {return false;}
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isSaasProfile(value: unknown): value is SaasProfile {
  try {return checkSaasProfileConstraints(value) && SaasProfileSchema.safeParse(value).success;} catch {return false;}
}

/** Public guard derives from the native value schema; original safety constraints stay attached. */
export function isAuthenticateParams(value: unknown): value is AuthenticateParams {
  try {return checkAuthenticateParamsConstraints(value) && AuthenticateParamsSchema.safeParse(value).success;} catch {return false;}
}
