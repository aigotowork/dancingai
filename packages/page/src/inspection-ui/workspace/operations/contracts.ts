import type { DevtoolsTransport } from "@dancingai/api/inspection/transport";
import type { DevtoolsResource } from "../model.js";
import type { DevtoolsOperationState, OperationAction } from "./model.js";
/** Current admitted host facts. The host owns project/connection/session/component selection. */
export interface OperationHostState {
  readonly connection: { readonly status: "connected" | "connecting" | "disconnected" };
  readonly selectedSessionId: string | null;
  readonly selectedComponentId: string | null;
  readonly runtimeInfo: DevtoolsResource<{ readonly capabilities: readonly string[] }>;
  readonly operations: DevtoolsOperationState;
}
/** Existing stores retain their own reset and freshness authority, including capability replacement. */
export interface OperationContext<Token, S extends OperationHostState = OperationHostState> {
  readonly transport: Pick<DevtoolsTransport, "request">;
  readonly store: { getState(): S; dispatch(action: OperationAction): void };
  readonly freshness: {
    begin(
      channel: "operations" | "operation-traces",
      identity?: { readonly sessionId?: string; readonly componentId?: string },
    ): Token;
    isCurrent(token: Token, state: S): boolean;
    invalidate(channel: "operations" | "operation-traces"): void;
  };
  assertActive(): void;
  isDisposed(): boolean;
  requireRuntimeCapability(capability: string): void;
  now(): number;
  nextId(namespace: "attempt"): string;
}
export interface OperationCommands {
  refreshOperations(): Promise<void>;
  selectOperation(operationId: string): void;
  updateOperationParameter(operationId: string, name: string, text: string): void;
  requestOperation(operationId: string): Promise<void>;
  confirmOperation(): Promise<void>;
  cancelOperation(): void;
  refreshOperationTraces(limit?: number): Promise<void>;
}
