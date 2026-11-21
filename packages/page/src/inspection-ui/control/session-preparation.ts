/** @aiPurpose Prepare guarded current-session capabilities and event routing without acquiring control. */
import {
  isRuntimeInfo,
  isSetEventAssociationResult,
  PROTOCOL_VERSION,
  RPC_METHODS,
  type SetEventAssociationParams,
} from "@dancingai/inspection-contracts/protocol";
import type { PageInspectionTransport } from "./contracts.js";
import { type PageTaskAvailability, resolvePageTaskAvailability } from "./model.js";

export interface PreparedPageControlSession {
  readonly appName: string;
  readonly availability: PageTaskAvailability;
  readonly summaryAvailable: boolean;
  readonly capabilities: readonly string[];
}

/**
 * @aiPurpose Prepare current-session event routing and the supported page-control reads.
 * @aiUsage Supply a lifecycle predicate; stale preparation returns null without granting task availability.
 */
export async function preparePageControlSession(
  transport: PageInspectionTransport,
  sessionId: string,
  isCurrent: () => boolean,
): Promise<PreparedPageControlSession | null> {
  if (transport.getConnectionSnapshot().status !== "connected") await transport.connect();
  if (!isCurrent()) return null;
  const associationParams: SetEventAssociationParams = { action: "set", sessionId };
  const association = await transport.request({
    method: RPC_METHODS.serverSetEventAssociation,
    params: associationParams,
  });
  if (!isCurrent()) return null;
  if (!isSetEventAssociationResult(association, associationParams)) {
    throw new TypeError("Invalid event association response");
  }
  const runtimeInfo = await transport.request({ method: RPC_METHODS.getRuntimeInfo, sessionId });
  if (!isRuntimeInfo(runtimeInfo))
    throw new TypeError(`Invalid runtime info response for ${PROTOCOL_VERSION}`);
  if (!isCurrent()) return null;
  return {
    appName: runtimeInfo.appName,
    availability: resolvePageTaskAvailability(runtimeInfo.capabilities),
    summaryAvailable: runtimeInfo.capabilities.includes("component-index"),
    capabilities: Object.freeze([...runtimeInfo.capabilities]),
  };
}
