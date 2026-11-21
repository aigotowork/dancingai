import {
  type AuthenticatedRuntimeSession,
  type ConnectionTicketResult,
  type IssueSummary,
  isConnectionTicketResult,
  isSaasResponse,
  RPC_METHODS,
  type RpcMethodParams,
  type RpcMethodResult,
  type SaasBinding,
  type SaasRequest,
  type SaasResultContext,
  validateSaasRequest,
} from "@dancingai/inspection-contracts/protocol";

type Assert<T extends true> = T;
type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
  ? true
  : false;
export type IssuanceKeyIsRequired = Assert<
  Equal<RpcMethodParams<"server.create_project_credential">["issuanceId"], string>
>;
export type IssuanceLookupHasNoSecret = Assert<
  Equal<Extract<keyof RpcMethodResult<"server.get_credential_issuance">, "secret">, never>
>;
export type DurableHistoryReusesCanonicalIssue = Assert<
  Equal<RpcMethodResult<"server.get_review_issues">["items"][number], IssueSummary>
>;
export type RegistrationStillCannotChooseProject = Assert<
  Equal<
    Extract<
      keyof RpcMethodParams<"runtime.register_authenticated">,
      "projectId" | "reviewSessionId"
    >,
    never
  >
>;
export type AuthenticatedSessionWrapsCanonical = Assert<
  Equal<AuthenticatedRuntimeSession["session"], RpcMethodResult<"runtime.register">>
>;

/** Broker validates before constructing evidence producers with the authenticated project. */
export function bootstrap(value: unknown, binding: SaasBinding): string | undefined {
  if (!isConnectionTicketResult(value, binding)) return undefined;
  const ticket: ConnectionTicketResult = value;
  return ticket.binding.projectId;
}
export function consumeOffline(value: unknown, context: SaasResultContext) {
  const request: SaasRequest<"server.get_review_issues"> = {
    id: "history:1",
    type: "request",
    method: RPC_METHODS.getReviewIssues,
    params: { projectId: "project:authorized", reviewSessionId: "review:one", limit: 20 },
  };
  if (!isSaasResponse(value, request, context) || !value.ok) return undefined;
  const result: RpcMethodResult<"server.get_review_issues"> | undefined = value.result;
  return result?.items;
}
export function narrowRequest(value: unknown) {
  const checked = validateSaasRequest(value, "client");
  if (checked.ok && checked.request.method === RPC_METHODS.completeReviewSession) {
    const params: RpcMethodParams<"server.complete_review_session"> = checked.request.params;
    return params.expectedRevision;
  }
  return undefined;
}
// @ts-expect-error Durable runtime must name its authorized review.
const incompleteBinding: SaasBinding = {
  profile: "durable-v1",
  role: "runtime",
  projectId: "p",
  origin: null,
};
const dummyRuntime: SaasRequest<"server.get_review_issues"> = {
  id: "x",
  type: "request",
  method: RPC_METHODS.getReviewIssues,
  // @ts-expect-error A durable selector does not become a live RPC envelope selector.
  sessionId: "dummy",
  params: { projectId: "p", reviewSessionId: "r", limit: 2 },
};
void incompleteBinding;
void dummyRuntime;
