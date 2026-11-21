import { createInspectionPaths, SAAS_HTTP_ROUTES } from "./paths.js";
export { SAAS_HTTP_ROUTES } from "./paths.js";
import {checkSaasBindingConstraints, checkAuthenticateParamsConstraints} from "./auth.js";
import {checkRuntimeRegistrationConstraints, isRuntimeRegistration} from "../transport/foundation.js";
/** Authenticated HTTP/WS adapter inventory and strict request/response composition. */
import { RPC_ERROR_CODES, RPC_METHODS, SAAS_CLIENT_METHODS } from "../transport/catalog.js";
import type { RpcResponse } from "../transport/envelope.js";
import type { RpcError } from "../transport/errors.js";
import type { IssueAssetMethodContractMap } from "./asset-model.js";
import { isIssueAssetMethod, isIssueAssetParams, isIssueAssetResult } from "./assets.js";
import {
  isAuthenticatedRuntimeSession,
  isAuthenticatedSessionList,
  isAuthenticateParams,
  isAuthenticateResult,
  isConnectionTicketResult,
  isSaasBinding,
} from "./auth.js";
import { isSaasHistoryParams, isSaasHistoryResult } from "./history.js";
import { isSaasManagementParams, isSaasManagementResult } from "./management.js";
import type { SaasMethod, SaasParams, SaasResult, SaasResultContext } from "./model.js";
import { id, label, record } from "./validation.js";

export type SaasSurface = "http" | "client" | "runtime" | "runtime-auth" | "client-auth";
export type SaasRequest<M extends SaasMethod = SaasMethod> = M extends SaasMethod
  ? { id: string; type: "request"; method: M; params: SaasParams<M> }
  : never;
export type SaasRequestValidation =
  | { ok: true; request: SaasRequest }
  | { ok: false; error: RpcError };

const allMethods: readonly string[] = [
  ...SAAS_CLIENT_METHODS,
  RPC_METHODS.issueConnectionTicket,
  RPC_METHODS.authenticate,
  RPC_METHODS.registerAuthenticatedRuntime,
];
export function isSaasMethod(value: unknown): value is SaasMethod {
  return typeof value === "string" && allMethods.includes(value);
}
export function isSaasParams<M extends SaasMethod>(
  method: M,
  value: unknown,
): value is SaasParams<M> {
  if (isIssueAssetMethod(method)) return isIssueAssetParams(method, value);
  switch (method) {
    case RPC_METHODS.issueConnectionTicket:
      return checkSaasBindingConstraints(value);
    case RPC_METHODS.authenticate:
      return checkAuthenticateParamsConstraints(value);
    case RPC_METHODS.registerAuthenticatedRuntime:
      return (
        record(value, ["role", "protocolVersion", "appName", "route", "url", "userAgent"]) &&
        checkRuntimeRegistrationConstraints(value)
      );
    case RPC_METHODS.listAuthenticatedSessions:
      return record(value, []);
    default:
      return isSaasManagementParams(method, value) || isSaasHistoryParams(method, value);
  }
}
export function validateSaasRequest(value: unknown, surface: SaasSurface): SaasRequestValidation {
  if (
    !record(value, ["id", "type", "method", "params"]) ||
    !id(value.id) ||
    value.type !== "request"
  )
    return invalid(RPC_ERROR_CODES.invalidMessage);
  if (!isSaasMethod(value.method)) return invalid(RPC_ERROR_CODES.methodNotFound);
  if (!surfaceAllows(value.method, surface)) return invalid(RPC_ERROR_CODES.methodNotFound);
  if (!isSaasParams(value.method, value.params)) return invalid(RPC_ERROR_CODES.invalidParams);
  if (
    (surface === "runtime-auth" || surface === "client-auth") &&
    (!isAuthenticateParams(value.params) ||
      value.params.role !== (surface === "runtime-auth" ? "runtime" : "client"))
  )
    return invalid(RPC_ERROR_CODES.invalidParams);
  return { ok: true, request: value as unknown as SaasRequest };
}
export function validateSaasHttpRequest(
  value: unknown,
  verb: string,
  path: string,
  basePath: string = "/",
): SaasRequestValidation {
  const routes = createInspectionPaths(basePath).httpRoutes;
  if (verb !== "POST" || !Object.hasOwn(routes, path))
    return invalid(RPC_ERROR_CODES.methodNotFound);
  const checked = validateSaasRequest(value, "http");
  if (!checked.ok) return checked;
  return checked.request.method === routes[path]
    ? checked
    : invalid(RPC_ERROR_CODES.invalidParams);
}
export function isSaasResult<M extends SaasMethod>(
  method: M,
  value: unknown,
  params: SaasParams<M>,
  context: SaasResultContext,
): value is SaasResult<M> {
  if (
    !isSaasParams(method, params) ||
    (method !== RPC_METHODS.createProject && !id(context.projectId))
  )
    return false;
  if (
    context.binding &&
    (!checkSaasBindingConstraints(context.binding) || context.binding.projectId !== context.projectId)
  )
    return false;
  if (isIssueAssetMethod(method))
    return isIssueAssetResult(
      method,
      value,
      params as IssueAssetMethodContractMap[typeof method]["params"],
      context,
    );
  switch (method) {
    case RPC_METHODS.issueConnectionTicket:
      return (
        checkSaasBindingConstraints(params) &&
        params.projectId === context.projectId &&
        isConnectionTicketResult(value, params)
      );
    case RPC_METHODS.authenticate:
      return (
        !!context.binding &&
        checkAuthenticateParamsConstraints(params) &&
        isAuthenticateResult(value, params, context.binding)
      );
    case RPC_METHODS.registerAuthenticatedRuntime:
      return (
        context.binding?.role === "runtime" &&
        checkRuntimeRegistrationConstraints(params) &&
        isAuthenticatedRuntimeSession(value, context, params)
      );
    case RPC_METHODS.listAuthenticatedSessions:
      return isAuthenticatedSessionList(value, context);
    default:
      return (
        isSaasManagementResult(
          method,
          value,
          params as unknown as Record<string, unknown>,
          context,
        ) ||
        isSaasHistoryResult(method, value, params as unknown as Record<string, unknown>, context)
      );
  }
}
/** Match the originating request ID and family before accepting success or expected failure. */
export function isSaasResponse<M extends SaasMethod>(
  value: unknown,
  request: SaasRequest<M>,
  context: SaasResultContext,
): value is RpcResponse<SaasResult<M>> {
  if (
    !record(request, ["id", "type", "method", "params"]) ||
    !id(request.id) ||
    request.type !== "request" ||
    !isSaasMethod(request.method) ||
    !isSaasParams(request.method, request.params) ||
    !record(value, ["id", "type", "ok", "result", "error"]) ||
    value.id !== request.id ||
    value.type !== "response"
  )
    return false;
  return value.ok === true
    ? !Object.hasOwn(value, "error") &&
        isSaasResult(request.method, value.result, request.params, context)
    : value.ok === false &&
        !Object.hasOwn(value, "result") &&
        isSaasError(value.error) &&
        (value.error.code !== RPC_ERROR_CODES.outcomeUnknown ||
          Object.hasOwn(request.params, "mutationId") ||
          request.method === RPC_METHODS.createProjectCredential ||
          request.method === RPC_METHODS.rotateProjectCredential);
}
function surfaceAllows(method: SaasMethod, surface: SaasSurface): boolean {
  switch (surface) {
    case "http":
      return (Object.values(SAAS_HTTP_ROUTES) as readonly string[]).includes(method);
    case "client":
      return (SAAS_CLIENT_METHODS as readonly string[]).includes(method);
    case "runtime":
      return method === RPC_METHODS.registerAuthenticatedRuntime;
    case "runtime-auth":
    case "client-auth":
      return method === RPC_METHODS.authenticate;
    default:
      return false;
  }
}
function invalid(code: RpcError["code"]): SaasRequestValidation {
  return { ok: false, error: { code, message: "Invalid authenticated Server request" } };
}

/** Exact public failure tuples. Secret/provider detail never belongs in wire data. */
export const SAAS_FAILURES = {
  invalid: {
    code: RPC_ERROR_CODES.invalidParams,
    reason: "invalid-input",
    retry: "never",
    httpStatus: 400,
  },
  unauthenticated: {
    code: RPC_ERROR_CODES.authenticationFailed,
    reason: "credential-invalid",
    retry: "new-connection",
    httpStatus: 401,
  },
  revoked: {
    code: RPC_ERROR_CODES.authenticationFailed,
    reason: "credential-revoked",
    retry: "new-connection",
    httpStatus: 401,
  },
  ticketExpired: {
    code: RPC_ERROR_CODES.authenticationFailed,
    reason: "ticket-expired",
    retry: "new-connection",
    httpStatus: 401,
  },
  expired: {
    code: RPC_ERROR_CODES.authenticationFailed,
    reason: "credential-expired",
    retry: "new-connection",
    httpStatus: 401,
  },
  replayed: {
    code: RPC_ERROR_CODES.authenticationFailed,
    reason: "ticket-replayed",
    retry: "new-connection",
    httpStatus: 401,
  },
  binding: {
    code: RPC_ERROR_CODES.authenticationFailed,
    reason: "binding-mismatch",
    retry: "never",
    httpStatus: 401,
  },
  profile: {
    code: RPC_ERROR_CODES.unsupportedProfile,
    reason: "profile-unsupported",
    retry: "never",
    httpStatus: 400,
  },
  forbidden: {
    code: RPC_ERROR_CODES.authorizationDenied,
    reason: "permission-denied",
    retry: "never",
    httpStatus: 403,
  },
  disabled: {
    code: RPC_ERROR_CODES.authorizationDenied,
    reason: "project-disabled",
    retry: "never",
    httpStatus: 403,
  },
  missing: {
    code: RPC_ERROR_CODES.scopedResourceNotFound,
    reason: "resource-not-found",
    retry: "never",
    httpStatus: 404,
  },
  revision: {
    code: RPC_ERROR_CODES.mutationConflict,
    reason: "revision-conflict",
    retry: "never",
    httpStatus: 409,
  },
  mutation: {
    code: RPC_ERROR_CODES.mutationConflict,
    reason: "mutation-conflict",
    retry: "never",
    httpStatus: 409,
  },
  terminal: {
    code: RPC_ERROR_CODES.mutationConflict,
    reason: "review-terminal",
    retry: "never",
    httpStatus: 409,
  },
  size: {
    code: RPC_ERROR_CODES.resourceLimit,
    reason: "input-too-large",
    retry: "never",
    httpStatus: 413,
  },
  quota: {
    code: RPC_ERROR_CODES.resourceLimit,
    reason: "quota-exceeded",
    retry: "backoff",
    httpStatus: 429,
  },
  unavailable: {
    code: RPC_ERROR_CODES.serviceUnavailable,
    reason: "service-unavailable",
    retry: "backoff",
    httpStatus: 503,
  },
  unknown: {
    code: RPC_ERROR_CODES.outcomeUnknown,
    reason: "commit-unknown",
    retry: "same-mutation",
    httpStatus: 503,
  },
} as const;
export type SaasFailureKind = keyof typeof SAAS_FAILURES;
export function createSaasError(kind: SaasFailureKind): RpcError {
  const entry = SAAS_FAILURES[kind];
  return {
    code: entry.code,
    message: entry.reason,
    data: { reason: entry.reason, retry: entry.retry },
  };
}
export function isSaasError(value: unknown): value is RpcError {
  if (!record(value, ["code", "message", "data"]) || !label(value.message)) return false;
  if (!Object.hasOwn(value, "data"))
    return (
      value.code === RPC_ERROR_CODES.invalidMessage ||
      value.code === RPC_ERROR_CODES.invalidParams ||
      value.code === RPC_ERROR_CODES.methodNotFound
    );
  if (!record(value.data, ["reason", "retry"])) return false;
  const detail = value.data;
  return Object.values(SAAS_FAILURES).some(
    (entry) =>
      value.code === entry.code && detail.reason === entry.reason && detail.retry === entry.retry,
  );
}
/** HTTP transport status is derived from the same validated error; never accepted from request JSON. */
export function saasErrorHttpStatus(error: RpcError): number {
  if (!isSaasError(error)) return 500;
  if (error.data === undefined) return error.code === RPC_ERROR_CODES.methodNotFound ? 404 : 400;
  const entry = Object.values(SAAS_FAILURES).find(
    (item) =>
      item.code === error.code &&
      typeof error.data === "object" &&
      error.data !== null &&
      !Array.isArray(error.data) &&
      item.reason === error.data.reason,
  );
  return entry?.httpStatus ?? 500;
}
