/** @aiPurpose Own one keyed explorer row and prepare hidden action resources only when needed. */
import {
  type AnchoredPopover,
  bindAnchoredPopover,
  createButton,
  createIconButton,
} from "@dancingai/ui/dom";
import type { ExplorationNode } from "./contracts.js";

interface RowPresentation {
  node: ExplorationNode;
  level: number;
  children: boolean;
  expanded: boolean;
  selected: boolean;
  measured: boolean;
}
interface RowOptions {
  document: Document;
  nodeId: string;
  embedded: boolean;
  component: boolean;
  icon(name: "right" | "down" | "more"): Node;
  current(row: HTMLElement): boolean;
  toggleExpanded(): void;
  select(): void;
  focus(): void;
  locate?: () => void;
  reference?: () => void;
  preview(immediate?: boolean): void;
  clearPreview(): void;
}
interface ActionControls {
  enter: HTMLButtonElement;
  locate?: HTMLButtonElement;
}

/** @aiPurpose Keep row identity independent of deferred menus. @aiUsage The surface supplies current ownership and explicit render inputs; disposal precedes removing the row. */
export function createExplorationRow(options: RowOptions) {
  const { document, nodeId, embedded } = options;
  const row = document.createElement("div");
  row.dataset.treeNodeId = nodeId;
  if (options.component) row.dataset.treeComponentId = nodeId;
  if (embedded) row.className = "exploration-row";
  let disposed = false;
  const current = () => !disposed && options.current(row);
  const action = (run: () => void) => () => {
    if (current()) run();
  };
  const button = (label: string, run: () => void) =>
    createButton(document, {
      label,
      variant: "quiet",
      onClick: action(run),
    });
  const iconButton = (label: string, icon: "right" | "down" | "more", run: () => void) =>
    createIconButton(document, {
      label,
      icon: options.icon(icon),
      variant: "quiet",
      onClick: action(run),
    });
  const spacer = document.createElement("span");
  spacer.style.cssText = "width:28px;flex:none";
  const select = button("", options.select);
  if (embedded) select.classList.add("exploration-name");
  row.append(spacer, select);
  let expand: HTMLButtonElement | undefined;
  let binding: AnchoredPopover | undefined;
  let panel: HTMLElement | undefined;
  let controls: ActionControls | undefined;
  let rendered:
    | {
        indent: number;
        children: boolean;
        expanded: boolean;
        label: string;
        selected: boolean;
        measured: boolean;
      }
    | undefined;

  const gap = embedded ? undefined : document.createElement("small");
  if (gap) gap.textContent = " 无可见范围";
  function createActions(container: HTMLElement, menu: boolean): ActionControls {
    const enter = button("聚焦", options.focus);
    const locate = options.locate ? button("定位", options.locate) : undefined;
    container.append(enter);
    if (locate) container.append(locate);
    if (!menu && gap) container.append(gap);
    if (options.reference) container.append(button("引用", options.reference));
    if (menu) for (const item of container.children) item.setAttribute("role", "menuitem");
    return { enter, ...(locate ? { locate } : {}) };
  }
  const trigger = embedded
    ? iconButton("操作", "more", () => {
        // The public button callback runs before the binding's click listener. A listener
        // added during this target's dispatch starts with the next event; do not replay it.
        if (!binding) prepareMenu()?.open();
      })
    : undefined;
  if (trigger) {
    trigger.classList.add("exploration-actions");
    trigger.setAttribute("aria-haspopup", "menu");
    trigger.setAttribute("aria-expanded", "false");
    trigger.addEventListener("focus", prepareOnFocus);
    row.append(trigger);
  } else controls = createActions(row, false);

  function updateActionLabels(label: string) {
    controls?.enter.setAttribute("aria-label", `聚焦 ${label}`);
    controls?.locate?.setAttribute("aria-label", `定位 ${label}`);
    panel?.setAttribute("aria-label", `${label} 操作`);
  }
  function prepareMenu(): AnchoredPopover | undefined {
    if (binding || !trigger || !current()) return binding;
    const next = document.createElement("div");
    next.setAttribute("role", "menu");
    next.hidden = true;
    controls = createActions(next, true);
    panel = next;
    updateActionLabels(rendered?.label ?? "");
    row.append(next);
    try {
      binding = bindAnchoredPopover(trigger, next);
    } catch (error) {
      next.remove();
      panel = undefined;
      controls = undefined;
      throw error;
    }
    return binding;
  }
  function prepareOnFocus() {
    prepareMenu();
  }
  row.onpointerenter = () => options.preview();
  row.onpointerleave = () => {
    if (!row.contains((row.getRootNode() as Document | ShadowRoot).activeElement))
      options.clearPreview();
  };
  const focusIn = () => options.preview(true);
  const focusOut = (event: FocusEvent) => {
    if (!row.contains(event.relatedTarget as Node | null)) options.clearPreview();
  };
  row.addEventListener("focusin", focusIn);
  row.addEventListener("focusout", focusOut);

  return {
    element: row,
    update(input: RowPresentation) {
      const { node, children, expanded, selected, measured } = input;
      const indent = Math.min(input.level, 8) * 10;
      if (
        rendered &&
        rendered.indent === indent &&
        rendered.children === children &&
        rendered.expanded === expanded &&
        rendered.label === node.label &&
        rendered.selected === selected &&
        rendered.measured === measured
      )
        return;
      if (rendered?.indent !== indent) row.style.paddingLeft = `${indent}px`;
      if (children && !expand) {
        expand = iconButton(
          expanded ? "收起" : "展开",
          expanded ? "down" : "right",
          options.toggleExpanded,
        );
        expand.setAttribute("aria-expanded", String(expanded));
        row.insertBefore(expand, spacer);
      }
      if (rendered?.children !== children) {
        if (expand) expand.hidden = !children;
        spacer.hidden = !embedded || children;
      }
      if (expand && rendered?.expanded !== expanded) {
        const label = expanded ? "收起" : "展开";
        if (expand.getAttribute("aria-label") !== label) {
          expand.setAttribute("aria-label", label);
          expand.title = label;
          expand.replaceChildren(options.icon(expanded ? "down" : "right"));
        }
        expand.setAttribute("aria-expanded", String(expanded));
      }
      if (rendered?.label !== node.label) {
        select.textContent = node.label;
        updateActionLabels(node.label);
        if (trigger) {
          trigger.setAttribute("aria-label", `${node.label} 操作`);
          trigger.title = `${node.label} 操作`;
        }
      }
      if (rendered?.selected !== selected) {
        select.setAttribute("aria-current", String(selected));
        if (selected) row.dataset.selected = "true";
        else delete row.dataset.selected;
      }
      if (embedded && (rendered?.label !== node.label || rendered?.measured !== measured))
        select.title = node.label + (measured ? "" : " · 无可见范围");
      if (gap && rendered?.measured !== measured) gap.hidden = measured;
      rendered = { indent, children, expanded, label: node.label, selected, measured };
    },
    // Existing rows keep the same native binding and refresh only its live placement.
    bind() {
      binding?.refresh();
    },
    close() {
      binding?.close();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      trigger?.removeEventListener("focus", prepareOnFocus);
      binding?.dispose();
      row.removeEventListener("focusin", focusIn);
      row.removeEventListener("focusout", focusOut);
    },
  };
}
