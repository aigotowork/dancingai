/** @aiPurpose Convert exact pinned provider facts to validated historical receipt observations without live replay claims. */
import { canonicalJson, isJsonObject } from "../model/index.js";
import { parseClientCommandResult } from "../clients/index.js";
import type { CommandKey, Commands } from "../clients/index.js";
import type { FeedbackHistoryReader } from "../history-reading/contracts.js";
import type { IntentHistoryTarget, ReceiptObservation } from "./index.js";
/** @aiPurpose Observe a retained original key in the supplied snapshot. @aiUsage originalTarget supplies full Actor identity; no source path is recast as the original target and expired retention is never replay authority. */
export function observeHistoryReceipt<K extends keyof Commands>(
  reader: FeedbackHistoryReader,
  originalTarget: IntentHistoryTarget,
  key: CommandKey<K>,
): ReceiptObservation<K> {
  if (
    reader.selection.backend !== originalTarget.backend ||
    reader.selection.project.projectId !== originalTarget.projectId ||
    key.projectId !== originalTarget.projectId ||
    key.actorId !== originalTarget.actor.actorId
  )
    return { state: "unavailable", reason: "Original receipt scope differs from the selected snapshot/target." };
  const observed = reader.receipt(key);
  if (observed.status !== "available") return { state: "unavailable", reason: observed.description };
  if (observed.value.observation === "unknown")
    return { state: "unknown", reason: "No retained original receipt; execution remains unknown." };
  const row = observed.value.retained;
  if (!isJsonObject(row) || typeof row.signature !== "string" || typeof row.retainUntil !== "string")
    return { state: "unavailable", reason: "Invalid retained receipt envelope." };
  const result = parseClientCommandResult(key, {
    status: "committed",
    receipt: { key, requestSignature: row.signature, value: row.value, expiresAt: row.retainUntil, replayed: false },
  });
  if (
    !result.ok ||
    result.value.status !== "committed" ||
    canonicalJson(result.value.receipt.key) !== canonicalJson(key)
  )
    return { state: "unavailable", reason: "Retained receipt does not validate against the original complete key." };
  return {
    state: "recorded",
    receipt: result.value.receipt,
    sourceId: reader.selection.sourceId,
    snapshotId: reader.selection.snapshotId,
  };
}

/** @aiPurpose Compare a validated exact-file plan with a separately supplied original receipt source. @aiUsage The provider fact never overwrites local dispatch/outcome, and this function writes no recovery sidecar. */
export async function observeProductPlan(
  record: import("./index.js").ProductPlanHistory,
  receipts: import("./index.js").IntentHistoryReceipts,
): Promise<
  import("./index.js").IntentHistoryResult<{
    record: import("./index.js").ProductPlanHistory;
    provider: ReceiptObservation<import("./plan-codec.js").ProductPlanOperation>;
  }>
> {
  try {
    if (!record.target || canonicalJson(record.target) !== canonicalJson(receipts.target))
      return {
        status: "unavailable",
        reason: "invalid",
        message: "Original plan target/full Actor differs from receipt source.",
      };
    const provider = await receipts.lookup(structuredClone(record.key));
    if (
      provider.state === "recorded" &&
      (!parseClientCommandResult(record.key, { status: "committed", receipt: provider.receipt }).ok ||
        provider.receipt.requestSignature !== record.inspection.plan.requestSignature)
    )
      return {
        status: "unavailable",
        reason: "integrity",
        message: "Provider receipt differs from original plan key/signature.",
      };
    return { status: "available", value: structuredClone({ record, provider }) };
  } catch (error) {
    return { status: "unavailable", reason: "io", message: error instanceof Error ? error.message : String(error) };
  }
}
