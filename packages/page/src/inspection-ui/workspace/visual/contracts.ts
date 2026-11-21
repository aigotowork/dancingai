/** @aiPurpose Define admitted visual evidence commands and the narrow borrowed Console integration port. */
import type { RuntimeSession } from "@dancingai/inspection-contracts/protocol";
import type { DevtoolsTransport } from "@dancingai/api/inspection/transport";
import type { DevtoolsResource, IssueCapabilityView } from "../model.js";
import type { VisualAction, VisualState } from "./model.js";

export type VisualCapability = "visual-context" | "visual-anomalies" | "visual-comparison";
export type VisualChannel =
  | "visual"
  | "anomalies"
  | "snapshot-before"
  | "snapshot-after"
  | "comparison";
export interface VisualCommands {
  refreshVisualEvidence(): Promise<void>;
  refreshAnomalies(): Promise<void>;
  createVisualSnapshot(slot: "before" | "after", label?: string): Promise<void>;
  compareVisualSnapshots(): Promise<void>;
}
export interface VisualWorkspaceState extends VisualState {
  readonly connection: { readonly status: "connected" | "connecting" | "disconnected" };
  readonly selectedSessionId: string | null;
  readonly selectedComponentId: string | null;
  readonly sessions: DevtoolsResource<readonly Readonly<RuntimeSession>[]>;
  readonly runtimeInfo: DevtoolsResource<{ readonly capabilities: readonly string[] }>;
}
/** Hosts retain authority, connection and broad reset; immutable readiness replacement fences pending evidence. */
export interface VisualContext<Token, S extends VisualWorkspaceState = VisualWorkspaceState> {
  readonly transport: Pick<DevtoolsTransport, "request">;
  readonly store: { getState(): S; dispatch(action: VisualAction): void };
  readonly freshness: {
    begin(
      channel: VisualChannel,
      identity?: { readonly sessionId?: string; readonly componentId?: string },
    ): Token;
    isCurrent(token: Token, state: S): boolean;
    invalidate(channel: VisualChannel): void;
  };
  assertActive(): void;
  isDisposed(): boolean;
  requireRuntimeCapability(capability: VisualCapability): void;
}
export interface VisualView extends VisualState {
  readonly capabilities: readonly IssueCapabilityView[];
}
