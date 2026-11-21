/** @aiPurpose Execute bounded visual evidence requests and correlate every publication to its admitted target. */
import {
  type CaptureVisualContextParams,
  type CompareVisualSnapshotsParams,
  type CreateVisualSnapshotParams,
  type DetectVisualAnomaliesParams,
  type GetComponentBoxParams,
  type GetComputedStyleParams,
  type GetStyleAttributionParams,
  type GetStyleSourcesParams,
  isCaptureVisualContextResult,
  isCompareVisualSnapshotsResult,
  isCreateVisualSnapshotResult,
  isDetectVisualAnomaliesResult,
  isGetComponentBoxResult,
  isGetComputedStyleResult,
  isGetStyleAttributionResult,
  isGetStyleSourcesResult,
  RPC_METHODS,
} from "@dancingai/inspection-contracts/protocol";
import type {
  VisualContext,
  VisualCommands,
  VisualWorkspaceState,
  VisualChannel,
} from "./contracts.js";

import { applicationValidationError, normalizeApplicationFailure } from "../failure.js";

/** @aiPurpose Share the original visual requests across broad-store and independent hosts. @aiUsage Supply one admitted state/freshness authority; no I/O occurs on construction. */
export function createVisualFeature<Token, S extends VisualWorkspaceState>(
  context: VisualContext<Token, S>,
): VisualCommands {
  // Readiness is immutable host publication; withdrawal and re-admission cannot revive old work.
  const admissions = new Map<Token, { readiness: S["runtimeInfo"]; projectId?: string }>();
  const channelTokens = new Map<VisualChannel, Token>();
  const begin = (
    channel: VisualChannel,
    identity: { sessionId: string; componentId: string },
  ): Token => {
    const token = context.freshness.begin(channel, identity);
    const previous = channelTokens.get(channel);
    if (previous !== undefined) admissions.delete(previous);
    channelTokens.set(channel, token);
    const project = projectId();
    admissions.set(token, {
      readiness: context.store.getState().runtimeInfo,
      ...(project === undefined ? {} : { projectId: project }),
    });
    return token;
  };
  const isCurrent = (token: Token): boolean => {
    const state = context.store.getState();
    return (
      !context.isDisposed() &&
      state.connection.status === "connected" &&
      state.runtimeInfo === admissions.get(token)?.readiness &&
      projectId() === admissions.get(token)?.projectId &&
      context.freshness.isCurrent(token, state)
    );
  };
  const projectId = (): string | undefined => {
    const state = context.store.getState();
    return state.sessions.status === "ready"
      ? state.sessions.data.find((session) => session.id === state.selectedSessionId)?.projectId
      : undefined;
  };
  const matchesProject = (token: Token, value: { projectId: string }): boolean => {
    const project = admissions.get(token)?.projectId;
    return project === undefined || value.projectId === project;
  };

  const requestVisualContext = async (
    params: CaptureVisualContextParams,
    token: Token,
    sessionId: string,
  ): Promise<void> => {
    try {
      if (!isCurrent(token)) return;
      const result = await context.transport.request({
        method: RPC_METHODS.captureVisualContext,
        params,
        sessionId,
      });
      if (!isCurrent(token)) return;
      if (!isCaptureVisualContextResult(result, params)) {
        throw applicationValidationError("Invalid visual context response");
      }
      context.store.dispatch({ type: "visual.context.resolved", result });
    } catch (error) {
      if (!isCurrent(token)) return;
      context.store.dispatch({
        type: "visual.context.failed",
        failure: normalizeApplicationFailure(error),
      });
    }
  };

  const requestVisualBox = async (
    params: GetComponentBoxParams,
    token: Token,
    sessionId: string,
  ): Promise<void> => {
    try {
      if (!isCurrent(token)) return;
      const result = await context.transport.request({
        method: RPC_METHODS.getComponentBox,
        params,
        sessionId,
      });
      if (!isCurrent(token)) return;
      if (!isGetComponentBoxResult(result, params)) {
        throw applicationValidationError("Invalid component box response");
      }
      context.store.dispatch({ type: "visual.box.resolved", result });
    } catch (error) {
      if (!isCurrent(token)) return;
      context.store.dispatch({
        type: "visual.box.failed",
        failure: normalizeApplicationFailure(error),
      });
    }
  };

  const requestComputedStyle = async (
    params: GetComputedStyleParams,
    token: Token,
    sessionId: string,
  ): Promise<void> => {
    try {
      if (!isCurrent(token)) return;
      const result = await context.transport.request({
        method: RPC_METHODS.getComputedStyle,
        params,
        sessionId,
      });
      if (!isCurrent(token)) return;
      if (!isGetComputedStyleResult(result, params)) {
        throw applicationValidationError("Invalid computed style response");
      }
      context.store.dispatch({ type: "visual.computed-style.resolved", result });
    } catch (error) {
      if (!isCurrent(token)) return;
      context.store.dispatch({
        type: "visual.computed-style.failed",
        failure: normalizeApplicationFailure(error),
      });
    }
  };

  const requestStyleSources = async (
    params: GetStyleSourcesParams,
    token: Token,
    sessionId: string,
  ): Promise<void> => {
    try {
      if (!isCurrent(token)) return;
      const result = await context.transport.request({
        method: RPC_METHODS.getStyleSources,
        params,
        sessionId,
      });
      if (!isCurrent(token)) return;
      if (!isGetStyleSourcesResult(result, params)) {
        throw applicationValidationError("Invalid style source response");
      }
      context.store.dispatch({ type: "visual.style-sources.resolved", result });
    } catch (error) {
      if (!isCurrent(token)) return;
      context.store.dispatch({
        type: "visual.style-sources.failed",
        failure: normalizeApplicationFailure(error),
      });
    }
  };

  const requestStyleAttribution = async (
    params: GetStyleAttributionParams,
    token: Token,
    sessionId: string,
  ): Promise<void> => {
    try {
      if (!isCurrent(token)) return;
      const result = await context.transport.request({
        method: RPC_METHODS.getStyleAttribution,
        params,
        sessionId,
      });
      if (!isCurrent(token)) return;
      if (!isGetStyleAttributionResult(result, params)) {
        throw applicationValidationError("Invalid style attribution response");
      }
      context.store.dispatch({ type: "visual.style-attribution.resolved", result });
    } catch (error) {
      if (!isCurrent(token)) return;
      context.store.dispatch({
        type: "visual.style-attribution.failed",
        failure: normalizeApplicationFailure(error),
      });
    }
  };

  return {
    async refreshVisualEvidence() {
      context.assertActive();
      const { selectedSessionId, selectedComponentId, connection } = context.store.getState();
      if (
        selectedSessionId === null ||
        selectedComponentId === null ||
        connection.status !== "connected"
      ) {
        return;
      }
      context.requireRuntimeCapability("visual-context");
      const token = begin("visual", {
        sessionId: selectedSessionId,
        componentId: selectedComponentId,
      });
      const contextParams: CaptureVisualContextParams = {
        componentId: selectedComponentId,
        includeChildren: true,
        includeDom: true,
        includeComputedStyle: true,
        includeStyleSources: true,
        maxBoxes: 32,
        maxCssProperties: 24,
      };
      const boxParams: GetComponentBoxParams = { componentId: selectedComponentId };
      const styleParams: GetComputedStyleParams = {
        componentId: selectedComponentId,
        maxProperties: 24,
      };
      const sourceParams: GetStyleSourcesParams = {
        componentId: selectedComponentId,
        maxSources: 24,
      };
      const attributionParams: GetStyleAttributionParams = {
        componentId: selectedComponentId,
        maxSources: 24,
      };
      context.store.dispatch({ type: "visual.loading" });
      await Promise.all([
        requestVisualContext(contextParams, token, selectedSessionId),
        requestVisualBox(boxParams, token, selectedSessionId),
        requestComputedStyle(styleParams, token, selectedSessionId),
        requestStyleSources(sourceParams, token, selectedSessionId),
        requestStyleAttribution(attributionParams, token, selectedSessionId),
      ]);
    },
    async refreshAnomalies() {
      context.assertActive();
      const { selectedSessionId, selectedComponentId, connection } = context.store.getState();
      if (
        selectedSessionId === null ||
        selectedComponentId === null ||
        connection.status !== "connected"
      ) {
        return;
      }
      context.requireRuntimeCapability("visual-anomalies");
      const token = begin("anomalies", {
        sessionId: selectedSessionId,
        componentId: selectedComponentId,
      });
      const params: DetectVisualAnomaliesParams = {
        target: { type: "component", componentId: selectedComponentId },
        maxAnomalies: 16,
      };
      context.store.dispatch({ type: "anomalies.loading" });
      try {
        if (!isCurrent(token)) return;
        const result = await context.transport.request({
          method: RPC_METHODS.detectVisualAnomalies,
          params,
          sessionId: selectedSessionId,
        });
        if (!isCurrent(token)) return;
        if (
          !isDetectVisualAnomaliesResult(result, params, selectedSessionId) ||
          !matchesProject(token, result)
        ) {
          throw applicationValidationError("Invalid visual anomaly response");
        }
        context.store.dispatch({ type: "anomalies.resolved", result });
      } catch (error) {
        if (!isCurrent(token)) return;
        context.store.dispatch({
          type: "anomalies.failed",
          failure: normalizeApplicationFailure(error),
        });
      }
    },
    async createVisualSnapshot(slot, label) {
      context.assertActive();
      const { selectedSessionId, selectedComponentId, connection } = context.store.getState();
      if (
        selectedSessionId === null ||
        selectedComponentId === null ||
        connection.status !== "connected"
      ) {
        return;
      }
      context.requireRuntimeCapability("visual-comparison");
      context.freshness.invalidate("comparison");
      const token = begin(slot === "before" ? "snapshot-before" : "snapshot-after", {
        sessionId: selectedSessionId,
        componentId: selectedComponentId,
      });
      const params: CreateVisualSnapshotParams = {
        target: { type: "component", componentId: selectedComponentId },
        ...(label === undefined || label.trim().length === 0 ? {} : { label: label.trim() }),
        includeComputedStyle: true,
        includeRelations: true,
        includeAnomalies: true,
        maxBoxes: 32,
        maxCssProperties: 24,
        maxAnomalies: 16,
      };
      context.store.dispatch({ type: "visual-comparison.snapshot.loading", slot });
      try {
        if (!isCurrent(token)) return;
        const result = await context.transport.request({
          method: RPC_METHODS.createVisualSnapshot,
          params,
          sessionId: selectedSessionId,
        });
        if (!isCurrent(token)) return;
        if (
          !isCreateVisualSnapshotResult(result, params, selectedSessionId) ||
          !matchesProject(token, result.snapshot)
        ) {
          throw applicationValidationError("Invalid visual snapshot response");
        }
        context.store.dispatch({ type: "visual-comparison.snapshot.resolved", slot, result });
      } catch (error) {
        if (!isCurrent(token)) return;
        context.store.dispatch({
          type: "visual-comparison.snapshot.failed",
          slot,
          failure: normalizeApplicationFailure(error),
        });
      }
    },
    async compareVisualSnapshots() {
      context.assertActive();
      const state = context.store.getState();
      const { selectedSessionId, selectedComponentId, connection } = state;
      if (
        selectedSessionId === null ||
        selectedComponentId === null ||
        connection.status !== "connected"
      ) {
        return;
      }
      context.requireRuntimeCapability("visual-comparison");
      const before = state.visualComparison.before;
      const after = state.visualComparison.after;
      if (before.status !== "ready" || after.status !== "ready") return;
      const beforeId = before.data.snapshot.id;
      const afterId = after.data.snapshot.id;
      if (beforeId === afterId) return;
      const token = begin("comparison", {
        sessionId: selectedSessionId,
        componentId: selectedComponentId,
      });
      const params: CompareVisualSnapshotsParams = {
        beforeSnapshotId: beforeId,
        afterSnapshotId: afterId,
        maxChanges: 100,
      };
      context.store.dispatch({ type: "visual-comparison.diff.loading" });
      try {
        if (!isCurrent(token)) return;
        const result = await context.transport.request({
          method: RPC_METHODS.compareVisualSnapshot,
          params,
          sessionId: selectedSessionId,
        });
        if (!isCurrent(token)) return;
        if (
          !isCompareVisualSnapshotsResult(result, params, selectedSessionId) ||
          !matchesProject(token, result.status === "compared" ? result.diff : result)
        ) {
          throw applicationValidationError("Invalid visual comparison response");
        }
        context.store.dispatch({ type: "visual-comparison.diff.resolved", result });
      } catch (error) {
        if (!isCurrent(token)) return;
        context.store.dispatch({
          type: "visual-comparison.diff.failed",
          failure: normalizeApplicationFailure(error),
        });
      }
    },
  };
}
