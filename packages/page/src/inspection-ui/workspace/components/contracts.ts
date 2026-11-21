/** @aiPurpose Define the component reader's explicit scope, borrowed I/O and host coordination ports. */
import type { RuntimeInfo, RuntimeSession } from "@dancingai/inspection-contracts/protocol";
import type { DevtoolsTransport } from "@dancingai/api/inspection/transport";
import type { DevtoolsResource } from "../model.js";
import type { ComponentAction, ComponentState } from "./model.js";
export type ComponentRuntimeInfo = Omit<Readonly<RuntimeInfo>, "capabilities"> & {
  readonly capabilities: readonly string[];
};
export interface ComponentWorkspaceState extends ComponentState {
  readonly connection: {
    readonly status: "connected" | "connecting" | "disconnected";
  };
  readonly selectedSessionId: string | null;
  readonly sessions: DevtoolsResource<readonly Readonly<RuntimeSession>[]>;
  readonly runtimeInfo: DevtoolsResource<ComponentRuntimeInfo>;
}
export interface ComponentReadCommands {
  refreshComponents(options?: { readonly more?: boolean }): Promise<void>;
  expandComponent(componentId: string, options?: { readonly refresh?: boolean; readonly more?: boolean }): Promise<void>;
  selectComponent(componentId: string | null): Promise<void>;
  refreshComponentState(): Promise<void>;
}
/** The host owns session publication, current authority and broad selection/overlay invalidation. */
export interface ComponentReadContext {
  /** Optional host display budget for both root and direct-child reads; Protocol validates its bounds. */
  readonly limit?: number;
  readonly transport: Pick<DevtoolsTransport, "request">;
  getState(): ComponentWorkspaceState;
  dispatch(action: ComponentAction): void;
  assertActive(): void;
  isDisposed(): boolean;
  isCurrent(): boolean;
  beforeSelectComponent(componentId: string | null): void;
  beforeRefreshComponents(): void;
}
