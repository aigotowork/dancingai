/** @aiPurpose Bind one admitted Runtime's component-reading slice without connection or event ownership. */

import type { RuntimeSession } from "@dancingai/inspection-contracts/protocol";
import { isRuntimeSession } from "@dancingai/inspection-contracts/protocol";
import type { DevtoolsTransport } from "@dancingai/api/inspection/transport";
import { createComponentReadCommands } from "./commands.js";
import type {
  ComponentReadCommands,
  ComponentRuntimeInfo,
  ComponentWorkspaceState,
} from "./contracts.js";
import { parseRuntimeInfo } from "./parser.js";
import { type ComponentWorkspaceView, projectComponentWorkspace } from "./projection.js";
import { createInitialComponentState, reduceComponentState } from "./state.js";
export interface ComponentWorkspaceReaderOptions {
  readonly limit?: number;
  readonly session: Readonly<RuntimeSession>;
  readonly runtimeInfo: ComponentRuntimeInfo;
  readonly transport: Pick<DevtoolsTransport, "request">;
  /** Host-verified current admission. Dispose this reader when the connection/session/grant changes. */
  isCurrent(): boolean;
}
export interface ComponentWorkspaceReader {
  getState(): ComponentWorkspaceState;
  getView(): ComponentWorkspaceView;
  subscribe(listener: () => void): () => void;
  readonly commands: ComponentReadCommands;
  dispose(): void;
}
/** @aiPurpose Compose the shared commands and reducer for one explicitly admitted Runtime.
 * @aiUsage Supply validated host discovery/readiness and current lifetime; dispose before the borrowed transport. */
export function createComponentWorkspaceReader(
  options: ComponentWorkspaceReaderOptions,
): ComponentWorkspaceReader {
  if (!isRuntimeSession(options.session) || !options.isCurrent())
    throw new TypeError("Current admitted Runtime is required");
  const session = Object.freeze({ ...options.session }),
    info = parseRuntimeInfo(options.runtimeInfo);
  let disposed = false;
  let state: ComponentWorkspaceState = {
    ...createInitialComponentState(),
    connection: { status: "connected" },
    selectedSessionId: session.id,
    sessions: { status: "ready", data: [session] },
    runtimeInfo: { status: "ready", data: info },
  };
  let view = projectComponentWorkspace(state);
  const listeners = new Set<() => void>(),
    publish = () => {
      view = projectComponentWorkspace(state);
      for (const listener of listeners) listener();
    };
  const assertActive = () => {
    if (disposed) throw new Error("Component reader is disposed");
  };
  const commands = createComponentReadCommands({
    ...(options.limit === undefined ? {} : { limit: options.limit }),
    transport: options.transport,
    getState: () => state,
    dispatch(action) {
      if (!disposed) {
        state = reduceComponentState(state, action);
        publish();
      }
    },
    assertActive,
    isDisposed: () => disposed,
    isCurrent: () => !disposed && options.isCurrent(),
    beforeSelectComponent() {},
    beforeRefreshComponents() {},
  });
  return {
    getState: () => state,
    getView: () => view,
    commands,
    subscribe(listener) {
      assertActive();
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      state = {
        ...state,
        ...createInitialComponentState("disconnected"),
        connection: { status: "disconnected" },
        selectedSessionId: null,
        sessions: { status: "disconnected" },
        runtimeInfo: { status: "disconnected" },
      };
      publish();
      listeners.clear();
    },
  };
}
