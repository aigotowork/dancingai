import {
  createExternalActivitySigningInput,
  type ExternalActivityEvent,
  type IssueAssetLocator,
  isChromeExtensionOrigin,
  isSaasResponse,
  type PersistedIssueAsset,
  RPC_METHODS,
  type RpcMethodParams,
  type RpcMethodResult,
  type SaasRequest,
} from "@dancingai/inspection-contracts/protocol";

type Assert<T extends true> = T;
type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
  ? true
  : false;
export type GetUsesOriginalLocator = Assert<
  Equal<RpcMethodParams<"server.get_issue_asset">, IssueAssetLocator>
>;
export type ReadExposesBoundedString = Assert<
  Equal<Extract<RpcMethodResult<"server.read_issue_asset">, { status: "found" }>["base64"], string>
>;
export type NoPrivateStorage = Assert<
  Equal<Extract<keyof PersistedIssueAsset, "key" | "url" | "path">, never>
>;
export type PersistCannotUpload = Assert<
  Equal<
    Extract<keyof RpcMethodParams<"server.persist_issue_screenshot">, "base64" | "asset">,
    never
  >
>;
export function consumeRead(value: unknown, asset: PersistedIssueAsset) {
  const request: SaasRequest<"server.read_issue_asset"> = {
    id: "read",
    type: "request",
    method: RPC_METHODS.readIssueAsset,
    params: {
      projectId: asset.projectId,
      reviewSessionId: asset.reviewSessionId,
      runtimeSessionId: asset.runtimeSessionId,
      issueId: asset.issueId,
      referenceId: asset.referenceId,
      assetId: asset.assetId,
    },
  };
  if (!isSaasResponse(value, request, { projectId: asset.projectId, asset }) || !value.ok)
    return undefined;
  return value.result?.status === "found" ? value.result.base64 : undefined;
}
export function signingInput(event: ExternalActivityEvent, timestamp: number): string {
  return createExternalActivitySigningInput(event, timestamp);
}
export const installedOrigin: boolean = isChromeExtensionOrigin(
  `chrome-extension://${"a".repeat(32)}`,
);
