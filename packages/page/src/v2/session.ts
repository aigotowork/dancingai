/** @aiPurpose Observe exact host/session admission and component readiness for v2 tasks without owning the connection. */
import { isRuntimeInfo, isGetPageSnapshotResult } from "@dancingai/inspection-contracts/protocol";
import type {
  PageInspectionHostBridge,
  PageInspectionTransport,
} from "../inspection-ui/control/index.js";
import {
  readPageConnection,
  pageConnectionKey,
  isPageConnectionCurrent,
  readPageRuntimeSession,
} from "../session-discovery.js";
import type {
  PageComponentPresentation,
  PageComponentPresentationHost,
  PageV2Scope,
} from "./contracts.js";

export interface PageSessionSnapshot {
  readonly connection: "disconnected" | "connecting" | "connected";
  readonly binding: "waiting" | "checking" | "ready" | "unavailable";
  readonly index: "starting" | "ready" | "unsupported" | "failed";
  readonly scope: PageV2Scope | null;
  readonly message: string;
}

/** @aiPurpose Cache one current admission for React consumers. @aiUsage The page controller owns connect/disconnect; dispose only releases these subscriptions. */
export function createPageSession(
  bridge: PageInspectionHostBridge & PageComponentPresentationHost,
  transport: PageInspectionTransport,
) {
  let disposed = false,
    generation = 0,
    identity = "";
  let retry: ReturnType<typeof setTimeout> | undefined;
  let refreshIndex: (() => void) | undefined;
  let snapshot: PageSessionSnapshot = {
    connection: "disconnected",
    binding: "waiting",
    index: "starting",
    scope: null,
    message: "正在确认当前页面…",
  };
  const listeners = new Set<() => void>();
  const presentations = new Set<PageComponentPresentation>();
  function releasePresentations() {
    for (const presentation of [...presentations]) presentation.dispose();
  }
  const publish = (next: Partial<PageSessionSnapshot>) => {
    snapshot = { ...snapshot, ...next };
    for (const listener of listeners) listener();
  };
  function update(force = false) {
    if (disposed) return;
    const host = bridge.getSnapshot(),
      connection = readPageConnection(transport);
    const nextIdentity = `${host.status}:${host.sessionEpoch}:${host.sessionId ?? ""}:${pageConnectionKey(connection)}`;
    if (!force && identity === nextIdentity) return;
    identity = nextIdentity;
    releasePresentations();
    clearTimeout(retry);
    refreshIndex = undefined;
    const ticket = ++generation;
    publish({
      connection: connection.status,
      scope: null,
      index: "starting",
      binding: "waiting",
      message: connection.failure?.message ?? "正在确认当前页面…",
    });
    if (host.status !== "ready" || !host.sessionId || connection.status !== "connected") return;
    const sessionId = host.sessionId;
    const current = () => {
      const latest = bridge.getSnapshot();
      return (
        !disposed &&
        ticket === generation &&
        latest.status === "ready" &&
        latest.sessionEpoch === host.sessionEpoch &&
        latest.sessionId === sessionId &&
        isPageConnectionCurrent(transport, connection)
      );
    };
    publish({ binding: "checking" });
    void Promise.all([
      readPageRuntimeSession(transport, sessionId, connection),
      transport.request({ method: "get_runtime_info", sessionId }),
    ])
      .then(async ([session, info]) => {
        if (!current()) return;
        if (!isRuntimeInfo(info)) throw new Error("无法确认原页面的服务范围");
        const scope: PageV2Scope = {
          key: `${session.projectId}:${host.sessionEpoch}:${sessionId}:${ticket}`,
          session: structuredClone(session),
          capabilities: [...info.capabilities],
          transport,
          isCurrent: current,
          ...(bridge.subscribeComponentChanges ? {
            subscribeComponentChanges(listener: () => void) {
              return current() ? bridge.subscribeComponentChanges!(() => {if (current()) listener();}) : () => undefined;
            },
          } : {}),
          ...(typeof bridge.acquireComponentPresentation === "function"
            ? {
                acquireComponentPresentation() {
                  if (!current()) return undefined;
                  const native = bridge.acquireComponentPresentation!();
                  if (!native) return undefined;
                  if (!current()) {
                    native.dispose();
                    return undefined;
                  }
                  let active = true;
                  const presentation: PageComponentPresentation = {
                    async highlightComponent(id) {
                      if (!active || !current()) {
                        presentation.dispose();
                        throw new Error("组件呈现范围已撤回。");
                      }
                      await native.highlightComponent(id);
                      if (!active || !current()) {
                        presentation.dispose();
                        throw new Error("组件呈现范围已撤回。");
                      }
                    },
                    dispose() {
                      if (!active) return;
                      active = false;
                      presentations.delete(presentation);
                      native.dispose();
                    },
                  };
                  presentations.add(presentation);
                  return presentation;
                },
              }
            : {}),
        };
        publish({
          scope,
          binding: "ready",
          index: info.capabilities.includes("component-index") ? "starting" : "unsupported",
          message: "当前页面已关联",
        });
        if (!info.capabilities.includes("component-index")) return;
        const probe = async (attempt: number) => {
          if (!current()) return;
          try {
            const params = { limit: 1 };
            const value = await transport.request({
              method: "get_page_snapshot",
              sessionId,
              params,
            });
            if (!current()) return;
            if (!isGetPageSnapshotResult(value, params))
              throw new Error("组件列表返回了无法验证的数据");
            publish({ index: "ready", message: "当前页面已就绪" });
          } catch (error) {
            if (!current()) return;
            const code = error && typeof error === "object" && "code" in error ? error.code : "";
            publish({
              index:
                code === "COMPONENT_INDEX_NOT_READY"
                  ? "starting"
                  : code === "COMPONENT_INDEX_UNAVAILABLE" || code === "METHOD_NOT_FOUND"
                    ? "unsupported"
                    : "failed",
              message: "组件读取暂不可用；可继续整页反馈",
            });
            if (code === "COMPONENT_INDEX_NOT_READY" && attempt < 4)
              retry = setTimeout(
                () => {
                  void probe(attempt + 1);
                },
                500 * (attempt + 1),
              );
          }
        };
        refreshIndex = () => {
          clearTimeout(retry);
          void probe(0);
        };
        await probe(0);
      })
      .catch((error) => {
        if (current())
          publish({
            binding: "unavailable",
            scope: null,
            message: error instanceof Error ? error.message : "页面绑定暂不可用",
          });
      });
  }
  const releases = [
    bridge.subscribe(() => update()),
    transport.subscribeConnection(() => update()),
  ];
  update();
  return {
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    refresh() {
      if (snapshot.scope?.isCurrent()) refreshIndex?.();
      else update(true);
    },
    dispose() {
      disposed = true;
      generation++;
      releasePresentations();
      clearTimeout(retry);
      releases.forEach((release) => release());
      listeners.clear();
    },
  };
}
export type PageSession = ReturnType<typeof createPageSession>;
