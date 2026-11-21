import { AUDIT_METHODS } from "./access.js";
import {
  type AuditAction,
  type AuditState,
  createInitialAuditState,
  emptyAuditQuery,
} from "./model.js";
/** A source reload revokes the operation that borrowed it. Preserve extra host fields. */
export function reduceAuditState<S extends AuditState>(state: S, action: AuditAction): S {
  const origin = state.promotion.params?.origin;
  const sourceReloading =
    action.query.resource.status === "loading" &&
    ((action.key === "audit" && origin === "audit") ||
      (action.key === "anomalies" && origin === "visual-anomaly"));
  return {
    ...state,
    ...(sourceReloading ? { promotion: emptyAuditQuery() } : {}),
    [action.key]: action.query,
  };
}
/** Withdraw pending work when a callable disappears, while retaining terminal provider outcomes. */
export function retainAuditOutcomes<S extends AuditState>(
  state: S,
  capabilities: readonly string[],
): S {
  const retained = <K extends keyof AuditState>(key: K): AuditState[K] =>
    capabilities.includes(AUDIT_METHODS[key])
      ? state[key]
      : state[key].resource.status === "loading"
        ? createInitialAuditState()[key]
        : // Keep terminal diagnostics, but revoke consumers borrowing this query identity.
          { ...state[key] };
  return {
    ...state,
    execution: retained("execution"),
    audit: retained("audit"),
    anomalies: retained("anomalies"),
    promotion: retained("promotion"),
  };
}
