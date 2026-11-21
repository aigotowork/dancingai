/** @aiPurpose Define finite reads of original retained network metadata, separate from summary queries. */
import type { NetworkRecord } from "../../values/index.js";
import type { EvidenceScope } from "../evidence.js";

export const NETWORK_EVIDENCE_SCHEMA = "dancingai.network-record.v1" as const;
export const NETWORK_BODY_EVIDENCE_SCHEMA = "dancingai.network-record.v2" as const;
export const NETWORK_EVIDENCE_CAPABILITY = "network-evidence";
export const DEFAULT_NETWORK_EVIDENCE_LIMIT = 50;
export const MAX_NETWORK_EVIDENCE_LIMIT = 200;
export const MAX_NETWORK_EVIDENCE_PAYLOAD_BYTES = 65_536;
export const MAX_NETWORK_EVIDENCE_PAGE_BYTES = 262_144;

/** @aiPurpose Preserve explicit attribution. @aiUsage Component reads exclude unattributed page requests. */
export type NetworkEvidenceScope = import("zod").infer<typeof import("../schema/timeline.js").NetworkEvidenceScopeSchema>;

/** @aiPurpose Bind continuation to one source and selection. @aiUsage nextCursor fixes the prefix; resumeCursor admits a later explicit read. Neither grants authority. */
export type NetworkEvidenceCursor = import("zod").infer<typeof import("../schema/timeline.js").NetworkEvidenceCursorSchema>;

/** @aiPurpose Select an admitted Runtime's finite history. @aiUsage Host retains original Document/session admission; no cursor starts at the oldest retained event. */
export type ReadNetworkEvidenceParams = import("zod").infer<typeof import("../schema/timeline.js").ReadNetworkEvidenceParamsSchema>;

/** @aiPurpose Retain event identity even when payload is unavailable. @aiUsage sequence orders appends; occurredAt remains the original producer time. */
export type NetworkEvidenceEvent = import("zod").infer<typeof import("../schema/timeline.js").NetworkEvidenceEventSchema>;

/** @aiPurpose State finite retention and producer limits. @aiUsage evicted is store-wide; partial describes known omission, never full-browser coverage. */
export type NetworkEvidenceCoverage = import("zod").infer<typeof import("../schema/timeline.js").NetworkEvidenceCoverageSchema>;

/** @aiPurpose Return an immutable page or source refusal. @aiUsage Validate against params and trusted scope; retain facts before closing Runtime. */
export type ReadNetworkEvidenceResult = import("zod").infer<typeof import("../schema/timeline.js").ReadNetworkEvidenceResultSchema>;
