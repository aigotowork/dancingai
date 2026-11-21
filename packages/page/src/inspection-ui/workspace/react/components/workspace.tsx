/** @aiPurpose Compose public component navigation, source and explicit named-state reading with narrow focus return. */
import { Button } from "../../../presentation/foundation/index.js";
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import type { ComponentWorkspaceReader } from "../../components/index.js";
import { ComponentNavigator } from "./navigator.js";
import { ComponentHeader, ComponentOverview, ComponentStatePanel } from "./panels.js";

export interface ComponentWorkspaceProps {
  readonly reader: ComponentWorkspaceReader;
  readonly narrow?: boolean;
}
/** @aiPurpose Read one admitted Runtime through the same component panels used by Console.
 * @aiUsage Host owns reader admission/disposal and styles; mounting collects nothing. Opening State or changing its selected component reads once. */
export function ComponentWorkspace({ reader, narrow = false }: ComponentWorkspaceProps) {
  const state = useSyncExternalStore(reader.subscribe, reader.getState, reader.getState),
    viewModel = reader.getView();
  const [expandedIds, setExpandedIds] = useState<ReadonlySet<string>>(new Set());
  const [tab, setTab] = useState<"source" | "state">("source");
  const [detail, setDetail] = useState(false),
    [failure, setFailure] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null),
    heading = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const invoke = (work: () => Promise<void>) => {
    setFailure(null);
    void work().catch((error) =>
      setFailure(error instanceof Error ? error.message : "Read unavailable"),
    );
  };
  const previousRead = useRef("");
  useEffect(() => {
    const key =
      tab === "state" && viewModel.selectedComponent ? viewModel.selectedComponent.id : "";
    if (
      key &&
      key !== previousRead.current &&
      viewModel.capabilities.some((item) => item.id === "hook-state" && item.status === "available")
    )
      invoke(reader.commands.refreshComponentState);
    previousRead.current = key;
  }, [reader, tab, viewModel.selectedComponent]);
  useEffect(() => {
    if (narrow && detail) heading.current?.querySelector<HTMLElement>("h2")?.focus();
  }, [narrow, detail]);
  const commands = {
    refreshSource: () => invoke(() => reader.commands.selectComponent(state.selectedComponentId)),
    refreshComponentState: () => invoke(reader.commands.refreshComponentState),
  };
  const returnToTree = () => {
    setDetail(false);
    requestAnimationFrame(() =>
      root.current?.querySelector<HTMLElement>('[role="treeitem"][aria-selected="true"]')?.focus(),
    );
  };
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: Escape delegates from descendant controls to the narrow navigator.
    <div
      className="dai-component-workspace"
      data-narrow={narrow}
      ref={root}
      onKeyDown={(event) => {
        if (narrow && detail && event.key === "Escape") {
          event.preventDefault();
          returnToTree();
        }
      }}
    >
      <aside aria-label="Component navigator" hidden={narrow && detail}>
        <ComponentNavigator
          state={state}
          viewModel={viewModel}
          expandedIds={expandedIds}
          onExpandedIdsChange={setExpandedIds}
          onRefreshComponents={() => invoke(reader.commands.refreshComponents)}
          onExpandComponent={(id) => invoke(() => reader.commands.expandComponent(id))}
          onSelectComponent={(id) => {
            invoke(() => reader.commands.selectComponent(id));
            setDetail(true);
          }}
        />
      </aside>
      <section aria-label="Component details" hidden={narrow && !detail}>
        {narrow && <Button onClick={returnToTree}>Back to components</Button>}
        {failure && <p role="alert">{failure}</p>}
        <div ref={heading}>
          <ComponentHeader state={state} viewModel={viewModel} commands={commands} />
        </div>
        <div className="dai-component-tabs" aria-label="Component views" role="tablist">
          {(["source", "state"] as const).map((value, index) => (
            <Button
              key={value}
              role="tab"
              aria-selected={tab === value}
              aria-controls={panelId}
              tabIndex={tab === value ? 0 : -1}
              onClick={() => setTab(value)}
              onKeyDown={(event) => {
                if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) {
                  event.preventDefault();
                  const next = event.key === "Home" ? 0 : event.key === "End" ? 1 : 1 - index;
                  setTab(next === 0 ? "source" : "state");
                  event.currentTarget.parentElement
                    ?.querySelectorAll<HTMLButtonElement>('[role="tab"]')
                    [next]?.focus();
                }
              }}
            >
              {value === "source" ? "Overview" : "State"}
            </Button>
          ))}
        </div>
        <div
          id={panelId}
          role="tabpanel"
          aria-label={tab === "source" ? "Overview view" : "State view"}
          className="dai-standalone-detail"
        >
          {state.selectedComponentId === null ? (
            <p>Choose a component to continue.</p>
          ) : tab === "source" ? (
            <ComponentOverview commands={commands} viewModel={viewModel} />
          ) : (
            <ComponentStatePanel commands={commands} viewModel={viewModel} />
          )}
        </div>
      </section>
    </div>
  );
}
