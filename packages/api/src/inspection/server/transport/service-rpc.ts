import {
  createSaasError,
  type DurableReviewSession,
  isSaasResult,
  type ProjectCredential,
  type RpcError,
  type RpcResponse,
  rpcSuccess,
  type SaasPage,
  type SaasProject,
  type SaasRequest,
  type SaasResultContext,
} from "@dancingai/inspection-contracts/protocol";
import type {
  CredentialView,
  HistoryPage,
  HistoryPageOptions,
  ServerServiceFoundation,
  ServiceContext,
} from "../application/contracts.js";
import { page, recordKey } from "../application/service-operations.js";
import { ServerServiceError } from "../domain/service-failure.js";
import type { ProjectRecord, ReviewSessionRecord } from "../domain/service-model.js";
import { issueSummary } from "../storage/memory-storage.js";
import { type AssetCapture, dispatchAssetRpc } from "./asset-rpc.js";

export function serviceError(error: unknown): RpcError {
  if (!(error instanceof ServerServiceError)) return createSaasError("unavailable");
  const kinds = {
    "invalid-input": "invalid",
    unauthenticated: "unauthenticated",
    forbidden: "forbidden",
    "not-found": "missing",
    conflict: "mutation",
    "review-terminal": "terminal",
    expired: "expired",
    "limit-exceeded": "quota",
    cancelled: "unavailable",
    unavailable: "unavailable",
    "commit-unknown": "unknown",
    "corrupt-storage": "unavailable",
  } as const;
  return createSaasError(kinds[error.code]);
}
export function failure(id: string, error: RpcError): RpcResponse {
  return { id, type: "response", ok: false, error };
}
function project(value: ProjectRecord): SaasProject {
  return {
    projectId: value.projectId,
    name: value.name,
    status: value.status,
    revision: value.revision,
    allowedOrigins: [...value.allowedOrigins],
    createdAt: value.createdAt,
  };
}
function review(value: ReviewSessionRecord): DurableReviewSession {
  return {
    projectId: value.projectId,
    reviewSessionId: value.id,
    label: value.label,
    createdBy: value.creatorId,
    status: value.status,
    revision: value.revision,
    createdAt: value.createdAt,
    ...(value.expiresAt === undefined ? {} : { expiresAt: value.expiresAt }),
    ...(value.terminalAt === undefined ? {} : { terminalAt: value.terminalAt }),
  };
}
function credential(value: CredentialView): ProjectCredential {
  return {
    projectId: value.projectId,
    credentialId: value.id,
    issuanceId: value.issuanceId,
    nativeClient: value.nativeClient,
    label: value.label,
    preset: value.preset,
    revision: value.revision,
    status: value.revokedAt === undefined ? "active" : "revoked",
    createdAt: value.createdAt,
    expiresAt: value.expiresAt,
    ...(value.revokedAt === undefined ? {} : { revokedAt: value.revokedAt }),
  };
}
function wirePage<T, U>(value: HistoryPage<T>, map: (item: T) => U): SaasPage<U> {
  return {
    items: value.records.map(map),
    limit: value.limit,
    snapshotAt: value.snapshotAt,
    limitations: [],
    ...(value.cursor === undefined ? {} : { cursor: value.cursor }),
    ...(value.nextCursor === undefined ? {} : { nextCursor: value.nextCursor }),
  };
}

/** Native optional values become omitted fields at the existing service port. */
function historyPageOptions(value: {limit?: number | undefined; cursor?: string | undefined}): HistoryPageOptions {
  return {
    ...(value.limit === undefined ? {} : { limit: value.limit }),
    ...(value.cursor === undefined ? {} : { cursor: value.cursor }),
  };
}

/** Shared HTTP/client-WS adapter. Services own authorization and mutations, Protocol owns DTOs. */
export async function dispatchServiceRpc(
  service: ServerServiceFoundation,
  context: ServiceContext,
  request: SaasRequest,
  capture?: AssetCapture,
): Promise<RpcResponse<unknown>> {
  const resultContext: SaasResultContext =
    context.projectId === undefined ? {} : { projectId: context.projectId };
  if ("projectId" in request.params && request.params.projectId !== context.projectId)
    throw new ServerServiceError("not-found");
  const result = await dispatch();
  if (!isSaasResult(request.method, result, request.params, resultContext))
    throw new ServerServiceError("unavailable");
  return rpcSuccess(request.id, result);

  async function dispatch(): Promise<unknown> {
    switch (request.method) {
      case "server.persist_issue_screenshot":
      case "server.get_issue_asset":
      case "server.read_issue_asset":
      case "server.remove_issue_asset":
        return dispatchAssetRpc(service, context, request, resultContext, capture);
      case "server.issue_connection_ticket": {
        const p = request.params;
        const input = {
          profile: p.profile,
          role: p.role,
          origin: p.origin,
          ...(p.role === "client"
            ? p.targetSessionId === undefined ? {} : { targetSessionId: p.targetSessionId }
            : p.reviewSessionId === undefined ? {} : { reviewSessionId: p.reviewSessionId }),
        };
        const value = await service.auth.issueTicket(context, input);
        return {
          binding: value.binding,
          ticket: value.ticket,
          issuedAt: value.issuedAt,
          expiresAt: value.expiresAt,
        };
      }
      case "server.create_project":
        return {
          mutationId: request.params.mutationId,
          project: project(await service.projects.create(context, request.params)),
        };
      case "server.get_project":
        return { project: project(await service.projects.get(context)) };
      case "server.set_project_status":
        return {
          mutationId: request.params.mutationId,
          project: project(
            await service.projects.setStatus(context, request.params.projectId, request.params),
          ),
        };
      case "server.get_project_credential":
        return {
          credential: credential(
            await service.auth.getCredential(context, request.params.credentialId),
          ),
        };
      case "server.list_project_credentials":
        return {
          projectId: context.projectId,
          ...wirePage(
            page(
              await service.auth.listCredentials(context),
              historyPageOptions(request.params),
              JSON.stringify([context.projectId, "credentials"]),
              Date.now(),
              recordKey,
            ),
            credential,
          ),
        };
      case "server.get_credential_issuance":
        return {
          issuanceId: request.params.issuanceId,
          credential: credential(
            await service.auth.lookupCredentialIssuance(context, request.params.issuanceId),
          ),
        };
      case "server.create_project_credential": {
        const input = request.params;
        const value = await service.auth.createCredential(context, {
          issuanceId: input.issuanceId,
          nativeClient: input.nativeClient,
          label: input.label,
          preset: input.preset,
          principalId: `credential:${input.issuanceId}`.slice(0, 256),
          ...(input.expiresAt === undefined ? {} : { expiresAt: input.expiresAt }),
        });
        return {
          issuanceId: request.params.issuanceId,
          status: value.status,
          credential: credential(value.credential),
          ...(value.status === "issued" ? { secret: value.token } : {}),
        };
      }
      case "server.rotate_project_credential": {
        const p = request.params;
        const value = await service.auth.rotateCredential(
          context,
          p.credentialId,
          p.expectedRevision,
          p.issuanceId,
        );
        return {
          issuanceId: p.issuanceId,
          status: value.status,
          credential: credential(value.credential),
          ...(value.status === "issued" ? { secret: value.token } : {}),
        };
      }
      case "server.revoke_project_credential": {
        const p = request.params;
        return {
          mutationId: p.mutationId,
          credential: credential(
            await service.auth.revokeCredential(
              context,
              p.credentialId,
              p.expectedRevision,
              p.mutationId,
            ),
          ),
        };
      }
      case "server.create_review_session":
        return {
          mutationId: request.params.mutationId,
          review: review(await service.reviews.create(context, {
            mutationId: request.params.mutationId,
            label: request.params.label,
            ...(request.params.expiresAt === undefined ? {} : { expiresAt: request.params.expiresAt }),
          })),
        };
      case "server.list_review_sessions":
        return {
          projectId: context.projectId,
          ...wirePage(await service.reviews.list(context, historyPageOptions(request.params)), review),
        };
      case "server.get_review_session":
        return {
          review: review(await service.reviews.get(context, request.params.reviewSessionId)),
        };
      case "server.complete_review_session":
        return {
          mutationId: request.params.mutationId,
          review: review(await service.reviews.complete(context, request.params)),
        };
      case "server.get_review_issues":
        return {
          projectId: context.projectId,
          reviewSessionId: request.params.reviewSessionId,
          ...wirePage(
            await service.issues.listHistory(
              context,
              request.params.reviewSessionId,
              historyPageOptions(request.params),
            ),
            issueSummary,
          ),
        };
      case "server.get_review_timeline":
        return {
          projectId: context.projectId,
          reviewSessionId: request.params.reviewSessionId,
          ...wirePage(
            await service.issues.recentHistory(
              context,
              request.params.reviewSessionId,
              historyPageOptions(request.params),
            ),
            (value) => value,
          ),
        };
      case "server.get_review_trace": {
        const value = await service.issues.traceHistory(context, request.params);
        if (value.status !== "found") throw new ServerServiceError("not-found");
        return {
          projectId: context.projectId,
          reviewSessionId: request.params.reviewSessionId,
          runtimeSessionId: request.params.runtimeSessionId,
          issueId: request.params.issueId,
          trace: value.trace,
        };
      }
      default:
        throw new ServerServiceError("invalid-input");
    }
  }
}
