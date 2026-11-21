import { AUTHENTICATION_CLOCK_SKEW_MS, isAuthenticatedRuntimeSession, isSaasBinding } from "@dancingai/inspection-contracts/protocol";
import type {
  RuntimeWsAuthenticatedBinding,
  RuntimeWsConnection,
} from "../../transport/index.js";

/** Check independent host selection before any ticket request or producer construction. */
export function copyClientRuntimeBinding(value: unknown): RuntimeWsAuthenticatedBinding {
  if (!isSaasBinding(value) || value.role !== "runtime" || !matchesDocumentOrigin(value.origin)) {
    throw new TypeError("Invalid Client runtime authentication binding");
  }
  return Object.freeze({ ...value });
}

/** Confirm current transport identity against the captured preconstruction authority. */
export function assertClientAuthenticatedReadiness(
  connection: RuntimeWsConnection,
  session: Awaited<RuntimeWsConnection["ready"]>,
  binding: RuntimeWsAuthenticatedBinding,
): void {
  const authority = connection.authenticated;
  if (
    authority === undefined ||
    !Number.isSafeInteger(authority.authenticatedAt) ||
    !Number.isSafeInteger(authority.expiresAt) ||
    authority.authenticatedAt < 0 ||
    authority.expiresAt <= authority.authenticatedAt ||
    authority.expiresAt <= Date.now() ||
    authority.authenticatedAt > Date.now() + AUTHENTICATION_CLOCK_SKEW_MS ||
    connection.sessionId !== session.id ||
    !matchesDocumentOrigin(binding.origin) ||
    !isAuthenticatedRuntimeSession(
      { binding: authority.binding, session },
      { projectId: binding.projectId, binding },
    )
  ) {
    throw new Error("Authenticated Client runtime readiness mismatch");
  }
}

function matchesDocumentOrigin(origin: string | null): boolean {
  return typeof origin === "string" && origin !== "null" && globalThis.location?.origin === origin;
}
