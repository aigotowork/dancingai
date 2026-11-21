/** @aiPurpose Preserve bounded component reads with exact scope, identity and resource-slot freshness. */
import {
  isDiveIntoComponentResult,
  isGetComponentSourceResult,
  isGetComponentStateResult,
  isGetComponentSummaryResult,
  isGetPageSnapshotParams,
  isGetPageSnapshotResult,
  isRuntimeInfo,
  RPC_METHODS,
} from "@dancingai/inspection-contracts/protocol";
import { applicationValidationError, normalizeApplicationFailure } from "../failure.js";
import type { ComponentReadCommands, ComponentReadContext } from "./contracts.js";
import { freezeComponents, freezeSource } from "./parser.js";
import { findComponent } from "./projection.js";

/** @aiPurpose Read current component identity, source and explicitly requested named state.
 * @aiUsage Bind one slice through the context; the host fences connection/session lifetime and broader selection effects. */
export function createComponentReadCommands(context: ComponentReadContext): ComponentReadCommands {
  const rootParams = {
    depth: 1 as const,
    ...(context.limit === undefined ? {} : { limit: context.limit }),
  };
  if (!isGetPageSnapshotParams(rootParams)) throw new RangeError("Invalid component read limit");
  let rootPaging = false;
  const state = context.getState,
    dispatch = context.dispatch;
  function scope() {
    const value = state();
    if (
      context.isDisposed() ||
      !context.isCurrent() ||
      value.connection.status !== "connected" ||
      value.selectedSessionId === null ||
      value.sessions.status !== "ready"
    )
      return null;
    return value.sessions.data.find((session) => session.id === value.selectedSessionId) ?? null;
  }
  function knownInTree(id: string) {
    const value = state();
    return findComponent({ ...value, componentSummary: { status: "idle" } }, id) !== null;
  }
  function supported(capability: string) {
    const info = state().runtimeInfo;
    return (
      info.status === "ready" &&
      isRuntimeInfo(info.data) &&
      info.data.capabilities.includes(capability)
    );
  }
  function capture(
    session: NonNullable<ReturnType<typeof scope>>,
    resource: () => unknown,
    componentId?: string,
    capability = "component-index",
  ) {
    const currentResource = resource();
    return () => {
      const current = scope();
      return (
        current !== null &&
        current.id === session.id &&
        current.projectId === session.projectId &&
        resource() === currentResource &&
        supported(capability) &&
        (componentId === undefined || state().selectedComponentId === componentId)
      );
    };
  }
  async function summary(session: NonNullable<ReturnType<typeof scope>>, componentId: string) {
    dispatch({ type: "component.summary.loading" });
    const current = capture(session, () => state().componentSummary, componentId);
    const params = { componentId };
    try {
      const result = await context.transport.request({
        method: RPC_METHODS.getComponentSummary,
        params,
        sessionId: session.id,
      });
      if (!current()) return false;
      if (!isGetComponentSummaryResult(result, params))
        throw applicationValidationError("Invalid component summary response");
      const [component] = freezeComponents([result.component]);
      if (!component) return false;
      dispatch({ type: "component.summary.resolved", component });
      return true;
    } catch (error) {
      if (current())
        dispatch({
          type: "component.summary.failed",
          failure: normalizeApplicationFailure(error),
        });
      return false;
    }
  }
  return {
    async refreshComponents(options) {
      context.assertActive();
      const session = scope();
      if (!session || rootPaging) return;
      const previous = state().componentTree;
      const oldTree = previous.status === "ready" || previous.status === "empty" ? previous.data : undefined;
      if (options?.more && (!oldTree?.nextCursor || oldTree.roots.length >= 1000)) return;
      if (!options?.more) { context.beforeRefreshComponents(); dispatch({ type: "components.loading" }); }
      if (!supported("component-index")) {
        dispatch({
          type: "components.failed",
          failure: applicationValidationError(
            "Runtime component index is unavailable or incompatible",
          ),
        });
        return;
      }
      const current = capture(session, () => state().componentTree);
      const params = { ...rootParams, ...(options?.more ? { cursor: oldTree!.nextCursor! } : supported("component-exploration") ? { cursor: null } : {}) };
      rootPaging = true;
      try {
        const result = await context.transport.request({
          method: RPC_METHODS.getPageSnapshot,
          params,
          sessionId: session.id,
        });
        if (!current()) return;
        if (!isGetPageSnapshotResult(result, params))
          throw applicationValidationError("Invalid page snapshot response");
        if (options?.more && result.components.some(item => oldTree!.roots.some(old => old.id === item.id))) throw applicationValidationError("Component page repeats an earlier root");
        dispatch({
          type: "components.resolved",
          ...(options?.more ? { append: true } : {}),
          componentTree: {
            roots: options?.more ? Object.freeze([...oldTree!.roots, ...freezeComponents(result.components)]) : freezeComponents(result.components),
            ...(result.nextCursor === undefined ? {} : { nextCursor: result.nextCursor }),
            capturedAt: result.capturedAt,
            truncated: result.truncated,
          },
        });
      } catch (error) {
        if (current())
          dispatch({
            type: "components.failed",
            failure: normalizeApplicationFailure(error),
          });
      } finally { rootPaging = false; }
    },
    async expandComponent(componentId, options) {
      context.assertActive();
      const session = scope();
      if (!session) return;
      if (!knownInTree(componentId)) throw new RangeError(`Unknown component: ${componentId}`);
      if (!supported("component-index"))
        throw new RangeError("Runtime capability unavailable: component-index");
      const resource = state().componentChildren[componentId];
      if (resource?.status === "loading") return;
      if (options?.more && resource?.status !== "ready" && resource?.status !== "empty") return;
      const previousChildren = resource?.status === "ready" || resource?.status === "empty" ? resource.data : [];
      const cursor = state().componentChildrenCursor?.[componentId];
      if (options?.more && (!cursor || previousChildren.length >= 1000)) return;
      if (!options?.more && !options?.refresh && (resource?.status === "ready" || resource?.status === "empty"))
        return;
      dispatch({ type: "component.children.loading", componentId });
      const current = capture(session, () => state().componentChildren[componentId]);
      const params = {
        componentId,
        ...(options?.more ? { cursor: cursor! } : supported("component-exploration") ? { cursor: null } : {}),
        ...(context.limit === undefined ? {} : { limit: context.limit }),
      };
      try {
        const result = await context.transport.request({
          method: RPC_METHODS.diveIntoComponent,
          params,
          sessionId: session.id,
        });
        if (!current()) return;
        if (!isDiveIntoComponentResult(result, params))
          throw applicationValidationError("Invalid component children response");
        if (options?.more && result.children.some(item => previousChildren.some(old => old.id === item.id))) throw applicationValidationError("Component page repeats an earlier child");
        dispatch({
          type: "component.children.resolved",
          componentId,
          children: options?.more ? Object.freeze([...previousChildren, ...freezeComponents(result.children)]) : freezeComponents(result.children),
          truncated: result.truncated,
          ...(result.nextCursor === undefined ? {} : { nextCursor: result.nextCursor }),
        });
      } catch (error) {
        if (current())
          dispatch({
            type: "component.children.failed",
            componentId,
            failure: normalizeApplicationFailure(error),
          });
      }
    },
    async selectComponent(componentId) {
      context.assertActive();
      if (componentId !== null && componentId.trim().length === 0)
        throw new RangeError("Component ID must be non-empty");
      context.beforeSelectComponent(componentId);
      dispatch({ type: "component.selection.changed", componentId });
      const session = scope();
      if (componentId === null || session === null) return;
      if (!supported("component-index"))
        throw new RangeError("Runtime capability unavailable: component-index");
      // Reserve the source slot before identity validation so a retry revokes earlier source work.
      dispatch({ type: "component.source.loading" });
      const current = capture(session, () => state().componentSource, componentId);
      if (!knownInTree(componentId) && !(await summary(session, componentId))) {
        const identity = state().componentSummary;
        if (current() && identity.status === "error")
          dispatch({
            type: "component.source.failed",
            failure: identity.failure,
          });
        return;
      }
      if (!current()) return;
      const params = { componentId };
      try {
        const result = await context.transport.request({
          method: RPC_METHODS.getComponentSource,
          params,
          sessionId: session.id,
        });
        if (!current()) return;
        if (!isGetComponentSourceResult(result, params))
          throw applicationValidationError("Invalid component source response");
        dispatch({
          type: "component.source.resolved",
          source: result.source === null ? null : freezeSource(result.source),
        });
      } catch (error) {
        if (current())
          dispatch({
            type: "component.source.failed",
            failure: normalizeApplicationFailure(error),
          });
      }
    },
    async refreshComponentState() {
      context.assertActive();
      const session = scope(),
        componentId = state().selectedComponentId;
      if (!session || componentId === null) return;
      if (!supported("hook-state"))
        throw new RangeError("Runtime capability unavailable: hook-state");
      if (!findComponent(state(), componentId))
        throw new RangeError("Component identity is not verified");
      dispatch({ type: "component.state.loading" });
      const current = capture(session, () => state().componentState, componentId, "hook-state");
      const params = { componentId };
      try {
        const result = await context.transport.request({
          method: RPC_METHODS.getComponentState,
          params,
          sessionId: session.id,
        });
        if (!current()) return;
        if (!isGetComponentStateResult(result, params))
          throw applicationValidationError("Invalid component state response");
        dispatch({ type: "component.state.resolved", result });
      } catch (error) {
        if (current())
          dispatch({
            type: "component.state.failed",
            failure: normalizeApplicationFailure(error),
          });
      }
    },
  };
}
