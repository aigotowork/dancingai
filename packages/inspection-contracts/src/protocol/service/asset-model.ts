/** P04 wire-only identities; canonical Issue evidence remains unchanged. See docs/asset-event-contracts.md. */
import type { GetIssueScreenshotResult } from "../issue/screenshot.js";

export type IssueAssetLocator = import("zod").infer<typeof import("../schema/service.js").IssueAssetLocatorSchema>;
export type IssueAssetSelector = import("zod").infer<typeof import("../schema/service.js").IssueAssetSelectorSchema>;
export type PersistedIssueAsset = import("zod").infer<typeof import("../schema/service.js").PersistedIssueAssetSchema>;
export type PersistIssueScreenshotParams = import("zod").infer<typeof import("../schema/service.js").PersistIssueScreenshotParamsSchema>;
export type RemoveIssueAssetParams = import("zod").infer<typeof import("../schema/service.js").RemoveIssueAssetParamsSchema>;
export type PersistIssueScreenshotResult = import("zod").infer<typeof import("../schema/service.js").PersistIssueScreenshotResultSchema>;
export type GetIssueAssetResult = import("zod").infer<typeof import("../schema/service.js").GetIssueAssetResultSchema>;
export type ReadIssueAssetResult = import("zod").infer<typeof import("../schema/service.js").ReadIssueAssetResultSchema>;
export type RemoveIssueAssetResult = import("zod").infer<typeof import("../schema/service.js").RemoveIssueAssetResultSchema>;
export type IssueAssetProducerResult = Extract<GetIssueScreenshotResult, { status: "found" }>;
export type IssueAssetMethod = 'server.persist_issue_screenshot' | 'server.get_issue_asset' | 'server.read_issue_asset' | 'server.remove_issue_asset';
export type IssueAssetMethodContractMap = Pick<import('../contracts.js').RpcMethodContractMap, IssueAssetMethod>;
