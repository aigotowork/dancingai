import type { AuditAccessStatus } from "../../audits/access.js";
import type { AuditComponent } from "../../audits/contracts.js";
import type { AuditResourceKey, AuditState } from "../../audits/model.js";
/** Already admitted feature facts; no broad app state, connection construction or mutation authority. */
export interface AuditView {
  readonly connection: { readonly status: "connected" | "connecting" | "disconnected" };
  readonly selectedSession: { readonly id: string } | null;
  readonly selectedComponentId: string | null;
  readonly selectedComponent: AuditComponent | null;
  readonly review: {
    readonly insights: AuditState;
    readonly insightAccess: Readonly<Record<AuditResourceKey, AuditAccessStatus>>;
  };
}
