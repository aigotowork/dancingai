/** @aiPurpose Supply one bounded observed graph and request-time hover summary from the existing Runtime owners. */
import {
  type OverlayComponentQueryPort,
  projectExplorationComponents,
} from "../../overlay/index.js";
import {
  type ComponentExplorationParams,
  type ComponentExplorationResult,
  type ComponentSummary,
  isComponentExplorationResult,
} from "@dancingai/inspection-contracts/protocol";
import type { ComponentDebugBus } from "../../runtime/core/index.js";
import type { ComponentIndexRecord, Rect } from "@dancingai/inspection-contracts/values";

const GEOMETRY_TASK_BUDGET_MS = 50;

/** @aiPurpose Read a finite graph/summary without subscriptions or component operations. @aiUsage Fence before/after with the original session and current identity capture in the calling lifecycle. */
export async function readComponentExploration(
  bus: ComponentDebugBus,
  query: OverlayComponentQueryPort,
  params: ComponentExplorationParams,
  current: () => void,
): Promise<ComponentExplorationResult> {
  current();
  const generation = bus.getComponentIndexStatus().generation;
  const check = () => {
    current();
    if (bus.getComponentIndexStatus().generation !== generation)
      throw new Error("Component index changed");
  };
  let result: ComponentExplorationResult;
  if (params.kind === "inventory") {
    let { components, truncated } = readGraph(bus);
    const original = new Map(components.map((component) => [component.id, component.useSiteId]));
    const measured = new Map<string, Rect>();
    const targets = components.slice(0, 200);
    let taskStartedAt = performance.now();
    for (const [index, component] of targets.entries()) {
      current();
      if (index > 0 && performance.now() - taskStartedAt >= GEOMETRY_TASK_BUDGET_MS) {
        await resumeInventoryInTask(current);
        current();
        taskStartedAt = performance.now();
      }
      const mounted = bus.getComponentSummary(component.id);
      if (mounted.status !== "found" || mounted.component.useSiteId !== component.useSiteId)
        continue;
      const highlight = await query.componentHighlight(component.id);
      current();
      if (highlight && highlight.componentId !== component.id)
        throw new Error("Component highlight identity mismatch");
      const values = highlight?.boxes.filter((box) => box.width > 0 && box.height > 0) ?? [];
      if (!values.length) continue;
      measured.set(component.id, union(values));
    }
    // Ordinary React commits advance the whole index generation even when mounted IDs
    // survive. Publish the latest committed graph once, retaining geometry only for
    // those original IDs/use-sites; newly mounted IDs wait for the next bounded read.
    // This is a temporal overview, not an atomic state/evidence capture or a retry loop.
    if (bus.getComponentIndexStatus().generation !== generation) {
      ({ components, truncated } = readGraph(bus));
      const retained = new Set(
        components
          .filter((component) => original.get(component.id) === component.useSiteId)
          .map((component) => component.id),
      );
      for (const id of measured.keys()) if (!retained.has(id)) measured.delete(id);
      truncated ||= components.some((component) => !original.has(component.id));
    }
    const boxes: Extract<ComponentExplorationResult, { kind: "inventory" }>["boxes"] = [];
    // Association deliberately stops at the next indexed component. Preserve that
    // capture contract; wrapperless overview groups use only measured descendant DOM.
    const coverage = new Map<string, Rect>(),
      children = new Map<string, Rect[]>();
    for (const component of [...components].reverse()) {
      const own = measured.get(component.id),
        descendants = children.get(component.id) ?? [];
      const values = own ? [own, ...descendants] : descendants;
      if (values.length) coverage.set(component.id, union(values));
      const box = coverage.get(component.id);
      if (box && component.parentId) {
        const values = children.get(component.parentId) ?? [];
        values.push(box);
        children.set(component.parentId, values);
      }
    }
    const candidates = projectExplorationComponents(components, params.technical);
    for (const component of candidates.slice(0, 200)) {
      const box = coverage.get(component.id);
      const own = measured.get(component.id);
      const direct =
        own &&
        box &&
        own.x === box.x &&
        own.y === box.y &&
        own.width === box.width &&
        own.height === box.height;
      if (box)
        boxes.push({
          componentId: component.id,
          box,
          basis: direct ? "component-dom" : "descendant-dom",
        });
    }
    result = {
      kind: "inventory",
      components,
      boxes,
      truncated: truncated || components.length > 200 || candidates.length > 200,
    };
  } else if (params.kind === "summary") {
    const stateResult = await bus.getComponentState(params.componentId);
    check();
    const state: string[] = [];
    if (stateResult.status === "found") {
      for (const hook of (stateResult.snapshot.hooks ?? []).slice(0, 3))
        state.push(
          `${hook.name ?? hook.kind ?? `状态 ${hook.index}`}: ${brief(hook.value)}`.slice(0, 200),
        );
      if (!state.length) state.push("已读取；该组件没有可读的本地状态。");
      if (stateResult.adapterErrors.length) state.push("部分外部状态暂不可读；点击查看详情。");
    } else if (stateResult.status === "error")
      state.push(
        `状态暂不可读：${stateResult.error.providerReason ?? stateResult.error.code}`.slice(0, 200),
      );
    else
      state.push(
        stateResult.status === "unavailable" ? "当前页面未提供状态读取。" : "组件已离开当前页面。",
      );
    const retained = bus.getRecentTimeline({ componentId: params.componentId, limit: 3 });
    const events = retained.records.map((record) =>
      `${record.type} · ${brief(record.payload)}`.slice(0, 200),
    );
    if (!events.length) events.push("当前保留窗口没有该组件的关联事件。");
    if (retained.partial || retained.truncated) events.push("仅显示有限保留事件，不代表完整历史。");
    result = { kind: "summary", componentId: params.componentId, state, events };
  } else throw new Error("Component details require the original producer association");
  if (params.kind === "inventory") current();
  else check();
  if (!isComponentExplorationResult(result, params)) throw new Error("Invalid exploration result");
  return result;
}

/** One real task boundary; the original guard can refuse the continuation before another borrow. */
function resumeInventoryInTask(current: () => void): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    setTimeout(() => {
      try {
        current();
        resolve();
      } catch (error) {
        reject(error);
      }
    }, 0);
  });
}

/** One synchronous, bounded read of the committed graph; no second index authority. */
export function readGraph(bus: ComponentDebugBus): {
  components: ComponentSummary[];
  truncated: boolean;
} {
  const components: ComponentSummary[] = [];
  const pending: Array<{ componentId?: string; cursor: string | null }> = [{ cursor: null }];
  for (let request = 0; pending.length && components.length < 1000 && request < 200; request++) {
    const next = pending.shift();
    if (!next) break;
    const page = next.componentId
      ? bus.diveIntoComponent(next.componentId, {
          limit: Math.min(200, 1000 - components.length),
          cursor: next.cursor,
        })
      : bus.getPageSnapshot({
          limit: Math.min(200, 1000 - components.length),
          cursor: next.cursor,
        });
    if ("status" in page && page.status !== "found") continue;
    const records = "components" in page ? page.components : page.children;
    for (const record of records) {
      components.push(summary(record));
      if (record.childrenIds.length) pending.push({ componentId: record.id, cursor: null });
    }
    if (page.nextCursor) pending.unshift({ ...next, cursor: page.nextCursor });
  }
  return { components, truncated: pending.length > 0 };
}
export function union(values: readonly Rect[]): Rect {
  const x = Math.min(...values.map((box) => box.x)),
    y = Math.min(...values.map((box) => box.y));
  return {
    x,
    y,
    width: Math.max(...values.map((box) => box.x + box.width)) - x,
    height: Math.max(...values.map((box) => box.y + box.height)) - y,
  };
}
function summary(record: ComponentIndexRecord): ComponentSummary {
  const { childrenIds, ...facts } = record;
  return { ...facts, childCount: childrenIds.length };
}
function brief(value: unknown): string {
  if (Array.isArray(value))
    return `[${value.length} 项] ${value
      .slice(0, 2)
      .map((item) => (typeof item === "object" ? "…" : String(item)))
      .join(", ")}`;
  if (value && typeof value === "object") return `{${Object.keys(value).slice(0, 5).join(", ")}}`;
  return String(value).slice(0, 120);
}
