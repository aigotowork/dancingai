/** Bounded, explicit read/pick cooperation; never a general RPC or credential bridge. */
import {
  isRpcRequest, validateComponentQueryRequest, validateOverlayCommandRequest,
  validateStateRequest, type RpcRequest,
} from "@dancingai/inspection-contracts/protocol";
import type { PageInspectionHostSnapshot, PageInspectionRequest } from "../inspection-ui/control/index.js";
export const FRAME_PROTOCOL = "harness:inspection-frame/1";
export const MAX_FRAME_BYTES = 1_048_576;
export interface InspectionFrameOptions {
  /** Public service address for automatically installed same-origin child pages. No credentials are inherited. */
  readonly serviceEndpoint?: string;
  readonly allowedParentOrigins?: readonly string[];
  readonly allowedChildOrigins?: readonly string[];
}
export function origins(own: string, configured: readonly string[] = []): readonly string[] {
  if (configured.length > 32) throw new TypeError("At most 32 frame origins are allowed");
  for (const origin of configured) {
    const url = new URL(origin);
    if (!['http:', 'https:'].includes(url.protocol) || url.origin !== origin)
      throw new TypeError("Frame origins must be exact HTTP(S) origins");
  }
  return [...new Set([...(own !== "null" ? [own] : []), ...configured])];
}
export function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
export function bounded(value: unknown): boolean {
  try { return JSON.stringify(value).length <= MAX_FRAME_BYTES; } catch { return false; }
}
export function isSnapshot(value: unknown): value is PageInspectionHostSnapshot {
  return record(value) && ["waiting", "ready", "disposed"].includes(String(value.status)) &&
    Number.isSafeInteger(value.sessionEpoch) && Number(value.sessionEpoch) >= 0 &&
    (value.status !== "ready" || typeof value.sessionId === "string") &&
    (value.sessionId === undefined || typeof value.sessionId === "string" && value.sessionId.length > 0 && value.sessionId.length <= 256);
}
export function sameSnapshot(a: PageInspectionHostSnapshot, b: PageInspectionHostSnapshot) {
  return a.status === b.status && a.sessionId === b.sessionId && a.sessionEpoch === b.sessionEpoch;
}
export function allowedRequest(value: unknown, sessionId: string, leaseId?: string): value is PageInspectionRequest {
  if (!record(value) || !bounded(value)) return false;
  // These server operations are synthesized/filtered by the child, never forwarded verbatim.
  if (value.method === "server.list_sessions") return value.params === undefined && value.sessionId === undefined;
  if (value.method === "server.set_event_association") return record(value.params) && value.params.action === "set" && value.params.sessionId === sessionId;
  if (value.sessionId !== sessionId) return false;
  const request = { ...value, type: "request", id: "frame" };
  if (!isRpcRequest(request)) return false;
  if (value.method === "get_runtime_info") return value.params === undefined;
  if (validateComponentQueryRequest(request).ok) return true;
  if (value.method === "get_component_state") return validateStateRequest(request).ok;
  if (value.method === "overlay.highlight_component") return validateOverlayCommandRequest(request).ok;
  if (value.method === "overlay.set_inspect_mode") return leaseId !== undefined && record(value.params) &&
    value.params.interactionLeaseId === leaseId && validateOverlayCommandRequest(request as RpcRequest).ok;
  return false;
}
export const FRAME_CAPABILITIES = new Set(["component-index", "hook-state", "overlay-inspect", "interaction-control"]);
