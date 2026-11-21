/** @aiPurpose Publish pure original-intent values and receipt observations without application writers. */
import type { ActorRef, ProjectId } from "../model/index.js";
import type { CommandKey, CommandReceipt, Commands } from "../clients/index.js";
import type { ActionPlanInspection, ProductPlanOperation } from "./plan-codec.js";
export type { ActionPlan, ActionPlanInspection, ProductPlanOperation, PlanLocation } from "./plan-codec.js";
export { verifyCaptureReceipt, capturePayload, captureClaims } from "./capture-receipt.js";
export { observeHistoryReceipt, observeProductPlan } from "./receipt.js";
/** @aiPurpose Preserve original provider identity separately from the copied read source. @aiUsage Full Actor equality is mandatory when a host supplies expected target. */
export type IntentHistoryTarget = {
  backend: "sqlite" | "filesystem";
  dataDir: string;
  projectId: ProjectId;
  actor: ActorRef;
};
export type IntentHistoryFailure = {
  status: "unavailable";
  reason: "missing" | "invalid" | "integrity" | "unsupported" | "limit" | "closed" | "io";
  message: string;
};
export type IntentHistoryResult<T> = { status: "available"; value: T } | IntentHistoryFailure;
/** @aiPurpose Retain original plan and sidecar observations without combining them with provider facts. @aiUsage source.path is where the copy was read, never replacement original dataDir. */
export type ProductPlanHistory = {
  category: import("./families.js").ProductPlanCategory;
  source: { path: string; digest: string };
  inspection: ActionPlanInspection<ProductPlanOperation>;
  key: CommandKey<ProductPlanOperation>;
  target?: IntentHistoryTarget;
};
export type IntentHistoryLimits = { maxFileBytes: number; maxTotalBytes: number; maxEntries: number };
export type InspectProductPlan = { path: string; target?: IntentHistoryTarget; limits: IntentHistoryLimits };
export type ReceiptObservation<K extends keyof Commands> =
  | { state: "recorded"; receipt: CommandReceipt<K>; sourceId: string; snapshotId: string }
  | { state: "unknown" | "unavailable"; reason: string };
/** @aiPurpose Borrow a receipt-only source under the original full target. @aiUsage Reader does not acquire or close the source; no live provider or write service is required. */
export type IntentHistoryReceipts = {
  readonly target: IntentHistoryTarget;
  lookup<K extends keyof Commands>(key: CommandKey<K>): Promise<ReceiptObservation<K>>;
};
/** @aiPurpose Pin one finite family directory and expose no execution or sidecar writes. @aiUsage close revokes admission and drains accepted receipt observations. */
export type ProductIntentHistory = {
  readonly source: { directory: string; target: IntentHistoryTarget };
  list(): IntentHistoryResult<readonly ProductPlanHistory[]>;
  inspect(reference: string): IntentHistoryResult<ProductPlanHistory>;
  observe(
    reference: string,
    receipts: IntentHistoryReceipts,
  ): Promise<IntentHistoryResult<{ record: ProductPlanHistory; provider: ReceiptObservation<ProductPlanOperation> }>>;
  close(): Promise<void>;
};

export {
  checkWorkflowContext,
  checkWorkflowPlan,
  checkPacketResponseContext,
  checkPacketResponsePlan,
  checkPlanFamily,
} from "./families.js";
export type { ProductPlanCategory } from "./families.js";
