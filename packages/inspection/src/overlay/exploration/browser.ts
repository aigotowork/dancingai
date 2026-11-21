/** @aiPurpose Own the browser surface, stable row presentation and single navigation/refresh lifetime. */
import type { Rect } from "@dancingai/inspection-contracts/values";
import { createBadge, createButton, createIconButton, createSurface } from "@dancingai/ui/dom";
import { installStyles } from "@dancingai/ui/styles";
import {
  ChevronDown,
  ChevronRight,
  createElement,
  Ellipsis,
  Eye,
  Focus,
  Layers,
  ListFilter,
  Minus,
  Plus,
  Tags,
  X,
} from "lucide";
import { INSPECTION_LAYERS } from "../browser/presentation.js";
import { createBoundaryLabels } from "./boundary-labels.js";
import type {
  ComponentGeometryObservation,
  ExplorationInventory,
  ExplorationNode,
} from "./contracts.js";
import { projectNodeHierarchy } from "./hierarchy.js";
import { explorationLayout } from "./presentation.js";
import { createExplorationRow } from "./row.js";
import { prepareExplorationRows } from "./row-preparation.js";

/** @aiPurpose Own one optional overview and 300ms read-only hover surface. @aiUsage The host owns admission, RPC validation and business click isolation; disable on connection withdrawal. */
export function createExplorationSurface(options: {
  document: Document;
  /** Borrow an Inspection panel container; the explorer removes only its own section. */
  container?: HTMLElement;
  compactContainer?: HTMLElement;
  placement?: "left" | "right";
  overlayZIndex?: number;
  terminology?: "component" | "node";
  /** Candidate positions have no current hit/selection authority. */
  observationMode?: boolean;
  onObservationChange?(value: ComponentGeometryObservation | undefined): void;
  readInventory(technical: boolean): Promise<ExplorationInventory>;
  readSummary?(
    nodeId: string,
  ): Promise<{ nodeId: string; state: readonly string[]; events: readonly string[] }>;
  isToolUiTarget?: (target: EventTarget | null) => boolean;
  resolveNodeAtPoint?(point: { x: number; y: number }): Promise<string | undefined>;
  /** Start with every supplied node, including small/technical boundaries. */
  initialTechnical?: boolean;
  /** Focus is independent of tree expansion and never captures a reference. */
  initialFocusId?: string;
  /** Host-confirmed selection, independent from the browsing root. */
  selectedId?: string;
  selectedHighlight?: "host" | "surface";
  onSelect?(nodeId: string): void;
  /** Host owns scrolling/highlight through its admitted provider. */
  onLocate?(nodeId: string): void;
  onFocus?(nodeId: string | undefined): void;
  /** Only the explicit reference button invokes this host-owned acquisition. */
  onReference?(nodeId: string): void;
  cancel(): void;
  browse?(): void;
}) {
  const semanticLabel = options.terminology === "node" ? "语义节点" : "业务 / 布局";
  const noun = options.terminology === "node" ? "节点" : "组件";
  const embedded = !!options.container;
  const document = options.document;
  if (options.container && options.container.ownerDocument !== document)
    throw new Error("Explorer container belongs to another Document");
  if (options.compactContainer && options.compactContainer.ownerDocument !== document)
    throw new Error("Explorer compact container belongs to another Document");
  const view = document.defaultView;
  if (!view) throw new Error("Component exploration requires a browser document");
  const window = view;
  const host = document.createElement("div");
  host.dataset.dancingaiComponentOverview = "true";
  host.style.cssText = `all:initial;position:fixed;inset:0;z-index:${INSPECTION_LAYERS.structure};pointer-events:none;display:none`;
  if (options.overlayZIndex !== undefined) host.style.zIndex = String(options.overlayZIndex);
  const shadow = host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = `:host{all:initial}${explorationLayout}`;
  const layer = document.createElement("div"),
    bar = createSurface(document, { density: "compact", className: "exploration bar" });
  const styleLeases = [installStyles(shadow)];
  if ((options.placement ?? (options.terminology === "node" ? "left" : "right")) === "left") {
    bar.style.left = "12px";
    bar.style.right = "auto";
  }
  bar.setAttribute("aria-label", `${noun}概览`);
  const status = document.createElement("strong"),
    note = document.createElement("p"),
    count = createBadge(document, { text: "" });
  note.className = "exploration-note";
  count.classList.add("exploration-count");
  const button = (label: string, action: () => void) =>
    createButton(document, {
      label,
      variant: "quiet",
      onClick: () => {
        if (enabled && !disposed) action();
      },
    });
  const icons = {
    plus: Plus,
    minus: Minus,
    right: ChevronRight,
    down: ChevronDown,
    more: Ellipsis,
    filter: ListFilter,
    layers: Layers,
    close: X,
    eye: Eye,
    focus: Focus,
    names: Tags,
  };
  const iconTemplates = new Map<keyof typeof icons, Node>();
  const iconNode = (name: keyof typeof icons) => {
    let template = iconTemplates.get(name);
    if (!template) {
      template = document.importNode(
        createElement(icons[name], {
          width: 16,
          height: 16,
          "stroke-width": 1.75,
          "aria-hidden": "true",
        }),
        true,
      );
      iconTemplates.set(name, template);
    }
    return template.cloneNode(true);
  };
  const iconButton = (label: string, icon: keyof typeof icons, action: () => void) =>
    createIconButton(document, {
      label,
      icon: iconNode(icon),
      variant: "quiet",
      onClick: () => {
        if (enabled && !disposed) action();
      },
    });
  const toggle = iconButton(
    options.initialTechnical ? `只看${semanticLabel}` : "显示全部节点",
    "filter",
    () => {},
  );
  toggle.setAttribute("aria-pressed", String(options.initialTechnical ?? false));
  const controls = document.createElement("div"),
    breadcrumbs = document.createElement("nav"),
    tree = document.createElement("div");
  controls.className = "exploration-toolbar";
  breadcrumbs.className = "exploration-breadcrumbs";
  tree.className = "exploration-tree";
  breadcrumbs.setAttribute("aria-label", `${noun}路径`);
  tree.setAttribute("aria-label", `${noun}树`);
  shadow.append(style, layer);
  if (options.container) {
    bar.dataset.dancingaiExplorationSection = "true";
    bar.style.cssText = "position:static;display:none;width:100%;pointer-events:auto";
    const root = options.container.getRootNode();
    styleLeases.push(installStyles(root instanceof window.ShadowRoot ? root : document));
    const layoutStyle = document.createElement("style");
    layoutStyle.textContent = explorationLayout;
    bar.append(layoutStyle);
    options.container.append(bar);
  } else shadow.append(bar);
  (document.body ?? document.documentElement).append(host);
  let selectedId = options.selectedId;
  let selectionRevealPending = !!selectedId;
  let selectionFrame: number | undefined;
  let depth = 1,
    allDepth = false,
    focusId = options.initialFocusId,
    disposed = false;
  let compact = false,
    // An owned current highlight is the default target expression. Overview union
    // strokes are an explicit browsing choice, not another selected object.
    paintEnabled = options.observationMode === true || options.selectedHighlight !== "host",
    allLabels = false;
  let focusNotice = "";
  const expanded = new Set<string>();
  const less = iconButton("深度 −", "minus", () => {
    clearHover();
    allDepth = false;
    depth = Math.max(1, depth - 1);
    draw();
  });
  const more = iconButton("深度 +", "plus", () => {
    clearHover();
    allDepth = false;
    depth++;
    draw();
  });
  const all = iconButton("全部深度", "layers", () => {
    clearHover();
    allDepth = !allDepth;
    draw();
  });
  const paint = iconButton(paintEnabled ? "隐藏结构轮廓" : "显示结构轮廓", "eye", () => {
    clearHover();
    paintEnabled = !paintEnabled;
    draw();
  });
  const names = iconButton("显示全部名称", "names", () => {
    allLabels = !allLabels;
    draw();
  });
  const focusSelected = iconButton("聚焦所选对象", "focus", () =>
    focus(focusId ? undefined : selectedId),
  );
  controls.append(status, count, paint, names, less, more, focusSelected, all, toggle);
  if (!embedded) controls.append(iconButton("结束（Esc）", "close", options.cancel));
  if (options.browse && !embedded) controls.append(button(`${noun}树`, options.browse));
  const navigation = document.createElement("div");
  navigation.className = "exploration-navigation";
  navigation.append(controls, breadcrumbs);
  bar.append(navigation, tree, note);
  const compactBar = options.compactContainer
    ? createSurface(document, { density: "compact", className: "exploration exploration-compact" })
    : undefined;
  if (compactBar && options.compactContainer) {
    const compactStyle = document.createElement("style");
    compactStyle.textContent = explorationLayout;
    compactBar.append(compactStyle);
    compactBar.hidden = true;
    options.compactContainer.append(compactBar);
    const compactRoot = options.compactContainer.getRootNode();
    if (compactRoot !== options.container?.getRootNode())
      styleLeases.push(
        installStyles(compactRoot instanceof window.ShadowRoot ? compactRoot : document),
      );
  }
  function setCompact(value: boolean) {
    if (disposed || compact === value) return;
    compact = value;
    clearHover();
    boundaries.close();
    if (value) for (const row of rows.values()) row.close();
    bar.dataset.compact = String(value);
    controls.dataset.compact = String(value);
    if (compactBar) {
      if (value) compactBar.append(controls);
      else navigation.prepend(controls);
      compactBar.hidden = !enabled || !value;
      if (embedded) bar.style.display = enabled && !value ? "block" : "none";
    }
  }
  function setSelected(nodeId: string | undefined) {
    if (disposed) return;
    const changed = selectedId !== nodeId;
    clearHover();
    selectedId = nodeId;
    selectionRevealPending = !!nodeId;
    revealSelection();
    if (enabled) {
      draw();
      if (changed && (busy || (nodeId && !inventory?.nodes.some((node) => node.id === nodeId)))) {
        epoch++;
        cancelRowPreparation();
        scheduleRefresh();
      }
    }
  }
  function revealSelection() {
    const byId = new Map(inventory?.nodes.map((node) => [node.id, node]));
    const selected = selectedId ? byId.get(selectedId) : undefined;
    if (!selected) return;
    const seen = new Set([selected.id]);
    let parent = selected.parentId;
    while (parent && !seen.has(parent)) {
      seen.add(parent);
      expanded.add(parent);
      parent = byId.get(parent)?.parentId;
    }
    if (selectionRevealPending && focusId && !seen.has(focusId)) {
      focusId = undefined;
      focusNotice = "";
      options.onFocus?.(undefined);
    }
  }
  function focus(nodeId: string | undefined) {
    if (disposed) return;
    if (inventory && nodeId && !inventory.nodes.some((item) => item.id === nodeId)) return;
    if (focusId === nodeId) return;
    focusId = nodeId;
    focusNotice = "";
    // Withdraw both accepted previews and point reads from the previous browsing root.
    clearHover();
    if (enabled) draw();
    options.onFocus?.(focusId);
  }
  let selecting = false;
  let enabled = false,
    technical = options.initialTechnical ?? false,
    epoch = 0,
    busy = false,
    dirty = false;
  let inventory: ExplorationInventory | undefined;
  let rowPreparation: AbortController | undefined;
  function cancelRowPreparation() {
    rowPreparation?.abort();
  }
  let observationAccepted = false;
  function notifyObservation(value: ComponentGeometryObservation | undefined) {
    try {
      options.onObservationChange?.(value);
    } catch {
      /* A host observer cannot change acceptance. */
    }
  }
  function withdrawObservation() {
    if (!observationAccepted) return;
    observationAccepted = false;
    notifyObservation(undefined);
  }
  const rows = new Map<string, ReturnType<typeof createExplorationRow>>();
  function disposeRows() {
    for (const row of rows.values()) row.dispose();
    rows.clear();
  }
  let visible: Array<{ component: ExplorationNode; box: Readonly<Rect> }> = [];
  let hoverId: string | undefined;
  let refreshTimer: ReturnType<typeof setTimeout> | undefined;
  const boundaries = createBoundaryLabels({
    document,
    layer,
    noun: options.observationMode ? "候选位置" : noun,
    componentIds: options.terminology !== "node",
    iconButton,
    preview: highlight,
    focus,
    less: () => less.click(),
    more: () => more.click(),
    canReduceDepth: () => !less.disabled,
    readSummary: (id) => options.readSummary?.(id) ?? Promise.resolve(undefined),
  });
  function paintBoundaries() {
    if (!enabled) {
      boundaries.clear();
      return;
    }
    const surfaceIdentity =
      options.observationMode || options.selectedHighlight === "host"
        ? undefined
        : (selectedId ??
          (visible.length === 1 ? visible[0]?.component.id : undefined));
    const currentId = hoverId ?? (paintEnabled ? (focusId ?? surfaceIdentity) : undefined);
    const painted = [...visible];
    // Overview depth limits density, never a confirmed surface-owned selection.
    // Keep its measured outline when a different boundary owns the transient preview.
    for (const id of [paintEnabled ? surfaceIdentity : undefined, currentId]) {
      if (!id || painted.some((item) => item.component.id === id)) continue;
      const component = inventory?.nodes.find((node) => node.id === id);
      const box = inventory?.boxes.find((item) => item.nodeId === id)?.box;
      if (component && box && inViewport(box)) painted.push({ component, box });
    }
    const labels = boundaries.update(painted, {
      currentId,
      selectedId: options.observationMode ? undefined : selectedId,
      hostSelection: options.observationMode || options.selectedHighlight === "host",
      allLabels: paintEnabled && allLabels,
    });
    if (allLabels && labels.omitted)
      names.title = `仅显示当前名称（${labels.shown} 个可见；其余名称可在结构树查看）`;
    for (const outline of layer.querySelectorAll<HTMLElement>("[data-node-id]")) {
      outline.toggleAttribute(
        "data-preview-only",
        !visible.some((item) => item.component.id === outline.dataset.nodeId),
      );
      const hovered = outline.dataset.nodeId === hoverId;
      if (hovered) {
        outline.dataset.hoverNodeId = hoverId;
        if (options.terminology !== "node") outline.dataset.hoverComponentId = hoverId;
      } else {
        delete outline.dataset.hoverNodeId;
        delete outline.dataset.hoverComponentId;
      }
    }
  }
  function highlight(id: string, immediate = false) {
    if (!enabled || disposed) return;
    cancelHit();
    const box = inventory?.boxes.find((item) => item.nodeId === id)?.box;
    if (!box || !inViewport(box)) {
      clearHover();
      return;
    }
    hoverId = id;
    paintBoundaries();
    boundaries.preview(id, immediate);
  }
  let hitRevision = 0,
    hitBusy = false;
  let pendingHit: { x: number; y: number; revision: number; epoch: number } | undefined;
  let hitTimer: ReturnType<typeof setTimeout> | undefined;
  function cancelHit() {
    hitRevision++;
    pendingHit = undefined;
    clearTimeout(hitTimer);
    hitTimer = undefined;
  }
  const clearHover = () => {
    cancelHit();
    hoverId = undefined;
    boundaries.close();
    paintBoundaries();
  };
  const inViewport = (box: Readonly<Rect>) =>
    [box.x, box.y, box.width, box.height].every(Number.isFinite) &&
    box.width > 0 &&
    box.height > 0 &&
    box.x < window.innerWidth &&
    box.y < window.innerHeight &&
    box.x + box.width > 0 &&
    box.y + box.height > 0;
  function createRow(nodeId: string) {
    return createExplorationRow({
      document,
      nodeId,
      embedded,
      component: options.terminology !== "node",
      icon: iconNode,
      current: (row) =>
        enabled &&
        !disposed &&
        row.isConnected &&
        rows.get(nodeId)?.element === row &&
        inventory?.nodes.some((node) => node.id === nodeId) === true,
      toggleExpanded() {
        if (expanded.has(nodeId)) expanded.delete(nodeId);
        else expanded.add(nodeId);
        draw();
      },
      select: () => options.onSelect?.(nodeId),
      focus: () => focus(nodeId),
      ...(options.onLocate ? { locate: () => options.onLocate?.(nodeId) } : {}),
      ...(options.onReference ? { reference: () => options.onReference?.(nodeId) } : {}),
      preview: (immediate) => highlight(nodeId, immediate),
      clearPreview: clearHover,
    });
  }
  function rowEntries(
    roots: readonly ExplorationNode[],
    children: ReadonlyMap<string | undefined, readonly ExplorationNode[]>,
    expansion: ReadonlySet<string>,
  ) {
    const entries: Array<{ component: ExplorationNode; level: number; children: boolean }> = [];
    const visited = new Set<string>();
    const append = (nodes: readonly ExplorationNode[], level: number) => {
      for (const component of nodes) {
        if (visited.has(component.id)) continue;
        visited.add(component.id);
        const descendants = children.get(component.id) ?? [];
        entries.push({ component, level, children: !!descendants.length });
        if (expansion.has(component.id)) append(descendants, level + 1);
      }
    };
    append(roots, 0);
    return entries;
  }
  function pendingRowIds(result: ExplorationInventory) {
    // Plan the eventual reveal without publishing the result, mutating navigation or
    // calling the host. The final draw still uses the live navigation and original rules.
    const byId = new Map(result.nodes.map((node) => [node.id, node]));
    const expansion = new Set(expanded);
    const selected = selectedId ? byId.get(selectedId) : undefined;
    let pendingFocus = focusId;
    if (selected) {
      const seen = new Set([selected.id]);
      let parent = selected.parentId;
      while (parent && !seen.has(parent)) {
        seen.add(parent);
        expansion.add(parent);
        parent = byId.get(parent)?.parentId;
      }
      if (selectionRevealPending && pendingFocus && !seen.has(pendingFocus))
        pendingFocus = undefined;
    }
    if (pendingFocus && !byId.has(pendingFocus)) pendingFocus = undefined;
    const { focused, children } = projectNodeHierarchy(
      result.nodes,
      result.nodes.filter(
        (node) => technical || node.semantic || node.id === pendingFocus || node.id === selectedId,
      ),
      pendingFocus,
    );
    return rowEntries(
      focused ? [focused] : (children.get(undefined) ?? []),
      children,
      expansion,
    ).map(({ component }) => component.id);
  }
  function draw() {
    // Replacing the flat rows must not let the browser clamp host scrolling to an empty tree.
    const scrollPositions = [tree, options.container]
      .filter((element): element is HTMLElement => !!element)
      .map((element) => ({ element, top: element.scrollTop, left: element.scrollLeft }));
    visible = [];
    if (hoverId && !inventory?.nodes.some((node) => node.id === hoverId)) hoverId = undefined;
    const paintLabel = paintEnabled ? "隐藏结构轮廓" : "显示结构轮廓";
    paint.setAttribute("aria-label", paintLabel);
    paint.title = paintLabel;
    paint.setAttribute("aria-pressed", String(paintEnabled));
    const namesLabel = allLabels ? "仅显示当前名称" : "显示全部名称";
    names.setAttribute("aria-label", namesLabel);
    names.title = namesLabel;
    names.setAttribute("aria-pressed", String(allLabels));
    names.disabled = !paintEnabled;
    const focusLabel = focusId ? "返回整页结构" : "聚焦所选对象";
    focusSelected.setAttribute("aria-label", focusLabel);
    focusSelected.title = focusLabel;
    focusSelected.setAttribute("aria-pressed", String(!!focusId));
    focusSelected.disabled = !focusId && !inventory?.nodes.some((node) => node.id === selectedId);
    if (!inventory) {
      boundaries.clear();
      return;
    }
    const boxes = new Map(inventory.boxes.map((item) => [item.nodeId, item.box]));
    const byId = new Map(inventory.nodes.map((component) => [component.id, component]));
    if (focusId && !byId.has(focusId)) {
      focusId = undefined;
      focusNotice = `聚焦${noun}已不在本次读取中，已返回根目录。`;
      options.onFocus?.(undefined);
    }
    const { projected, focused, children, ancestors, relativeDepth } = projectNodeHierarchy(
      inventory.nodes,
      inventory.nodes.filter(
        (node) => technical || node.semantic || node.id === focusId || node.id === selectedId,
      ),
      focusId,
    );
    breadcrumbs.replaceChildren(button("根目录", () => focus(undefined)));
    for (const component of ancestors) {
      const crumb = button(component.label, () => focus(component.id));
      crumb.title = component.label;
      breadcrumbs.append(crumb);
    }
    const nextRows: HTMLElement[] = [];
    const used = new Set<string>();
    for (const { component, level, children: hasChildren } of rowEntries(
      focused ? [focused] : (children.get(undefined) ?? []),
      children,
      expanded,
    )) {
      const measured = boxes.get(component.id);
      const row = rows.get(component.id) ?? createRow(component.id);
      rows.set(component.id, row);
      used.add(component.id);
      row.update({
        node: component,
        level,
        children: hasChildren,
        expanded: expanded.has(component.id),
        selected: selectedId === component.id,
        measured: !!measured && inViewport(measured),
      });
      nextRows.push(row.element);
    }
    for (const [id, row] of rows)
      if (!used.has(id)) {
        row.dispose();
        row.element.remove();
        rows.delete(id);
      }
    const active = (tree.getRootNode() as Document | ShadowRoot).activeElement;
    const pinned =
      nextRows.find((row) => row.querySelector(":popover-open")) ??
      nextRows.find((row) => !!active && row.contains(active));
    const placeRows = (ordered: readonly HTMLElement[], start: ChildNode | null) => {
      let cursor = start;
      for (const row of ordered) {
        if (row === cursor) cursor = cursor.nextSibling;
        else tree.insertBefore(row, cursor);
      }
    };
    if (pinned) {
      const index = nextRows.indexOf(pinned);
      // Reconcile both sides without moving the live row or siblings already in order.
      placeRows(nextRows.slice(0, index), tree.firstChild);
      placeRows(nextRows.slice(index + 1), pinned.nextSibling);
    } else placeRows(nextRows, tree.firstChild);
    for (const row of rows.values()) row.bind();
    for (const { element, top, left } of scrollPositions) {
      element.scrollTop = top;
      element.scrollLeft = left;
    }
    if (selectionRevealPending) {
      if (selectionFrame !== undefined) window.cancelAnimationFrame(selectionFrame);
      selectionFrame = window.requestAnimationFrame(() => {
        selectionFrame = undefined;
        if (!enabled || disposed) return;
        const row = Array.from(tree.children).find(
          (element) => (element as HTMLElement).dataset.treeNodeId === selectedId,
        );
        if (!(row instanceof window.HTMLElement)) return;
        // Reveal only within owned/borrowed tree regions, never scroll the subject page.
        for (const viewport of [tree, options.container].filter(
          (element): element is HTMLElement => !!element,
        )) {
          const bounds = viewport.getBoundingClientRect(),
            item = row.getBoundingClientRect();
          if (!viewport.clientHeight) continue;
          if (item.bottom > bounds.top + viewport.clientHeight)
            viewport.scrollTop += item.bottom - bounds.top - viewport.clientHeight;
          else if (item.top < bounds.top) viewport.scrollTop -= bounds.top - item.top;
        }
        selectionRevealPending = false;
      });
    }

    less.disabled = !allDepth && depth === 1;
    all.setAttribute("aria-pressed", String(allDepth));
    let eligibleCount = 0;
    for (const component of projected) {
      const distance = relativeDepth(component.id);
      if (!Number.isFinite(distance) || (!allDepth && distance > depth)) continue;
      const box = boxes.get(component.id);
      if (!box || !inViewport(box)) continue;
      if (!paintEnabled) continue;
      eligibleCount++;
      if (visible.length >= 200) continue;
      visible.push({ component, box });
    }
    paintBoundaries();
    status.textContent = `结构 · ${allDepth ? "全部" : depth}`;
    count.textContent = `${inventory.nodes.length}`;
    count.title = `${inventory.nodes.length} 节点 · ${inventory.boxes.length} 范围`;
    status.title = count.title;
    status.setAttribute("aria-label", `${status.textContent}，${count.title}`);
    const geometryNote = inventory.basis === 'scene-object' ? '范围来自场景对象外框。' : inventory.basis === 'dom-derived' ? '范围来自HTML元素。' : '范围含后代合并外框。';
    const explanation = ` ${focusNotice}已读取 ${inventory.nodes.length} 个节点、${inventory.boxes.length} 个范围。${inventory.truncated ? "读取达到上限，未覆盖全部节点。" : "无可测范围的节点可在树中浏览。"}${eligibleCount > visible.length ? "视口边界超过绘制上限 200。" : ""}${geometryNote}${inventory.gaps.join(" ")}${selecting ? "点击在面板深入。" : "页面仍可正常操作。"}`;
    note.title = embedded ? explanation.trim() : "";
    note.textContent = [
      inventory.observation
        ? `位置观察 · 当前归属未知 · 目标缺口 ${inventory.observation.geometry.outcomes.filter((target) => target.status !== "mounted-candidate").length}`
        : "",
      inventory.truncated ? "读取已截断" : "",
      eligibleCount > visible.length ? "绘制上限 200" : "",
      focusNotice,
    ]
      .filter(Boolean)
      .join(" · ");
    note.hidden = !note.textContent;
  }
  async function refresh() {
    if (!enabled || document.visibilityState === "hidden") return;
    if (busy) {
      dirty = true;
      return;
    }
    busy = true;
    withdrawObservation();
    dirty = false;
    const ticket = epoch;
    try {
      const result = await options.readInventory(technical);
      if (enabled && ticket === epoch) {
        let prepared: Map<string, ReturnType<typeof createExplorationRow>> | undefined;
        if (rows.size === 0) {
          const preparation = new window.AbortController();
          rowPreparation = preparation;
          try {
            prepared = await prepareExplorationRows({
              window,
              signal: preparation.signal,
              isCurrent: () => enabled && !disposed && ticket === epoch,
              ids: () => pendingRowIds(result),
              create: createRow,
            });
          } finally {
            if (rowPreparation === preparation) rowPreparation = undefined;
          }
        }
        try {
          if (!enabled || disposed || ticket !== epoch) return;
          inventory = result;
          revealSelection();
          if (!enabled || disposed || ticket !== epoch) return;
          if (prepared)
            for (const [id, row] of prepared) {
              if (rows.has(id)) row.dispose();
              else rows.set(id, row);
            }
          prepared = undefined; // Resource lifetime transfers to the original live row map.
          draw();
          if (enabled && ticket === epoch && result.observation) {
            observationAccepted = true;
            notifyObservation(result.observation);
          }
        } finally {
          if (prepared) for (const row of prepared.values()) row.dispose();
        }
      }
    } catch {
      if (enabled && ticket === epoch) {
        withdrawObservation();
        inventory = undefined;
        visible = [];
        disposeRows();
        tree.replaceChildren();
        breadcrumbs.replaceChildren();
        boundaries.clear();
        status.textContent = `${noun}读取暂不可用`;
        note.textContent = "可关闭后重新打开；页面仍可正常操作。";
        note.hidden = false;
      }
    } finally {
      busy = false;
      if (dirty && enabled) {
        scheduleRefresh();
      }
    }
  }
  function scheduleRefresh(event?: Event) {
    if (!enabled || disposed) return;
    if (
      event?.type === "scroll" &&
      event
        .composedPath()
        .some(
          (target) =>
            target === options.container || (target instanceof window.Node && isToolNode(target)),
        )
    )
      return;
    withdrawObservation();
    // Viewport coordinates can no longer be used after a viewport change.
    // Ordinary DOM changes only request new facts; they do not revoke this scope.
    if (event) {
      epoch++;
      cancelRowPreparation();
      clearHover();
      visible = [];
      boundaries.clear();
    }
    dirty = true;
    if (busy || refreshTimer !== undefined) return;
    refreshTimer = setTimeout(() => {
      refreshTimer = undefined;
      void refresh();
    }, 150);
  }
  const selectionResize = new window.ResizeObserver(() => {
    if (!enabled || disposed || !selectedId) return;
    selectionRevealPending = true;
    draw();
  });
  if (options.container) selectionResize.observe(options.container);
  function isToolNode(node: Node) {
    const element = node instanceof window.Element ? node : node.parentElement;
    return (
      !!element &&
      (element === bar ||
        bar.contains(element) ||
        compactBar?.contains(element) ||
        !!element.closest(
          "[data-dancingai-exploration-section], [data-dancingai-component-overview], [data-dancingai-extension-overlay], [data-dancingai-issue-markers], [data-dancingai-review-control-host], [data-dancingai-page-tools], [data-dancingai-overlay-root]",
        ) ||
        !!options.isToolUiTarget?.(element))
    );
  }
  const observer = new window.MutationObserver((records) => {
    // Inspect changed children too: inserting/removing a tool root has a subject parent.
    if (
      records.some(
        (record) =>
          record.target.isConnected &&
          !isToolNode(record.target) &&
          (record.type !== "childList" ||
            [...record.addedNodes, ...record.removedNodes].some((node) => !isToolNode(node))),
      )
    )
      scheduleRefresh();
  });
  observer.observe(document.documentElement, {
    subtree: true,
    childList: true,
    attributes: true,
    characterData: true,
  });
  const leave = (event: PointerEvent) => {
    clearHover();
    if (event.pointerType !== "touch") boundaries.close();
  };
  function automaticTarget(id: string | undefined): string | undefined {
    const byId = new Map(inventory?.nodes.map((node) => [node.id, node]));
    if (!id || !byId.has(id)) return undefined;
    // Draw depth controls density, never association. Exact children can be previewed
    // outside that depth; promoting them to a painted ancestor falsifies identity.
    if (focusId) {
      let current: string | undefined = id;
      const seen = new Set<string>();
      while (current && current !== focusId && !seen.has(current)) {
        seen.add(current);
        current = byId.get(current)?.parentId;
      }
      if (current !== focusId) return undefined;
    }
    // Background hits on a selected object's ancestors must not compete with that
    // selection. Explicit tree/label browsing still permits any supplied ancestor.
    let parent = selectedId ? byId.get(selectedId)?.parentId : undefined;
    const seen = new Set<string>();
    while (parent && !seen.has(parent)) {
      if (parent === id) return undefined;
      seen.add(parent);
      parent = byId.get(parent)?.parentId;
    }
    return id;
  }
  function scheduleHit() {
    if (!hitBusy && pendingHit && hitTimer === undefined)
      hitTimer = setTimeout(() => {
        hitTimer = undefined;
        void readHit();
      }, 50);
  }
  async function readHit() {
    const input = pendingHit;
    pendingHit = undefined;
    if (!input || !options.resolveNodeAtPoint || !enabled || disposed) return;
    hitBusy = true;
    try {
      const id = await options.resolveNodeAtPoint({ x: input.x, y: input.y });
      if (
        !enabled ||
        disposed ||
        !paintEnabled ||
        input.revision !== hitRevision ||
        input.epoch !== epoch
      )
        return;
      const target = automaticTarget(id);
      if (target) {
        if (hoverId !== target) highlight(target);
      } else clearHover();
    } catch {
      if (input.revision === hitRevision && input.epoch === epoch) clearHover();
    } finally {
      hitBusy = false;
      scheduleHit();
    }
  }
  const move = (event: PointerEvent) => {
    if (!enabled || disposed) return;
    const path = event.composedPath();
    if (path.includes(host) || path.includes(bar) || (compactBar && path.includes(compactBar))) {
      cancelHit();
      return;
    }
    if (
      event.buttons ||
      path.some((target) => target instanceof window.Node && isToolNode(target))
    ) {
      clearHover();
      return;
    }
    if (!paintEnabled) {
      clearHover();
      return;
    }
    if (options.resolveNodeAtPoint) {
      pendingHit = { x: event.clientX, y: event.clientY, revision: ++hitRevision, epoch };
      scheduleHit();
      return;
    }
    if (options.observationMode) {
      clearHover();
      return;
    }
    // Without an exact association port, Runtime merged fragment bounds remain stroke-only.
    // Native HTML bounds can safely expose their body; they represent one supplied element.
    const near = visible
      .filter(
        ({ box }) =>
          event.clientX >= box.x - 4 &&
          event.clientX <= box.x + box.width + 4 &&
          event.clientY >= box.y - 4 &&
          event.clientY <= box.y + box.height + 4 &&
          (inventory?.basis === "dom-derived" ||
            Math.min(
              Math.abs(event.clientX - box.x),
              Math.abs(event.clientX - box.x - box.width),
              Math.abs(event.clientY - box.y),
              Math.abs(event.clientY - box.y - box.height),
            ) <= 4),
      )
      .reverse()
      .sort((a, b) => a.box.width * a.box.height - b.box.width * b.box.height)[0];
    const target = automaticTarget(near?.component.id);
    if (target) {
      if (hoverId !== target) highlight(target);
    } else if (hoverId) clearHover();
  };
  const key = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      clearHover();
      boundaries.close();
    }
    if (!embedded && enabled && event.key === "Escape") options.cancel();
  };
  toggle.onclick = () => {
    clearHover();
    technical = !technical;
    const label = technical ? `只看${semanticLabel}` : "显示全部节点";
    toggle.setAttribute("aria-label", label);
    toggle.title = label;
    toggle.setAttribute("aria-pressed", String(technical));
    epoch++;
    cancelRowPreparation();
    boundaries.clear();
    scheduleRefresh();
  };
  document.addEventListener("pointerleave", leave);
  document.addEventListener("pointermove", move);
  document.addEventListener("scroll", scheduleRefresh, true);
  document.addEventListener("keydown", key);
  document.addEventListener("visibilitychange", scheduleRefresh);
  window.addEventListener("resize", scheduleRefresh);
  return {
    getObservation() {
      return observationAccepted ? inventory?.observation : undefined;
    },
    focus,
    setSelected,
    setCompact,
    /** Resolve a canonical nearest node through the supplied observed ancestry. */
    resolveTarget(id: string): string {
      const drawn = new Set(visible.map((item) => item.component.id)),
        byId = new Map(inventory?.nodes.map((item) => [item.id, item]));
      let current: string | undefined = id;
      for (let count = 0; current && count < 100; count++) {
        if (drawn.has(current)) return current;
        current = byId.get(current)?.parentId;
      }
      return id;
    },
    setEnabled(value: boolean, inspect = false) {
      if (disposed) return;
      if (enabled === value && selecting === inspect) return;
      withdrawObservation();
      selecting = inspect;
      enabled = value;
      epoch++;
      cancelRowPreparation();
      clearHover();
      clearTimeout(refreshTimer);
      refreshTimer = undefined;
      dirty = false;
      host.style.display = value ? "block" : "none";
      if (embedded) bar.style.display = value && !(compact && compactBar) ? "block" : "none";
      if (compactBar) compactBar.hidden = !value || !compact;
      disposeRows();
      boundaries.clear();
      tree.replaceChildren();
      breadcrumbs.replaceChildren();
      inventory = undefined;
      visible = [];
      if (value) {
        status.textContent = `正在读取页面${noun}…`;
        note.textContent = "";
        void refresh();
      }
    },
    dispose() {
      if (disposed) return;
      withdrawObservation();
      disposed = true;
      enabled = false;
      inventory = undefined;
      visible = [];
      epoch++;
      cancelRowPreparation();
      disposeRows();
      iconTemplates.clear();
      clearHover();
      clearTimeout(refreshTimer);
      refreshTimer = undefined;
      dirty = false;
      observer.disconnect();
      selectionResize.disconnect();
      if (selectionFrame !== undefined) window.cancelAnimationFrame(selectionFrame);
      boundaries.dispose();
      document.removeEventListener("pointerleave", leave);
      document.removeEventListener("pointermove", move);
      document.removeEventListener("scroll", scheduleRefresh, true);
      document.removeEventListener("keydown", key);
      document.removeEventListener("visibilitychange", scheduleRefresh);
      window.removeEventListener("resize", scheduleRefresh);
      if (embedded) bar.remove();
      compactBar?.remove();
      for (const lease of styleLeases) lease.release();
      host.remove();
    },
  };
}
