import {
  type EvidenceScope,
  isGetPersistentIssueScopesResult,
  isGetPersistentIssuesResult,
  isGetPersistentIssueTraceResult,
  RPC_METHODS,
} from "@dancingai/inspection-contracts/protocol";
import type { DevtoolsTransport } from "@dancingai/api/inspection/transport";
import { applicationValidationError } from "../failure.js";
import type { HistoryReadPort } from "./contracts.js";
import { sameHistoryAdmission } from "./scope.js";
/** Current-session RPC policy. Host must exclude authenticated Console and revoke on live authority loss. */
export function createLegacyHistoryReadPort(
  transport: Pick<DevtoolsTransport, "request">,
): HistoryReadPort<EvidenceScope> {
  return {
    async scopes(params, authorization) {
      const value = await transport.request({
        method: RPC_METHODS.getPersistentIssueScopes,
        sessionId: authorization.sessionId,
        params,
      });
      if (
        !isGetPersistentIssueScopesResult(value, params, authorization.sessionId) ||
        !sameHistoryAdmission(value.authorization, authorization)
      )
        throw applicationValidationError("Invalid retained scope response");
      return value;
    },
    async issues(params, authorization) {
      const value = await transport.request({
        method: RPC_METHODS.getPersistentIssues,
        sessionId: authorization.sessionId,
        params,
      });
      if (
        !isGetPersistentIssuesResult(value, params, authorization.sessionId) ||
        !sameHistoryAdmission(value.authorization, authorization)
      )
        throw applicationValidationError("Invalid retained Issue response");
      return value;
    },
    async trace(params, authorization) {
      const value = await transport.request({
        method: RPC_METHODS.getPersistentIssueTrace,
        sessionId: authorization.sessionId,
        params,
      });
      if (
        !isGetPersistentIssueTraceResult(value, params, authorization.sessionId) ||
        !sameHistoryAdmission(value.authorization, authorization)
      )
        throw applicationValidationError("Invalid retained trace response");
      return value;
    },
  };
}
