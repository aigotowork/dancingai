import {
  type GetIssueScreenshotParams,
  type GetReviewIssueCapturePlanParams,
  type GetStyleAttributionParams,
  isGetIssueScreenshotParams,
  isGetIssueScreenshotResult,
  isGetReviewIssueCapturePlanParams,
  isGetReviewIssueCapturePlanResult,
  isGetStyleAttributionParams,
  isGetStyleAttributionResult,
  RPC_METHODS,
} from "@dancingai/inspection-contracts/protocol";
import type { ComponentDebugBus } from "../../runtime/core/index.js";
import type { RuntimeWsConnection } from "../../transport/index.js";
import type { ClientReviewCapturePlanner } from "./review-capture-planner.js";
import type {
  ClientRuntimeReviewSessionLifecycle,
  ClientRuntimeReviewSessionSnapshot,
} from "./runtime-review-session-lifecycle.js";
import type { ClientStyleAttributionLifecycle } from "./style-attribution-lifecycle.js";

const PLAN_CAPABILITY = "review-issue-capture-plan";
const STYLE_CAPABILITY = "style-attribution";

export interface ClientRuntimeReviewRpcLifecycleOptions {
  readonly bus: Pick<ComponentDebugBus, "getIssueScreenshot" | "registerRuntimeCapability">;
  readonly projectId: string;
  readonly planner: ClientReviewCapturePlanner;
  readonly sessions: ClientRuntimeReviewSessionLifecycle;
  readonly styleAttribution?: ClientStyleAttributionLifecycle;
}

export interface ClientRuntimeReviewRpcLifecycle {
  activate(): unknown;
  activateStyleAttribution(): unknown;
  bindConnection(connection: RuntimeWsConnection): void;
  unbindConnection(): unknown;
  dispose(): unknown;
}

interface Binding {
  readonly connection: RuntimeWsConnection;
  readonly epoch: number;
  readonly controller: AbortController;
  readonly unregister: Array<() => void>;
  terminal: boolean;
  handlersRegistered: boolean;
}

/** Owns Protocol 3 Runtime Review handlers for one current connection epoch. */
export function createClientRuntimeReviewRpcLifecycle(
  options: ClientRuntimeReviewRpcLifecycleOptions,
): ClientRuntimeReviewRpcLifecycle {
  let binding: Binding | undefined;
  let epoch = 0;
  let active = false;
  let styleActive = false;
  let disposed = false;
  let releasePlanCapability: (() => void) | undefined;
  let releaseStyleCapability: (() => void) | undefined;

  return { activate, activateStyleAttribution, bindConnection, unbindConnection, dispose };

  function activate(): unknown {
    if (disposed) throw new Error("Cannot activate disposed Runtime Review RPC lifecycle");
    if (active) return undefined;
    try {
      releasePlanCapability = options.bus.registerRuntimeCapability(PLAN_CAPABILITY);
      active = true;
      if (binding !== undefined) registerHandlers(binding);
      return undefined;
    } catch (error) {
      releasePlanCapability?.();
      releasePlanCapability = undefined;
      active = false;
      return error;
    }
  }

  function activateStyleAttribution(): unknown {
    if (disposed) throw new Error("Cannot activate disposed Runtime Review RPC lifecycle");
    if (options.styleAttribution === undefined || styleActive) return undefined;
    try {
      releaseStyleCapability = options.bus.registerRuntimeCapability(STYLE_CAPABILITY);
      styleActive = true;
      return undefined;
    } catch (error) {
      releaseStyleCapability = undefined;
      styleActive = false;
      return error;
    }
  }

  function bindConnection(connection: RuntimeWsConnection): void {
    if (disposed) throw new Error("Cannot bind disposed Runtime Review RPC lifecycle");
    if (binding !== undefined) throw new Error("Runtime Review RPC connection is already bound");
    const current: Binding = {
      connection,
      epoch: ++epoch,
      controller: new AbortController(),
      unregister: [],
      terminal: false,
      handlersRegistered: false,
    };
    binding = current;
    try {
      if (active) registerHandlers(current);
      current.unregister.push(
        connection.subscribeLifecycle((observation) => {
          if (!isCurrent(current) || observation.state === "ready") return;
          current.terminal = true;
          current.controller.abort();
          cleanup(current.unregister);
        }),
      );
    } catch (error) {
      const cleanupError = unbindConnection();
      throw cleanupError ?? error;
    }
  }

  function registerHandlers(current: Binding): void {
    if (current.handlersRegistered) return;
    const cleanupStart = current.unregister.length;
    try {
      current.unregister.push(
        current.connection.registerHandler(RPC_METHODS.getReviewIssueCapturePlan, (params) =>
          getCapturePlan(current, params),
        ),
        current.connection.registerHandler(RPC_METHODS.getIssueScreenshot, (params) =>
          getIssueScreenshot(current, params),
        ),
      );
      if (options.styleAttribution !== undefined) {
        current.unregister.push(
          current.connection.registerHandler(RPC_METHODS.getStyleAttribution, (params) =>
            getStyleAttribution(current, params),
          ),
        );
      }
      current.handlersRegistered = true;
    } catch (error) {
      const cleanupError = cleanupFrom(current.unregister, cleanupStart);
      throw cleanupError ?? error;
    }
  }

  function unbindConnection(): unknown {
    const current = binding;
    if (current === undefined) return undefined;
    binding = undefined;
    epoch += 1;
    current.terminal = true;
    current.controller.abort();
    return cleanup(current.unregister);
  }

  function dispose(): unknown {
    if (disposed) return undefined;
    disposed = true;
    let firstError = unbindConnection();
    try {
      releaseStyleCapability?.();
    } catch (error) {
      firstError ??= error;
    }
    try {
      releasePlanCapability?.();
    } catch (error) {
      firstError ??= error;
    }
    releaseStyleCapability = undefined;
    releasePlanCapability = undefined;
    active = false;
    styleActive = false;
    return firstError;
  }

  function getCapturePlan(current: Binding, value: unknown): unknown {
    assertCurrent(current);
    if (!isGetReviewIssueCapturePlanParams(value)) {
      throw new TypeError("Invalid Review capture-plan params");
    }
    const params: GetReviewIssueCapturePlanParams = value;
    const session = options.sessions.getSnapshot();
    if (session.sessionId === undefined || session.disposed) {
      const unavailable = { status: "unavailable", reason: "runtime-not-ready" } as const;
      assertCurrent(current);
      if (!isGetReviewIssueCapturePlanResult(unavailable, params)) {
        throw new TypeError("Invalid Review capture-plan result");
      }
      return unavailable;
    }
    const result = {
      status: "available" as const,
      plan: options.planner.evaluate(params.selection, {
        includeScreenshot: params.includeScreenshot === true,
      }),
    };
    assertCurrent(current);
    if (!isGetReviewIssueCapturePlanResult(result, params)) {
      throw new TypeError("Invalid Review capture-plan result");
    }
    return result;
  }

  function getIssueScreenshot(current: Binding, value: unknown): unknown {
    assertCurrent(current);
    if (!isGetIssueScreenshotParams(value)) throw new TypeError("Invalid Issue Screenshot params");
    const params: GetIssueScreenshotParams = value;
    const sessionId = requireSession(current);
    const result = options.bus.getIssueScreenshot(params);
    const scope = {
      issueId: params.issueId,
      referenceId: params.referenceId,
      projectId: options.projectId,
      sessionId,
    };
    const projected =
      result.status === "found"
        ? {
            status: "found" as const,
            ...scope,
            mimeType: result.artifact.mimeType,
            width: result.artifact.width,
            height: result.artifact.height,
            base64: result.artifact.base64,
            capturedAt: result.artifact.capturedAt,
            ...(result.artifact.role === undefined ? {} : { role: result.artifact.role }),
            ...(result.artifact.sourceComponentId === undefined ? {} : { sourceComponentId: result.artifact.sourceComponentId }),
            ...(result.artifact.sampling === undefined ? {} : { sampling: result.artifact.sampling }),
          }
        : result.status === "not-found"
          ? { status: "not-found" as const, ...scope }
          : {
              status: "unavailable" as const,
              reason: result.status === "unavailable" ? result.reason : "artifact-unavailable",
              ...scope,
            };
    assertCurrent(current);
    if (!isGetIssueScreenshotResult(projected, params, sessionId)) {
      throw new TypeError("Invalid Issue Screenshot result");
    }
    return projected;
  }

  async function getStyleAttribution(current: Binding, value: unknown): Promise<unknown> {
    assertCurrent(current);
    if (!isGetStyleAttributionParams(value)) {
      throw new TypeError("Invalid style attribution params");
    }
    const params: GetStyleAttributionParams = value;
    const session = requireSessionSnapshot(current);
    if (!styleActive || options.styleAttribution === undefined) {
      const unavailable = {
        status: "unavailable",
        componentId: params.componentId,
        reason: "component-unavailable",
      } as const;
      if (!isGetStyleAttributionResult(unavailable, params)) {
        throw new TypeError("Invalid style attribution result");
      }
      return unavailable;
    }
    const result = await options.styleAttribution.capture(params, current.controller.signal);
    assertCurrent(current);
    assertSessionSnapshot(current, session);
    if (!isGetStyleAttributionResult(result, params)) {
      throw new TypeError("Invalid style attribution result");
    }
    return result;
  }

  function requireSession(current: Binding): string {
    return requireSessionSnapshot(current).sessionId as string;
  }

  function requireSessionSnapshot(current: Binding): ClientRuntimeReviewSessionSnapshot & {
    readonly sessionId: string;
  } {
    assertCurrent(current);
    const snapshot = options.sessions.getSnapshot();
    if (snapshot.sessionId === undefined || snapshot.disposed) {
      throw new Error("Runtime Review session is unavailable");
    }
    return snapshot as ClientRuntimeReviewSessionSnapshot & { readonly sessionId: string };
  }

  function assertSessionSnapshot(
    current: Binding,
    expected: ClientRuntimeReviewSessionSnapshot & { readonly sessionId: string },
  ): void {
    assertCurrent(current);
    const snapshot = options.sessions.getSnapshot();
    if (
      snapshot.disposed ||
      snapshot.epoch !== expected.epoch ||
      snapshot.sessionId !== expected.sessionId
    ) {
      throw new Error("Runtime Review request session was replaced");
    }
  }

  function isCurrent(current: Binding): boolean {
    return !disposed && binding === current && current.epoch === epoch && !current.terminal;
  }

  function assertCurrent(current: Binding): void {
    if (!isCurrent(current)) throw new Error("Runtime Review request belongs to an inactive epoch");
  }
}

function cleanup(cleanups: Array<() => void>): unknown {
  let firstError: unknown;
  for (const remove of cleanups.splice(0).reverse()) {
    try {
      remove();
    } catch (error) {
      firstError ??= error;
    }
  }
  return firstError;
}

function cleanupFrom(cleanups: Array<() => void>, start: number): unknown {
  const pending = cleanups.splice(start);
  return cleanup(pending);
}
