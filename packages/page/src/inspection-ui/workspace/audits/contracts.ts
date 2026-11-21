import type { RuntimeSession } from "@dancingai/inspection-contracts/protocol";
import type { DevtoolsTransport } from "@dancingai/api/inspection/transport";
import type { DevtoolsResource } from "../model.js";
import type { AuditAction, AuditPromotionSelection, AuditState } from "./model.js";

/** Validated host facts only; discovery, authority and the broad Console store remain host-owned. */
export interface AuditWorkspaceState {
  readonly connection: { readonly status: "connected" | "connecting" | "disconnected" };
  readonly selectedSessionId: string | null;
  readonly sessions: DevtoolsResource<readonly Readonly<RuntimeSession>[]>;
  readonly runtimeInfo: DevtoolsResource<{ readonly capabilities: readonly string[] }>;
  readonly selectedComponentId: string | null;
  readonly reviewInsights: AuditState;
}
export interface AuditComponent {
  readonly id: string;
  readonly displayName: string;
}
export type AuditChannel =
  | "component-audit"
  | "review-audit"
  | "review-anomalies"
  | "review-promotion";
/** Advanced binding for hosts with an existing state/freshness authority. Dispose that authority before borrowed I/O. */
export interface AuditContext<Token, S extends AuditWorkspaceState = AuditWorkspaceState> {
  readonly transport: Pick<DevtoolsTransport, "request">;
  readonly store: { getState(): S; dispatch(action: AuditAction): void };
  readonly freshness: {
    begin(
      channel: AuditChannel,
      identity?: { readonly sessionId?: string; readonly componentId?: string },
    ): Token;
    isCurrent(token: Token, state: S): boolean;
    invalidate(channel: AuditChannel): void;
  };
  getSelectedComponent(): AuditComponent | null;
  assertActive(): void;
  isDisposed(): boolean;
  now(): number;
  nextId(namespace: "review" | "promotion"): string;
}
export interface ComponentAuditCommands {
  runComponentAudit(): Promise<void>;
  retryComponentAudit(): Promise<void>;
}
export interface AuditCommands extends ComponentAuditCommands {
  refreshReviewReadiness(): Promise<void>;
  loadAuditRun(runId: string): Promise<void>;
  detectReviewAnomalies(): Promise<void>;
  promoteFinding(selection: AuditPromotionSelection): Promise<void>;
}
/** Callbacks do not confer new authority. A navigation must use the returned canonical Issue identity. */
export interface AuditHostCommands {
  refreshReviewReadiness(): Promise<void>;
  refreshIssues(): Promise<void>;
  selectIssue(issueId: string): Promise<void>;
}
