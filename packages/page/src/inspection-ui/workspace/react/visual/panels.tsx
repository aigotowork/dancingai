/** @aiPurpose Render correlated visual evidence, measured anomalies and fixed-viewport comparison. */
import type {
  CreateVisualSnapshotResult,
  VisualAnomalyEvidence,
  VisualSnapshotDiff,
} from "@dancingai/inspection-contracts/protocol";
import { Button, Status } from "../../../presentation/foundation/index.js";
import type { DevtoolsResource } from "../../model.js";
import type { VisualState } from "../../visual/model.js";
import type { VisualView, VisualCommands } from "../../visual/contracts.js";

import {
  CapabilityState,
  capability,
  FeatureSection,
  FeatureToolbar,
  formatTimestamp,
  ResourceState,
} from "../resource.js";

/** Presentation callbacks borrow host error reporting; either sync delegates or async commands are accepted. */
export type VisualPresentationCommands = {
  [K in keyof VisualCommands]: (...args: Parameters<VisualCommands[K]>) => void;
};

/**
 * @aiPurpose Present independent visual resources and preserve provenance limitations.
 * @aiUsage Compose for the selected component using the application view and refresh command.
 */
export function VisualPanel({
  commands,
  viewModel,
}: {
  readonly commands: VisualPresentationCommands;
  readonly viewModel: VisualView;
}) {
  const support = capability(viewModel, "visual-context");
  if (support.status !== "available")
    return <CapabilityState capability={support} label="Visual context" />;
  const context = viewModel.visual.context;
  const independentReady = [
    viewModel.visual.box,
    viewModel.visual.computedStyle,
    viewModel.visual.styleSources,
  ].some((resource) => resource.status === "ready");
  if (context.status === "idle" && !independentReady)
    return (
      <ResourceState
        action={commands.refreshVisualEvidence}
        actionLabel="Capture visual context"
        message="Geometry and styles are collected only when requested."
        status="idle"
      />
    );
  if (context.status === "loading" && !independentReady)
    return <ResourceState message="Capturing bounded visual context." status="loading" />;
  if (context.status === "disconnected" && !independentReady)
    return <ResourceState message="Visual evidence is disconnected." status="disconnected" />;
  if (context.status === "error" && !independentReady)
    return (
      <ResourceState
        action={commands.refreshVisualEvidence}
        actionLabel="Retry"
        message={context.failure.message}
        status="error"
      />
    );
  const result = context.status === "ready" ? context.data : null;
  const componentBox =
    result?.componentBox ??
    (viewModel.visual.box.status === "ready" ? viewModel.visual.box.data.box : null);
  const boxes =
    componentBox === null
      ? []
      : [componentBox, ...(result?.childBoxes ?? []), ...(result?.domBoxes ?? [])];
  const styles =
    viewModel.visual.computedStyle.status === "ready"
      ? viewModel.visual.computedStyle.data.computedStyle
      : (result?.computedStyle ?? {});
  const sources =
    viewModel.visual.styleSources.status === "ready"
      ? viewModel.visual.styleSources.data.styleSources
      : (result?.styleSources ?? []);
  return (
    <div className="dai-standalone-feature-stack">
      <FeatureToolbar
        label={
          result === null
            ? "Partial visual evidence"
            : `Snapshot ${result.snapshotId} / ${result.viewport.width} x ${result.viewport.height}`
        }
        onRefresh={commands.refreshVisualEvidence}
      />
      {context.status !== "ready" && (
        <p aria-live="polite" className="dai-standalone-warning">
          Combined context is unavailable; independent results remain visible.
        </p>
      )}
      <VisualFailures viewModel={viewModel} />
      <FeatureSection title="Boxes">
        <div className="dai-standalone-table-wrap">
          <table>
            <thead>
              <tr>
                <th>Target</th>
                <th>x</th>
                <th>y</th>
                <th>w</th>
                <th>h</th>
              </tr>
            </thead>
            <tbody>
              {boxes.map((box) => (
                <tr key={box.id}>
                  <td>
                    {box.label ?? box.id}
                    {box.visible ? "" : " (hidden)"}
                  </td>
                  <td>{box.x}</td>
                  <td>{box.y}</td>
                  <td>{box.width}</td>
                  <td>{box.height}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {boxes.length === 0 && <p className="dai-standalone-muted">No boxes returned.</p>}
      </FeatureSection>
      <FeatureSection title="Curated computed style">
        {Object.keys(styles).length === 0 ? (
          <p className="dai-standalone-muted">No computed properties returned.</p>
        ) : (
          <dl className="dai-standalone-style-list">
            {Object.entries(styles).map(([name, value]) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        )}
      </FeatureSection>
      <FeatureSection title="Style provenance">
        {sources.length === 0 ? (
          <p className="dai-standalone-muted">No evidenced style sources returned.</p>
        ) : (
          <div className="dai-standalone-source-list">
            {sources.map((source, index) => (
              <article
                data-provenance={source.type === "unknown" ? "unresolved" : "evidenced"}
                key={`${source.type}:${index}`}
              >
                <strong>
                  {source.type === "unknown" ? "Computed value, source not proven" : source.type}
                </strong>
                <p>
                  {source.type === "unknown"
                    ? source.reason
                    : "selector" in source
                      ? source.selector
                      : "Evidenced source"}
                </p>
              </article>
            ))}
          </div>
        )}
      </FeatureSection>
      <StyleAttribution viewModel={viewModel} />
    </div>
  );
}

function VisualFailures({ viewModel }: { readonly viewModel: VisualView }) {
  const failures: string[] = [];
  if (viewModel.visual.box.status === "error")
    failures.push(`box: ${viewModel.visual.box.failure.message}`);
  if (viewModel.visual.computedStyle.status === "error")
    failures.push(`computed style: ${viewModel.visual.computedStyle.failure.message}`);
  if (viewModel.visual.styleSources.status === "error")
    failures.push(`style sources: ${viewModel.visual.styleSources.failure.message}`);
  return failures.length === 0 ? null : (
    <ul aria-live="polite" className="dai-standalone-errors">
      {failures.map((failure) => (
        <li key={failure}>{failure}</li>
      ))}
    </ul>
  );
}

function StyleAttribution({ viewModel }: { readonly viewModel: VisualView }) {
  const resource = viewModel.visual.styleAttribution;
  if (resource.status === "idle") return null;
  if (resource.status === "loading")
    return (
      <FeatureSection title="Grouped attribution">
        <p aria-live="polite">Resolving style evidence.</p>
      </FeatureSection>
    );
  if (resource.status === "error")
    return (
      <FeatureSection title="Grouped attribution">
        <p className="dai-standalone-error" role="alert">
          {resource.failure.message}
        </p>
      </FeatureSection>
    );
  if (resource.status === "disconnected")
    return (
      <FeatureSection title="Grouped attribution">
        <p className="dai-standalone-muted">Style attribution is disconnected.</p>
      </FeatureSection>
    );
  const result = resource.data;
  if (result.status === "unavailable")
    return (
      <FeatureSection title="Grouped attribution">
        <p className="dai-standalone-muted">No current attribution: {result.reason}</p>
      </FeatureSection>
    );
  return (
    <FeatureSection title="Grouped attribution">
      <dl className="dai-standalone-style-list">
        {result.properties.map((property) => (
          <div key={property.property}>
            <dt>
              {property.property} / {property.state}
            </dt>
            <dd>
              {property.computedValue} / {property.sourceIds.length} source(s)
            </dd>
          </div>
        ))}
      </dl>
      {result.unresolved.map((group) => (
        <details className="dai-standalone-warning" key={group.reason}>
          <summary>
            Computed value, source not proven: {group.reason} / {group.properties.length}{" "}
            {group.properties.length === 1 ? "property" : "properties"}
          </summary>
          <dl>
            {group.properties.map((property) => (
              <div key={property.property}>
                <dt>{property.property}</dt>
                <dd>{property.computedValue}</dd>
              </div>
            ))}
          </dl>
        </details>
      ))}
    </FeatureSection>
  );
}

/**
 * @aiPurpose Show bounded visual measurements, confidence and collector limitations.
 * @aiUsage Compose in component diagnostics with the existing anomaly refresh command.
 */
export function AnomaliesPanel({
  commands,
  viewModel,
}: {
  readonly commands: VisualPresentationCommands;
  readonly viewModel: VisualView;
}) {
  const support = capability(viewModel, "visual-anomalies");
  if (support.status !== "available")
    return <CapabilityState capability={support} label="Visual anomalies" />;
  const resource = viewModel.anomalies.resource;
  if (resource.status === "idle")
    return (
      <ResourceState
        action={commands.refreshAnomalies}
        actionLabel="Detect anomalies"
        message="Anomalies are detected only when requested."
        status="idle"
      />
    );
  if (resource.status === "loading")
    return <ResourceState message="Detecting bounded anomalies." status="loading" />;
  if (resource.status === "disconnected")
    return <ResourceState message="Anomaly evidence is disconnected." status="disconnected" />;
  if (resource.status === "error")
    return (
      <ResourceState
        action={commands.refreshAnomalies}
        actionLabel="Retry"
        message={resource.failure.message}
        status="error"
      />
    );
  const result = resource.data;
  return (
    <div className="dai-standalone-feature-stack">
      <FeatureToolbar
        label={`Snapshot ${result.snapshotId} / ${formatTimestamp(result.capturedAt)}`}
        onRefresh={commands.refreshAnomalies}
      />
      {result.anomalies.length === 0 ? (
        <ResourceState message="No measured anomalies for this component." status="empty" />
      ) : (
        <div className="dai-standalone-repeated-list">
          {result.anomalies.map((anomaly) => (
            <AnomalyItem anomaly={anomaly} key={anomaly.id} />
          ))}
        </div>
      )}
      {result.truncated && (
        <p aria-live="polite" className="dai-standalone-warning">
          Anomaly results are truncated.
        </p>
      )}
      <VisualEvidenceLimitations items={result.limitations} />
    </div>
  );
}

function AnomalyItem({ anomaly }: { readonly anomaly: VisualAnomalyEvidence }) {
  return (
    <article>
      <header>
        <div>
          <h3>{anomaly.type}</h3>
          <p>{anomaly.message}</p>
        </div>
        <Status tone={anomaly.severity === "error" ? "negative" : "warning"}>
          {anomaly.severity} / {anomaly.confidence}
        </Status>
      </header>
      <p>Elements: {anomaly.elementIds.join(", ") || "unavailable"}</p>
      <dl className="dai-standalone-facts">
        {anomaly.measurements.map((item) => (
          <div key={item.name}>
            <dt>{item.name}</dt>
            <dd>
              {item.value}
              {item.unit ? ` ${item.unit}` : ""}
            </dd>
          </div>
        ))}
      </dl>
      <small>{anomaly.references.length} evidence reference(s)</small>
      <VisualEvidenceLimitations items={anomaly.limitations} />
    </article>
  );
}

/**
 * @aiPurpose Compare explicit retained snapshots while keeping incompatibility and bounds visible.
 * @aiUsage Supply the existing snapshot state and application capture/compare commands.
 */
export function ComparisonPanel({
  commands,
  state,
  viewModel,
}: {
  readonly commands: VisualPresentationCommands;
  readonly state: VisualState;
  readonly viewModel: VisualView;
}) {
  const support = capability(viewModel, "visual-comparison");
  if (support.status !== "available")
    return <CapabilityState capability={support} label="Visual comparison" />;
  const comparison = state.visualComparison;
  return (
    <div className="dai-standalone-feature-stack">
      <div className="dai-standalone-feature-toolbar">
        <span>Fixed-viewport evidence only</span>
        <div>
          <Button onClick={() => commands.createVisualSnapshot("before")}>Capture before</Button>
          <Button onClick={() => commands.createVisualSnapshot("after")}>Capture after</Button>
          <Button
            disabled={comparison.before.status !== "ready" || comparison.after.status !== "ready"}
            onClick={commands.compareVisualSnapshots}
          >
            Compare
          </Button>
        </div>
      </div>
      <FeatureSection title="Snapshots">
        <SnapshotResult resource={comparison.before} slot="before" />
        <SnapshotResult resource={comparison.after} slot="after" />
      </FeatureSection>
      <FeatureSection title="Diff">
        <ComparisonResult resource={comparison.diff} />
      </FeatureSection>
    </div>
  );
}

function SnapshotResult({
  resource,
  slot,
}: {
  readonly resource: DevtoolsResource<Readonly<CreateVisualSnapshotResult>>;
  readonly slot: "before" | "after";
}) {
  if (resource.status === "loading") return <p aria-live="polite">Capturing {slot} snapshot.</p>;
  if (resource.status === "error")
    return (
      <p className="dai-standalone-error" role="alert">
        {resource.failure.message}
      </p>
    );
  if (resource.status !== "ready")
    return <p className="dai-standalone-muted">{slot} snapshot not requested.</p>;
  return (
    <p>
      <strong>{slot}</strong>: <code>{resource.data.snapshot.id}</code> /{" "}
      {resource.data.snapshot.viewport.width} x {resource.data.snapshot.viewport.height}
    </p>
  );
}

function ComparisonResult({
  resource,
}: {
  readonly resource: VisualView["visualComparison"]["diff"];
}) {
  if (resource.status === "idle" || resource.status === "disconnected")
    return <p className="dai-standalone-muted">Capture both snapshots to compare.</p>;
  if (resource.status === "loading")
    return <p aria-live="polite">Comparing deterministic evidence.</p>;
  if (resource.status === "error")
    return (
      <div role="alert">
        <p className="dai-standalone-error">{resource.failure.message}</p>
        <p>
          Comparison did not complete. Capture a new before and after pair in the same viewport,
          then compare again.
        </p>
      </div>
    );
  const result = resource.data;
  if (result.status === "not-found")
    return (
      <div>
        <p className="dai-standalone-warning">
          Missing snapshots: {result.missingSnapshotIds.join(", ")}
        </p>
        <p>Capture a new before and after pair in the current session, then compare again.</p>
      </div>
    );
  if (result.status === "incompatible")
    return (
      <div>
        <p className="dai-standalone-warning">Snapshots are incompatible: {result.reason}</p>
        <VisualEvidenceLimitations items={result.limitations} />
        <p>Comparison is incomplete; this does not confirm that the issue is fixed.</p>
        <p>
          For viewport or target differences, capture a new pair for the same component without
          resizing. For text, visibility or anomaly details, inspect the page and open State → Read
          current state to check the current component data.
        </p>
      </div>
    );
  return <VisualDiff diff={result.diff} />;
}

function VisualDiff({ diff }: { readonly diff: VisualSnapshotDiff }) {
  return (
    <div data-changed={diff.changed}>
      <VisualEvidenceLimitations items={diff.limitations} />
      <dl className="dai-standalone-facts">
        {Object.entries(diff.metrics).map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{String(value)}</dd>
          </div>
        ))}
      </dl>
      {diff.changes.length === 0 ? (
        <p aria-live="polite">No measured changes.</p>
      ) : (
        <ul className="dai-standalone-changes">
          {diff.changes.map((change, index) => (
            <li key={`${change.kind}:${index}`}>
              <code>{change.kind}</code>{" "}
              {change.kind === "box"
                ? change.id
                : change.kind === "style"
                  ? change.property
                  : change.type}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** @aiPurpose Display canonical producer limitations without interpreting them as successful evidence. @aiUsage Pass unchanged limitation records from visual or Adapter results. */
export function VisualEvidenceLimitations({
  items,
}: {
  readonly items: readonly { readonly code: string; readonly message: string }[];
}) {
  if (items.length === 0) return null;
  return (
    <ul aria-label="Evidence limitations">
      {items.map((item, index) => (
        <li key={`${item.code}:${index}`}>
          {item.code}: {item.message}
        </li>
      ))}
    </ul>
  );
}
