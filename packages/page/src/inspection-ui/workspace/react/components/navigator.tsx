/** @aiPurpose Present bounded component trees with original lazy expansion and keyboard interaction. */
import { IconButton } from "../../../presentation/foundation/index.js";
import { ChevronRight, RefreshCw } from "lucide-react";
import {
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type {
  ComponentWorkspaceState,
  ComponentWorkspaceView,
  DevtoolsComponentSummary,
} from "../../components/index.js";
import type { DevtoolsResource } from "../../model.js";
export interface ComponentNavigatorProps {
  readonly state: ComponentWorkspaceState;
  readonly viewModel: ComponentWorkspaceView;
  readonly expandedIds: ReadonlySet<string>;
  readonly onExpandedIdsChange: (ids: ReadonlySet<string>) => void;
  readonly onRefreshComponents: () => void;
  readonly onExpandComponent: (id: string) => void;
  readonly onSelectComponent: (id: string) => void;
}
interface VisibleComponent {
  readonly component: DevtoolsComponentSummary;
  readonly level: number;
  readonly parentId: string | null;
}

/** @aiPurpose Navigate the admitted component tree.
 * @aiUsage Supply the single read slice and explicit commands; the parent owns expanded rows and selection navigation. */
export function ComponentNavigator({
  state,
  viewModel,
  expandedIds,
  onExpandedIdsChange,
  onRefreshComponents,
  onExpandComponent,
  onSelectComponent,
}: ComponentNavigatorProps) {
  const items = useMemo(
    () => visibleComponents(viewModel.componentTree.roots, state.componentChildren, expandedIds),
    [expandedIds, state.componentChildren, viewModel.componentTree.roots],
  );
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const itemRefs = useRef(new Map<string, HTMLDivElement>());

  useEffect(() => {
    if (items.length === 0) {
      setFocusedId(null);
      return;
    }
    if (focusedId !== null && items.some((item) => item.component.id === focusedId)) return;
    const selected = items.find((item) => item.component.id === state.selectedComponentId);
    setFocusedId(selected?.component.id ?? items[0]?.component.id ?? null);
  }, [focusedId, items, state.selectedComponentId]);

  const focusItem = (componentId: string) => {
    setFocusedId(componentId);
    itemRefs.current.get(componentId)?.focus();
  };

  const toggleExpanded = (component: DevtoolsComponentSummary) => {
    if (component.childCount === 0) return;
    const next = new Set(expandedIds);
    if (next.has(component.id)) {
      next.delete(component.id);
    } else {
      next.add(component.id);
      onExpandComponent(component.id);
    }
    onExpandedIdsChange(next);
  };

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>, item: VisibleComponent) => {
    const index = items.findIndex((candidate) => candidate.component.id === item.component.id);
    if (index < 0) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const offset = event.key === "ArrowDown" ? 1 : -1;
      const next = items[Math.max(0, Math.min(items.length - 1, index + offset))];
      if (next !== undefined) focusItem(next.component.id);
      return;
    }
    if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      const next = event.key === "Home" ? items[0] : items.at(-1);
      if (next !== undefined) focusItem(next.component.id);
      return;
    }
    if (event.key === "ArrowRight" && item.component.childCount > 0) {
      event.preventDefault();
      if (!expandedIds.has(item.component.id)) {
        toggleExpanded(item.component);
      } else {
        const child = items[index + 1];
        if (child?.level === item.level + 1) focusItem(child.component.id);
      }
      return;
    }
    if (event.key === "ArrowLeft") {
      if (expandedIds.has(item.component.id)) {
        event.preventDefault();
        toggleExpanded(item.component);
      } else if (item.parentId !== null) {
        event.preventDefault();
        focusItem(item.parentId);
      }
      return;
    }
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onSelectComponent(item.component.id);
      return;
    }
    if (event.key.length !== 1 || event.altKey || event.ctrlKey || event.metaKey) return;
    const query = event.key.toLocaleLowerCase();
    const ordered = [...items.slice(index + 1), ...items.slice(0, index + 1)];
    const match = ordered.find((candidate) =>
      candidate.component.displayName.toLocaleLowerCase().startsWith(query),
    );
    if (match !== undefined) {
      event.preventDefault();
      focusItem(match.component.id);
    }
  };

  return (
    <div className="dai-standalone-navigator__content">
      <div className="dai-standalone-navigator__toolbar">
        <span>Component tree</span>
        <IconButton
          disabled={state.selectedSessionId === null}
          icon={RefreshCw}
          label="Refresh component tree"
          onClick={onRefreshComponents}
        />
      </div>
      <ComponentTreeState viewModel={viewModel} admitted={state.selectedSessionId !== null} />
      {viewModel.componentTree.status === "ready" && (
        <div aria-label="Component tree" className="dai-standalone-tree" role="tree">
          {items.map((item) => {
            const { component } = item;
            const expanded = expandedIds.has(component.id);
            const selected = state.selectedComponentId === component.id;
            const childResource = state.componentChildren[component.id];
            return (
              <div key={component.id} role="none">
                <div
                  aria-expanded={component.childCount > 0 ? expanded : undefined}
                  aria-level={item.level}
                  aria-selected={selected}
                  className="dai-standalone-tree__item"
                  data-selected={selected ? "true" : "false"}
                  onClick={() => onSelectComponent(component.id)}
                  onKeyDown={(event) => handleKeyDown(event, item)}
                  ref={(element) => {
                    if (element === null) itemRefs.current.delete(component.id);
                    else itemRefs.current.set(component.id, element);
                  }}
                  role="treeitem"
                  style={{ "--dai-tree-level": item.level } as CSSProperties}
                  tabIndex={focusedId === component.id ? 0 : -1}
                >
                  {component.childCount > 0 ? (
                    <IconButton
                      aria-expanded={expanded}
                      className="dai-standalone-tree__expand"
                      data-expanded={expanded ? "true" : "false"}
                      icon={ChevronRight}
                      label={`${expanded ? "Collapse" : "Expand"} ${component.displayName}`}
                      onClick={(event) => {
                        event.stopPropagation();
                        toggleExpanded(component);
                      }}
                      tabIndex={-1}
                    />
                  ) : (
                    <span aria-hidden="true" className="dai-standalone-tree__spacer" />
                  )}
                  <span className="dai-standalone-tree__identity">
                    <strong>{component.displayName}</strong>
                    <small>
                      {component.source ? formatSource(component.source) : component.id}
                    </small>
                  </span>
                  {expanded && childResource?.status === "loading" && (
                    <small className="dai-standalone-tree__state">Loading</small>
                  )}
                  {expanded && childResource?.status === "error" && (
                    <small className="dai-standalone-tree__state">Retry expansion</small>
                  )}
                </div>
                {expanded && state.componentChildrenTruncated?.[component.id] && (
                  <output className="dai-standalone-notice">
                    Children of {component.displayName} are limited.
                  </output>
                )}
              </div>
            );
          })}
        </div>
      )}
      {viewModel.componentTree.truncated && (
        <output className="dai-standalone-notice">Component results are limited.</output>
      )}
    </div>
  );
}

function ComponentTreeState({
  viewModel,
  admitted,
}: {
  readonly viewModel: ComponentWorkspaceView;
  readonly admitted: boolean;
}) {
  const status = viewModel.componentTree.status;
  if (status === "ready") return null;
  const label = !admitted
    ? "Select a live runtime."
    : status === "loading"
      ? "Loading component tree."
      : status === "empty"
        ? "No mounted components."
        : status === "error"
          ? (viewModel.componentTree.failure?.message ?? "Component tree request failed.")
          : status === "disconnected"
            ? "Component tree disconnected."
            : "Component tree is not loaded.";
  return status === "error" ? (
    <p className="dai-standalone-resource" data-state={status} role="alert">
      {label}
    </p>
  ) : (
    <output className="dai-standalone-resource" data-state={status}>
      {label}
    </output>
  );
}

function visibleComponents(
  roots: readonly DevtoolsComponentSummary[],
  children: Readonly<Record<string, DevtoolsResource<readonly DevtoolsComponentSummary[]>>>,
  expandedIds: ReadonlySet<string>,
): readonly VisibleComponent[] {
  const result: VisibleComponent[] = [];
  const seen = new Set<string>();
  const visit = (component: DevtoolsComponentSummary, level: number, parentId: string | null) => {
    if (seen.has(component.id)) return;
    seen.add(component.id);
    result.push({ component, level, parentId });
    if (!expandedIds.has(component.id)) return;
    const resource = children[component.id];
    if (resource?.status !== "ready" && resource?.status !== "empty") return;
    for (const child of resource.data) visit(child, level + 1, component.id);
  };
  for (const root of roots) visit(root, 1, null);
  return result;
}

function formatSource(source: { readonly file: string; readonly line: number }): string {
  const separator = Math.max(source.file.lastIndexOf("/"), source.file.lastIndexOf("\\"));
  const file = separator < 0 ? source.file : source.file.slice(separator + 1);
  return `${file}:${source.line}`;
}
