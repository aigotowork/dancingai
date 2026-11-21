/** @aiPurpose Validate explicit overlay mode commands while retaining lease ownership ordering. */
import {
  isSetInspectModeResult,
  isSetReviewModeResult,
  RPC_METHODS,
  type SetInspectModeParams,
  type SetReviewModeParams,
} from "@dancingai/inspection-contracts/protocol";
import type { PageInspectionSelectionMode, PageInspectionTransport } from "./contracts.js";

export async function setPageSelectionMode(
  transport: PageInspectionTransport,
  mode: PageInspectionSelectionMode,
  sessionId: string,
  leaseId: string,
  enabled: boolean,
  selectionMode: SetReviewModeParams["selectionMode"] = "component-or-region",
): Promise<void> {
  if (mode === "inspect") {
    const params: SetInspectModeParams = { enabled, interactionLeaseId: leaseId };
    const result = await transport.request({
      method: RPC_METHODS.overlaySetInspectMode,
      params,
      sessionId,
    });
    if (!isSetInspectModeResult(result, params)) {
      throw new TypeError("Invalid Inspect mode response");
    }
    return;
  }

  const params: SetReviewModeParams = {
    enabled,
    selectionMode,
    interactionLeaseId: leaseId,
  };
  const result = await transport.request({
    method: RPC_METHODS.overlaySetReviewMode,
    params,
    sessionId,
  });
  if (!isSetReviewModeResult(result, params)) {
    throw new TypeError("Invalid Review mode response");
  }
}
