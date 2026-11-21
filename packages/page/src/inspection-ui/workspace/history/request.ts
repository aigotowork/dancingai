import { applicationValidationError, normalizeApplicationFailure } from "../failure.js";
import type {
  HistoryAdmission,
  HistoryContext,
  HistoryRequest,
  IssueHistoryState,
} from "./contracts.js";
import { sameHistoryAdmission } from "./scope.js";

interface RecoveryRequest<
  A extends HistoryAdmission,
  P,
  R extends { authorization: A; status: string },
> {
  readonly params: P;
  readonly run: (params: P, authorization: A) => Promise<R>;
  readonly read: (state: IssueHistoryState<A>) => HistoryRequest<P, R, A>;
  readonly valid: (result: R) => boolean;
  readonly subjectCurrent: (state: IssueHistoryState<A>) => boolean;
  readonly commit: (query: HistoryRequest<P, R, A>) => void;
}
/** Captured admission never comes from response data. Replaced parameters revoke pending publication. */
export async function requestRecovery<
  A extends HistoryAdmission,
  P,
  R extends { authorization: A; status: string },
>(context: HistoryContext<A>, spec: RecoveryRequest<A, P, R>): Promise<void> {
  context.assertActive();
  const authorization = context.getAuthorization();
  if (authorization === null) return;
  const query = { authorization, params: spec.params };
  const current = () =>
    !context.isDisposed() &&
    sameHistoryAdmission(authorization, context.getAuthorization()) &&
    spec.read(context.getHistory()).params === spec.params &&
    spec.subjectCurrent(context.getHistory());
  spec.commit({ ...query, resource: { status: "loading" } });
  try {
    const result = await spec.run(spec.params, authorization);
    if (!current()) return;
    if (!sameHistoryAdmission(result.authorization, authorization) || !spec.valid(result))
      throw applicationValidationError(
        "Invalid correlated retained Issue response; refresh the list after revision changes",
      );
    spec.commit({
      ...query,
      resource: { status: result.status === "empty" ? "empty" : "ready", data: result },
    });
  } catch (error) {
    if (current())
      spec.commit({
        ...query,
        resource: { status: "error", failure: normalizeApplicationFailure(error) },
      });
  }
}
