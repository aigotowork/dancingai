/** @aiPurpose Share the original component identity, source and named Hook-state panels. */
import { Button, Status } from "../../../presentation/foundation/index.js";
import type { ComponentState, ComponentWorkspaceView } from "../../components/index.js";
import {
  FeatureSection,
  formatSource,
  formatTimestamp,
  formatValue,
  ResourceState,
} from "../resource.js";
export interface ComponentPanelCommands {
  refreshSource(): void;
  refreshComponentState(): void;
}
/** @aiPurpose Present verified identity and original source context.
 * @aiUsage Retry uses the same canonical summary/source command; missing identity stays explicit. */
export function ComponentHeader({
  state,
  viewModel,
  commands,
}: {
  readonly state: ComponentState;
  readonly viewModel: ComponentWorkspaceView;
  readonly commands: ComponentPanelCommands;
}) {
  const component = viewModel.selectedComponent;
  const selected = viewModel.selectedComponentId !== null;
  const identity = state.componentSummary;
  const missing =
    state.componentState.status === "ready" && state.componentState.data.status === "not-found";
  const targetHint = component?.source
    ? `Usage location: ${formatSource(component.source)}`
    : selected
      ? "Source location is unavailable."
      : "Select a component from the navigator.";
  return (
    <>
      <header className="dai-standalone-target">
        <div>
          <p>Current component</p>
          <h2 tabIndex={-1}>
            {component?.displayName ?? (selected ? "Selected component" : "No component selected")}
          </h2>
          <span>{targetHint}</span>
        </div>
        {component !== null && (
          <Status tone={missing ? "warning" : "positive"}>
            {missing ? "No longer mounted" : "Identity verified"}
          </Status>
        )}
      </header>
      {selected && component === null && (
        <ResourceState
          {...(identity.status === "error" ? { action: commands.refreshSource } : {})}
          actionLabel="Retry component identity"
          message={
            identity.status === "error"
              ? `Component identity could not be verified: ${identity.failure.message}`
              : "Verifying selected component identity."
          }
          status={identity.status === "error" ? "error" : "loading"}
        />
      )}
    </>
  );
}
/** @aiPurpose Present explicit current component observations.
 * @aiUsage Bind the public component projection and explicit refresh callbacks; reads are never initiated by rendering. */
export function ComponentOverview({
  commands,
  viewModel,
}: {
  readonly commands: ComponentPanelCommands;
  readonly viewModel: ComponentWorkspaceView;
}) {
  const source = viewModel.componentSource;
  if (source.status === "error")
    return (
      <ResourceState
        action={commands.refreshSource}
        actionLabel="Retry source"
        message={source.failure?.message ?? "Source request failed."}
        status="error"
      />
    );
  if (source.status === "loading")
    return <ResourceState message="Loading source location." status="loading" />;
  const component = viewModel.selectedComponent;
  return (
    <div className="dai-standalone-feature-stack">
      <FeatureSection title="Identity">
        <dl className="dai-standalone-facts">
          <div>
            <dt>Component</dt>
            <dd>{component?.displayName ?? "Identity not verified"}</dd>
          </div>
          <div>
            <dt>Component ID</dt>
            <dd>
              <code>{viewModel.selectedComponentId}</code>
            </dd>
          </div>
          <div>
            <dt>Children</dt>
            <dd>{component?.childCount ?? "unavailable"}</dd>
          </div>
          <div>
            <dt>Role</dt>
            <dd>{component?.meta?.role ?? "unavailable"}</dd>
          </div>
        </dl>
      </FeatureSection>
      <FeatureSection title="Source usage location">
        {source.status === "ready" && source.source !== null ? (
          <p className="dai-standalone-code-line">
            <code>{source.source.file}</code> line {source.source.line}
            {source.source.column === undefined ? "" : `, column ${source.source.column}`}
          </p>
        ) : (
          <ResourceState message="Source location is unavailable." status="empty" />
        )}
      </FeatureSection>
    </div>
  );
}

/** @aiPurpose Present explicit current component observations.
 * @aiUsage Bind the public component projection and explicit refresh callbacks; reads are never initiated by rendering. */
export function ComponentStatePanel({
  commands,
  viewModel,
}: {
  readonly commands: ComponentPanelCommands;
  readonly viewModel: ComponentWorkspaceView;
}) {
  const support = viewModel.capabilities.find((item) => item.id === "hook-state");
  if (support?.status !== "available")
    return (
      <ResourceState
        message="Hook state is unavailable for the current runtime."
        status="unavailable"
      />
    );
  const resource = viewModel.componentState.resource;
  if (resource.status === "idle")
    return (
      <ResourceState
        action={commands.refreshComponentState}
        actionLabel="Read current state"
        message="No state snapshot has been collected for this component."
        status="idle"
      />
    );
  if (resource.status === "loading")
    return <ResourceState message="Collecting component state." status="loading" />;
  if (resource.status === "disconnected")
    return <ResourceState message="State view is disconnected." status="disconnected" />;
  if (resource.status === "error")
    return (
      <ResourceState
        action={commands.refreshComponentState}
        actionLabel="Read current state"
        message={resource.failure.message}
        status="error"
      />
    );
  const result = resource.data;
  if (result.status !== "found") {
    const message =
      result.status === "error"
        ? result.error.message
        : result.status === "not-found"
          ? "Component is no longer mounted."
          : "State collector is not registered.";
    return (
      <ResourceState
        action={commands.refreshComponentState}
        actionLabel="Read current state"
        message={message}
        status={result.status === "error" ? "error" : "unavailable"}
      />
    );
  }
  const hooks = result.snapshot.hooks ?? [];
  const namedHooks = hooks.filter(
    (hook) =>
      hook.name &&
      (hook.kind === "useState" || hook.kind === "useReducer" || hook.kind === "useMemo"),
  );
  const related = result.snapshot.relatedGlobalState ?? [];
  return (
    <div className="dai-standalone-feature-stack">
      <div className="dai-standalone-feature-toolbar">
        <span>Snapshot captured {formatTimestamp(result.snapshot.capturedAt)}</span>
        <Button onClick={commands.refreshComponentState}>Read current state</Button>
      </div>
      <p className="dai-standalone-muted">
        This snapshot is not live. Selecting a component in State reads it once; use Read current
        state after a page change.
      </p>
      <FeatureSection title="Named Hook state">
        {namedHooks.length === 0 ? (
          <p className="dai-standalone-muted">
            {hooks.length === 0
              ? "No Hook values were captured."
              : "No named state Hooks were identified. Inspect the raw Hooks below."}
          </p>
        ) : (
          <dl className="dai-standalone-values">
            {namedHooks.map((hook) => (
              <div key={`${hook.index}:${hook.name ?? "hook"}`}>
                <dt>
                  {hook.name ?? `Hook ${hook.index}`} <span>{hook.kind ?? "unknown"}</span>
                </dt>
                <dd>
                  <pre>{formatValue(hook.value)}</pre>
                  {hook.source && <small>{formatSource(hook.source)}</small>}
                </dd>
              </div>
            ))}
          </dl>
        )}
      </FeatureSection>
      <details className="dai-standalone-section">
        <summary>Raw Hooks and serialization details ({hooks.length})</summary>
        <p className="dai-standalone-muted">
          Includes unnamed Hooks, refs and collector errors. Serialization markers describe values
          the collector could not fully capture.
        </p>
        <pre>{formatValue({ hooks, adapterErrors: result.adapterErrors })}</pre>
      </details>
      {related.length > 0 && (
        <FeatureSection title="Related state">
          <dl className="dai-standalone-values">
            {related.map((item) => (
              <div key={item.adapter}>
                <dt>{item.adapter}</dt>
                <dd>
                  <pre>{formatValue(item.value)}</pre>
                </dd>
              </div>
            ))}
          </dl>
        </FeatureSection>
      )}
      {result.adapterErrors.length > 0 && (
        <p aria-live="polite" className="dai-standalone-warning">
          {result.adapterErrors.length} adapter collector(s) returned bounded errors.
        </p>
      )}
    </div>
  );
}
