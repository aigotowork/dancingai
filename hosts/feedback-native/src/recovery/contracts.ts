/** @aiPurpose Versioned original-intent observations; no execution, mutation or sidecar recording. */
import type { BrowserHostOptions, BrowserProjectProfile } from "../shared-contracts.js";
import type { NativeFileResult } from "../current/contracts.js";
import type { ProductPlanHistory, ProductPlanOperation, ReceiptObservation } from "@dancingai/feedback/intent-history";
import type { CommandKey, Commands } from "@dancingai/feedback/clients";
export type RecoveryFamily = "registration" | "review" | "native";
export type NativeRecoveryMethods = {
  list(family: RecoveryFamily): Promise<readonly { reference: string; record: ProductPlanHistory }[]>;
  inspect(family: RecoveryFamily, reference: string): Promise<ProductPlanHistory>;
  observe(
    family: RecoveryFamily,
    reference: string,
  ): Promise<{ record: ProductPlanHistory; provider: ReceiptObservation<ProductPlanOperation> }>;
  lookupReceipt(key: CommandKey<keyof Commands>): Promise<ReceiptObservation<keyof Commands>>;
};
export type BrowserRecoverySession = {
  readonly target: BrowserProjectProfile["target"];
  readonly invalidated: AbortSignal;
  call<K extends keyof NativeRecoveryMethods>(
    method: K,
    ...args: Parameters<NativeRecoveryMethods[K]>
  ): Promise<NativeFileResult<Awaited<ReturnType<NativeRecoveryMethods[K]>>>>;
  close(): Promise<NativeFileResult<void>>;
};
export type BrowserRecoveryHost = {
  listProfiles(): Promise<NativeFileResult<readonly BrowserProjectProfile[]>>;
  acquire(profile: BrowserProjectProfile): Promise<NativeFileResult<BrowserRecoverySession>>;
};
export type BrowserRecoveryOptions = BrowserHostOptions;
