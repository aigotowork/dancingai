/** Authenticated Server serialization. Lifecycle/auth authority stays in Server; see docs/saas-contracts.md. */

import type { IssueSummary, IssueTrace } from "../issue/model.js";
import type { TimelineEvent } from "../issue/timeline.js";
import type { ConnectionRole, PROTOCOL_VERSION } from "../transport/catalog.js";
import type { RuntimeRegistration, RuntimeSession } from "../transport/foundation.js";
import type { IssueAssetMethodContractMap, PersistedIssueAsset } from "./asset-model.js";

export const SAAS_LIMITS = {
  identifier: 256,
  label: 256,
  origin: 2048,
  origins: 32,
  secret: 512,
  page: 100,
  cursor: 2048,
  limitations: 16,
} as const;
export type SaasProfile = import("zod").infer<typeof import("../schema/service.js").SaasProfileSchema>;
export type SaasBinding = import("zod").infer<typeof import("../schema/service.js").SaasBindingSchema>;
export type ConnectionTicketParams = SaasBinding;
export type ConnectionTicketResult = import("zod").infer<typeof import("../schema/service.js").ConnectionTicketResultSchema>;
export type AuthenticateParams = import("zod").infer<typeof import("../schema/service.js").AuthenticateParamsSchema>;
export type AuthenticateResult = import("zod").infer<typeof import("../schema/service.js").AuthenticateResultSchema>;
export type AuthenticatedRuntimeSession = import("zod").infer<typeof import("../schema/service.js").AuthenticatedRuntimeSessionSchema>;
export type SaasProject = import("zod").infer<typeof import("../schema/service.js").SaasProjectSchema>;
export type DurableReviewSession = import("zod").infer<typeof import("../schema/service.js").DurableReviewSessionSchema>;
export type ProjectCredentialPreset = import("zod").infer<typeof import("../schema/service.js").ProjectCredentialPresetSchema>;
export type ProjectCredential = import("zod").infer<typeof import("../schema/service.js").ProjectCredentialSchema>;
export type SaasProjectSelector = import("zod").infer<typeof import("../schema/service.js").SaasProjectSelectorSchema>;
export type SaasReviewSelector = import("zod").infer<typeof import("../schema/service.js").SaasReviewSelectorSchema>;
export interface SaasMutation {
  mutationId: string;
}
export interface SaasRevisionMutation extends SaasMutation {
  expectedRevision: number;
}
export interface SaasPageParams {
  limit: number;
  cursor?: string;
}
export interface SaasPage<T> extends SaasPageParams {
  items: T[];
  snapshotAt: number;
  nextCursor?: string;
  limitations: string[];
}
export type CreateProjectParams = import("zod").infer<typeof import("../schema/service.js").CreateProjectParamsSchema>;
export type SetProjectStatusParams = import("zod").infer<typeof import("../schema/service.js").SetProjectStatusParamsSchema>;
export type CreateReviewSessionParams = import("zod").infer<typeof import("../schema/service.js").CreateReviewSessionParamsSchema>;
export type CompleteReviewSessionParams = import("zod").infer<typeof import("../schema/service.js").CompleteReviewSessionParamsSchema>;
export type CreateProjectCredentialParams = import("zod").infer<typeof import("../schema/service.js").CreateProjectCredentialParamsSchema>;
export type ChangeProjectCredentialParams = import("zod").infer<typeof import("../schema/service.js").ChangeProjectCredentialParamsSchema>;
export type RotateProjectCredentialParams = import("zod").infer<typeof import("../schema/service.js").RotateProjectCredentialParamsSchema>;
export type ReviewHistoryParams = import("zod").infer<typeof import("../schema/service.js").ReviewHistoryParamsSchema>;
export type ReviewTraceParams = import("zod").infer<typeof import("../schema/service.js").ReviewTraceParamsSchema>;
export type CredentialSecretResult = import("zod").infer<typeof import("../schema/service.js").CredentialSecretResultSchema>;
export type SaasMethod = Exclude<Extract<import('../contracts.js').RpcContractMethod, `server.${string}`> | 'runtime.register_authenticated', 'server.ping' | 'server.list_sessions' | 'server.set_event_association'>;
export type SaasMethodContractMap = Pick<import('../contracts.js').RpcMethodContractMap, SaasMethod>;
export type SaasParams<M extends SaasMethod> = SaasMethodContractMap[M]["params"];
export type SaasResult<M extends SaasMethod> = SaasMethodContractMap[M]["result"];
/** Supplied from authenticated transport/bootstrap, never inferred from response data. */
export interface SaasResultContext {
  projectId?: string;
  binding?: SaasBinding;
  /** Captured from authorized metadata before a read; never copied from the read response. */
  asset?: PersistedIssueAsset;
}
