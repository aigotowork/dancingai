/** @aiPurpose Validate canonical no-session results and fence publication by current authority and resource identity. */
import { isSaasResult, type SaasParams, type SaasResult } from "@dancingai/inspection-contracts/protocol";
import { applicationValidationError, normalizeApplicationFailure } from "../failure.js";
import type { DevtoolsResource } from "../model.js";
import { sameHistoryAuthority } from "./authority.js";
import type { ReviewHistoryContext, ReviewHistoryMethod } from "./contracts.js";

interface HistoryRead<M extends ReviewHistoryMethod> {
  readonly method: M;
  readonly readResource: () => DevtoolsResource<SaasResult<M>>;
  readonly params: SaasParams<M>;
  readonly selected: () => boolean;
  readonly commit: (resource: DevtoolsResource<SaasResult<M>>) => void;
}

/** Correlation uses current transport authority and the current loading slot, never a runtime. */
export async function requestReviewHistory<M extends ReviewHistoryMethod>(
  context: ReviewHistoryContext,
  spec: HistoryRead<M>,
): Promise<void> {
  context.assertActive();
  const snapshot = context.transport.getConnectionSnapshot();
  const authority = snapshot.authentication;
  if (snapshot.status !== "connected" || !authority || authority.expiresAt <= context.now()) {
    spec.commit({ status: "disconnected" });
    return;
  }
  if (!authority.methods.includes(spec.method)) {
    spec.commit({
      status: "error",
      failure: {
        code: "METHOD_UNAVAILABLE",
        source: "protocol",
        message: "This read operation is not available to the current connection.",
      },
    });
    return;
  }
  const loading = { status: "loading" } as const;
  const current = () => {
    const connection = context.transport.getConnectionSnapshot();
    return (
      !context.isDisposed() &&
      connection.status === "connected" &&
      authority.expiresAt > context.now() &&
      sameHistoryAuthority(authority, connection.authentication) &&
      sameHistoryAuthority(authority, context.getConnection().authentication) &&
      spec.readResource() === loading &&
      spec.selected()
    );
  };
  spec.commit(loading);
  try {
    const result = await context.transport.request({
      method: spec.method,
      params: spec.params,
    });
    if (!current()) return;
    if (
      !isSaasResult(spec.method, result, spec.params, {
        projectId: authority.binding.projectId,
        binding: authority.binding,
      })
    )
      throw applicationValidationError("Invalid correlated Review History response");
    spec.commit({ status: "ready", data: result });
  } catch (error) {
    if (current()) spec.commit({ status: "error", failure: normalizeApplicationFailure(error) });
  }
}
