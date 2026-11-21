/** @aiPurpose Bind the shared authenticated history commands to one state slice and borrowed transport lifetime. */
import type {
  DevtoolsConnectionSnapshot,
  DevtoolsTransport,
} from "@dancingai/api/inspection/transport";
import { sameHistoryAuthority } from "./authority.js";
import type {
  AuthenticatedHistorySnapshot,
  ReviewHistoryCommands,
  ReviewHistoryTransport,
} from "./contracts.js";
import { createReviewHistoryFeature } from "./feature.js";
import { createInitialReviewHistory, reduceReviewHistory } from "./state.js";
export interface AuthenticatedHistoryReaderOptions {
  readonly transport: ReviewHistoryTransport & Pick<DevtoolsTransport, "subscribeConnection">;
  readonly now?: () => number;
}
export interface AuthenticatedHistoryReader {
  getState(): AuthenticatedHistorySnapshot;
  subscribe(listener: () => void): () => void;
  readonly commands: ReviewHistoryCommands;
  dispose(): void;
}
/**
 * @aiPurpose Bind one history slice to current authenticated transport.
 * @aiUsage Borrow an explicitly authenticated public transport; subscribe, invoke explicit commands, then dispose before host transport cleanup.
 * @aiBehavior Construction performs no reads; disposal clears state without closing the borrowed transport.
 */
export function createAuthenticatedHistoryReader({
  transport,
  now = Date.now,
}: AuthenticatedHistoryReaderOptions): AuthenticatedHistoryReader {
  const initial = transport.getConnectionSnapshot();
  if (initial.authentication === undefined)
    throw new TypeError("Authenticated History requires an explicitly authenticated transport");
  let disposed = false;
  let state: AuthenticatedHistorySnapshot = {
    connection: initial,
    history: createInitialReviewHistory(initial.status === "connected" ? "idle" : "disconnected"),
  };
  const listeners = new Set<() => void>();
  const publish = () => {
    for (const listener of listeners) listener();
  };
  const assertActive = () => {
    if (disposed) throw new Error("Authenticated History reader is disposed");
  };
  function connectionChanged(connection: DevtoolsConnectionSnapshot) {
    if (disposed) return;
    const reset =
      connection.status !== "connected" ||
      !sameHistoryAuthority(state.connection.authentication, connection.authentication);
    state = {
      connection,
      history: reset
        ? createInitialReviewHistory(
            connection.status === "connected" && connection.authentication
              ? "idle"
              : "disconnected",
          )
        : state.history,
    };
    publish();
  }
  const stop = transport.subscribeConnection(connectionChanged);
  // A transport may change during subscription; capture its current authority once more.
  connectionChanged(transport.getConnectionSnapshot());
  const commands = createReviewHistoryFeature({
    transport,
    now,
    assertActive,
    isDisposed: () => disposed,
    getHistory: () => state.history,
    getConnection: () => state.connection,
    update(patch) {
      if (!disposed) {
        state = { ...state, history: reduceReviewHistory(state.history, patch) };
        publish();
      }
    },
  });
  return {
    getState: () => state,
    commands,
    subscribe(listener) {
      assertActive();
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      stop();
      state = {
        connection: { status: "disconnected", failure: null, authentication: null },
        history: createInitialReviewHistory("disconnected"),
      };
      publish();
      listeners.clear();
    },
  };
}
