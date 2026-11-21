import {
  type GetIssueScreenshotResult,
  type IssueAssetLocator,
  isIssueAssetProducerResult,
  type PersistedIssueAsset,
  type SaasRequest,
  type SaasResultContext,
} from "@dancingai/inspection-contracts/protocol";
import type { ServerServiceFoundation, ServiceContext } from "../application/contracts.js";
import type { AssetDescriptor } from "../domain/operations-model.js";
import { ServerServiceError } from "../domain/service-failure.js";

export type AssetCapture = (
  context: ServiceContext,
  locator: IssueAssetLocator,
) => Promise<GetIssueScreenshotResult>;
export function assetDescriptor(value: AssetDescriptor): PersistedIssueAsset {
  return {
    assetId: value.id,
    projectId: value.projectId,
    reviewSessionId: value.reviewSessionId,
    runtimeSessionId: value.runtimeSessionId,
    issueId: value.issueId,
    referenceId: value.referenceId,
    availability: "ready",
    mimeType: value.mimeType,
    sha256: value.sha256,
    byteLength: value.byteLength,
    width: value.width,
    height: value.height,
    capturedAt: value.capturedAt,
  };
}
/** Map service states to the exact P04 wire; no public descriptor exposes private metadata. */
export async function dispatchAssetRpc(
  service: ServerServiceFoundation,
  context: ServiceContext,
  request: SaasRequest,
  resultContext: SaasResultContext,
  capture?: AssetCapture,
): Promise<unknown> {
  switch (request.method) {
    case "server.persist_issue_screenshot": {
      const params = request.params;
      const locator: IssueAssetLocator = {
        projectId: params.projectId,
        reviewSessionId: params.reviewSessionId,
        runtimeSessionId: params.runtimeSessionId,
        issueId: params.issueId,
        referenceId: params.referenceId,
      };
      const value = await service.assets.persist(context, params, async () => {
        if (!capture)
          return {
            status: "unavailable",
            reason: "session-unavailable",
            projectId: params.projectId,
            sessionId: params.runtimeSessionId,
            issueId: params.issueId,
            referenceId: params.referenceId,
          };
        const value = await capture(context, locator);
        if (value.status === "found" && !isIssueAssetProducerResult(value, locator))
          throw new ServerServiceError("unavailable");
        return value;
      });
      return value.status === "stored"
        ? { ...params, status: "stored", asset: assetDescriptor(value.asset) }
        : { ...params, ...value };
    }
    case "server.get_issue_asset": {
      const asset = await service.assets.find(context, request.params);
      return asset
        ? { ...request.params, status: "found", asset: assetDescriptor(asset) }
        : { ...request.params, status: "not-found" };
    }
    case "server.read_issue_asset": {
      const params = request.params;
      const asset = await service.assets.find(context, params);
      if (!asset || asset.id !== params.assetId) return { ...params, status: "not-found" };
      resultContext.asset = assetDescriptor(asset);
      try {
        const result = await service.assets.read(context, params.assetId);
        return {
          ...params,
          status: "found",
          asset: assetDescriptor(result.asset),
          base64: Buffer.from(result.bytes).toString("base64"),
        };
      } catch (error) {
        if (error instanceof ServerServiceError && error.code === "unavailable") {
          await service.auth.check(context, "history:read");
          return { ...params, status: "unavailable", reason: "storage-unavailable" };
        }
        if (error instanceof ServerServiceError && error.code === "not-found")
          return { ...params, status: "not-found" };
        throw error;
      }
    }
    case "server.remove_issue_asset": {
      const params = request.params;
      await service.assets.verify(context, params);
      // Match before removal; replay still reaches the service mutation tombstone after deletion.
      const asset = await service.assets.find(context, params);
      if (asset && asset.id !== params.assetId) throw new ServerServiceError("not-found");
      await service.assets.remove(context, params.assetId, params.mutationId, params);
      return { ...params, status: "removed" };
    }
    default:
      throw new ServerServiceError("invalid-input");
  }
}
