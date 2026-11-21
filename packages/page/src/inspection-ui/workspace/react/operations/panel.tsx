import type { OperationTrace } from "@dancingai/inspection-contracts/protocol";
import { Button, Status } from "../../../presentation/foundation/index.js";
import type { OperationCommands } from "../../operations/contracts.js";
import {
  type DevtoolsOperationParameterDraft,
  isOperationDiscoverySuccess,
} from "../../operations/model.js";
import type { OperationView as DevtoolsViewModel } from "../../operations/projection.js";
export type OperationPresentationCommands = {
  [K in keyof OperationCommands]: (...args: Parameters<OperationCommands[K]>) => void;
};
type StandaloneComponentsCommands = OperationPresentationCommands;

import {
  CapabilityState,
  capability,
  FeatureSection,
  FeatureToolbar,
  formatValue,
  ResourceState,
} from "../resource.js";

/**
 * @aiPurpose Render operation discovery, explicit execution and provider diagnostics.
 * @aiUsage Supply the current operation projection and delegate all operations to the application.
 */
export function OperationsPanel({
  commands,
  viewModel,
}: {
  readonly commands: StandaloneComponentsCommands;
  readonly viewModel: DevtoolsViewModel;
}) {
  const support = capability(viewModel, "component-operations");
  if (support.status !== "available") {
    return <CapabilityState capability={support} label="Component operations" />;
  }
  const discovery = viewModel.operations.discovery;
  if (discovery.status === "idle") {
    return (
      <ResourceState
        action={commands.refreshOperations}
        actionLabel="Discover operations"
        message="Operations are discovered only when requested."
        status="idle"
      />
    );
  }
  if (discovery.status === "loading")
    return <ResourceState message="Discovering public operations." status="loading" />;
  if (discovery.status === "disconnected")
    return <ResourceState message="Operations are disconnected." status="disconnected" />;
  if (discovery.status === "error") {
    return (
      <ResourceState
        action={commands.refreshOperations}
        actionLabel="Retry"
        message={discovery.failure.message}
        status="error"
      />
    );
  }
  const result = discovery.data;
  if (!isOperationDiscoverySuccess(result)) {
    if (result.status === "not-found") {
      return (
        <ResourceState
          action={commands.refreshOperations}
          actionLabel="Refresh"
          message="The selected component was not found."
          status="not-found"
        />
      );
    }
    if (result.status === "unavailable") {
      return (
        <ResourceState
          action={commands.refreshOperations}
          actionLabel="Retry"
          message="Public operations are unavailable because no provider is registered."
          status="unavailable"
        />
      );
    }
    return (
      <ResourceState
        action={commands.refreshOperations}
        actionLabel="Retry"
        message={`${result.error.code}: ${result.error.message}`}
        status="error"
      >
        {result.providerErrors.length > 0 && (
          <p aria-live="polite">
            {result.providerErrors.length} provider(s) reported bounded errors.
          </p>
        )}
        {result.providerErrors.map((error) => (
          <p key={`${error.providerId}:${error.code}`}>
            {error.providerId}: {error.code} / {error.message}
          </p>
        ))}
      </ResourceState>
    );
  }
  const selected = viewModel.operations.selected;
  const pending = viewModel.operations.execution.status === "pending";
  return (
    <div className="dai-standalone-feature-stack">
      <FeatureToolbar
        label={`${viewModel.operations.items.length} operation(s)${result.truncated ? " / truncated" : ""}`}
        onRefresh={commands.refreshOperations}
      />
      {result.providerErrors.length > 0 && (
        <p aria-live="polite" className="dai-standalone-warning">
          {result.providerErrors.length} provider(s) reported bounded errors.
        </p>
      )}
      {viewModel.operations.items.length === 0 ? (
        <ResourceState message="No public operations." status="empty" />
      ) : (
        <div className="dai-standalone-operation-layout">
          <div
            aria-label="Public operations"
            className="dai-standalone-operation-list"
            role="listbox"
          >
            {viewModel.operations.items.map((item) => (
              <button
                aria-selected={item.selected}
                disabled={pending}
                key={item.id}
                onClick={() => commands.selectOperation(item.id)}
                role="option"
                type="button"
              >
                <span>{item.operation.name}</span>
                <small data-risk={item.risk.decision}>{item.operation.safety}</small>
              </button>
            ))}
          </div>
          {selected !== null && (
            <OperationForm commands={commands} selected={selected} viewModel={viewModel} />
          )}
        </div>
      )}
      <OperationTraces commands={commands} viewModel={viewModel} />
    </div>
  );
}

function OperationForm({
  commands,
  selected,
  viewModel,
}: {
  readonly commands: StandaloneComponentsCommands;
  readonly selected: NonNullable<DevtoolsViewModel["operations"]["selected"]>;
  readonly viewModel: DevtoolsViewModel;
}) {
  const execution = viewModel.operations.execution;
  const confirming = execution.status === "confirming" && execution.operationId === selected.id;
  const pending = execution.status === "pending" && execution.operationId === selected.id;
  const fields = selected.form?.fields ?? [];
  return (
    <section
      aria-label={`Operation ${selected.operation.name}`}
      className="dai-standalone-operation-form"
    >
      <header>
        <div>
          <h3>{selected.operation.name}</h3>
          <p>{selected.operation.description ?? selected.operation.source}</p>
        </div>
        <Status
          tone={
            selected.risk.decision === "deny"
              ? "negative"
              : selected.risk.decision === "confirm"
                ? "warning"
                : "positive"
          }
        >
          {selected.risk.decision}
        </Status>
      </header>
      {fields.length === 0 ? (
        <p className="dai-standalone-muted">No parameters.</p>
      ) : (
        fields.map((field) => (
          <OperationField
            commands={commands}
            field={field}
            disabled={pending}
            key={field.name}
            operationId={selected.id}
          />
        ))
      )}
      {selected.risk.decision === "deny" && (
        <p aria-live="polite" className="dai-standalone-error">
          Dangerous operations are denied by default.
        </p>
      )}
      {confirming ? (
        <div className="dai-standalone-confirmation" role="alert">
          <p>Confirm this single invocation for {selected.operation.name}.</p>
          <div>
            <Button onClick={commands.confirmOperation}>Confirm once</Button>
            <Button onClick={commands.cancelOperation}>Cancel</Button>
          </div>
        </div>
      ) : (
        <Button
          disabled={pending || selected.form?.valid === false || selected.risk.decision === "deny"}
          onClick={() => commands.requestOperation(selected.id)}
        >
          {selected.risk.confirmationRequired ? "Review and invoke" : "Invoke"}
        </Button>
      )}
      {pending && <Button onClick={commands.cancelOperation}>Stop waiting</Button>}
      <ExecutionResult execution={execution} operationId={selected.id} />
    </section>
  );
}

function OperationField({
  commands,
  field,
  operationId,
  disabled,
}: {
  readonly commands: StandaloneComponentsCommands;
  readonly field: DevtoolsOperationParameterDraft;
  readonly disabled: boolean;
  readonly operationId: string;
}) {
  const id = `dai-react-operation-${operationId}-${field.name}`.replaceAll(/[^a-zA-Z0-9_-]/g, "-");
  const onChange = (text: string) =>
    commands.updateOperationParameter(operationId, field.name, text);
  const control =
    field.type === "boolean" ? (
      <select
        disabled={disabled}
        id={id}
        onChange={(event) => onChange(event.currentTarget.value)}
        value={field.text}
      >
        <option value="">Select</option>
        <option value="true">true</option>
        <option value="false">false</option>
      </select>
    ) : field.type === "object" || field.type === "array" || field.type === "unknown" ? (
      <textarea
        id={id}
        disabled={disabled}
        onChange={(event) => onChange(event.currentTarget.value)}
        rows={3}
        value={field.text}
      />
    ) : (
      <input
        id={id}
        disabled={disabled}
        onChange={(event) => onChange(event.currentTarget.value)}
        type={field.type === "number" ? "number" : "text"}
        value={field.text}
      />
    );
  return (
    <label className="dai-standalone-field" htmlFor={id}>
      <span>
        {field.name}
        {field.required ? " *" : ""}
        <small>{field.type}</small>
      </span>
      {control}
      {field.errorMessage && <em role="alert">{field.errorMessage}</em>}
    </label>
  );
}

function ExecutionResult({
  execution,
  operationId,
}: {
  readonly execution: DevtoolsViewModel["operations"]["execution"];
  readonly operationId: string;
}) {
  if (
    execution.status === "idle" ||
    execution.status === "confirming" ||
    execution.operationId !== operationId
  )
    return null;
  if (execution.status === "pending")
    return (
      <p aria-live="polite" className="dai-standalone-progress">
        Invocation pending.
      </p>
    );
  if ("failure" in execution)
    return (
      <p className="dai-standalone-error" role="alert">
        {execution.failure.message}
        {execution.status === "unknown" &&
          " Delivery is unknown. Read recent traces before deciding whether to make a new invocation; it may cause another effect."}
      </p>
    );
  const result = execution.result;
  const message =
    result.status === "succeeded"
      ? `Succeeded: ${formatValue(result.value)}`
      : result.status === "rejected"
        ? `${result.rejection.code}: ${result.rejection.message}`
        : `${result.error.code}: ${result.error.message}`;
  return (
    <div aria-live="polite" className="dai-standalone-terminal" data-terminal={result.status}>
      <p>{message}</p>
      <small>Trace {result.traceId}</small>
      <TraceEvidence trace={result.trace} />
    </div>
  );
}

function OperationTraces({
  commands,
  viewModel,
}: {
  readonly commands: StandaloneComponentsCommands;
  readonly viewModel: DevtoolsViewModel;
}) {
  const resource = viewModel.operations.traces;
  return (
    <FeatureSection title="Recent traces">
      {resource.status !== "loading" && (
        <Button onClick={() => commands.refreshOperationTraces()}>
          {resource.status === "error"
            ? "Retry traces"
            : resource.status === "idle"
              ? "Load recent traces"
              : "Refresh recent traces"}
        </Button>
      )}
      {resource.status === "loading" && <p aria-live="polite">Loading traces.</p>}
      {resource.status === "error" && (
        <p className="dai-standalone-error" role="alert">
          {resource.failure.message}
        </p>
      )}
      {(resource.status === "ready" || resource.status === "empty") &&
        (resource.data.traces.length === 0 ? (
          <p className="dai-standalone-muted">No terminal traces.</p>
        ) : (
          <ol className="dai-standalone-traces">
            {resource.data.traces.map((trace) => (
              <li key={trace.traceId}>
                <div>
                  <strong>{trace.operationName ?? trace.operationId ?? "Operation"}</strong>
                  <span>{trace.terminal.status}</span>
                </div>
                <small>
                  {trace.traceId} / {trace.durationMs} ms
                </small>
                <TraceEvidence trace={trace} />
              </li>
            ))}
          </ol>
        ))}
    </FeatureSection>
  );
}

function TraceEvidence({ trace }: { readonly trace: OperationTrace }) {
  const parts = (["before", "after"] as const).flatMap((phase) => {
    const evidence = trace[phase];
    return evidence === undefined
      ? []
      : [`${phase} state ${evidence.state.status}`, `${phase} visual ${evidence.visual.status}`];
  });
  return (
    <p className="dai-standalone-evidence">
      {parts.length === 0 ? "Evidence unavailable" : parts.join(" / ")}
    </p>
  );
}

export { OperationsPanel as OperationWorkspace };
