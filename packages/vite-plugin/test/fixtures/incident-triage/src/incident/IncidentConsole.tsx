import {
  type RefObject,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useReducer,
  useRef,
} from "react";
import { createActionOwner, runVisibleAction } from "./action-owner";
import {
  type AcknowledgementResource,
  type ConsoleState,
  consoleReducer,
  createInitialConsoleState,
  type DetailResource,
  filterIncidents,
  getIncident,
  type Incident,
  isTransientIncident,
  LONG_CORRELATION_ID,
  type SeverityFilter,
} from "./domain";
import { createIncidentWorkflow } from "./incident-workflow";
import {
  actionHandle,
  descriptor,
  type IncidentConsoleActionHandle,
  type IncidentDetailActionHandle,
  type IncidentFiltersActionHandle,
} from "./public-actions";

/**
 * @aiPurpose Owns the Incident workflow and exposes its bounded public reset capability.
 * @aiUsage Render once as the normal Incident Triage page entry; an optional ref receives the official action handle.
 * @aiBehavior Keeps callbacks private, binds operations to current lifecycle state, and settles async actions at business terminal phases.
 */
export function IncidentConsole({
  ref,
  detailRef,
  filtersRef,
}: {
  readonly ref?: RefObject<IncidentConsoleActionHandle | null>;
  readonly detailRef?: RefObject<IncidentDetailActionHandle | null>;
  readonly filtersRef?: RefObject<IncidentFiltersActionHandle | null>;
}) {
  const [incidentState, dispatchIncident] = useReducer(
    consoleReducer,
    undefined,
    createInitialConsoleState,
  );
  const detailHeadingRef = useRef<HTMLHeadingElement>(null);
  const catalogHeadingRef = useRef<HTMLHeadingElement>(null);
  const previousSelectionRef = useRef<string | null>(null);
  const detailActionRef = useRef<IncidentDetailActionHandle | null>(null);
  const filtersActionRef = useRef<IncidentFiltersActionHandle | null>(null);
  const workflowRef = useRef<ReturnType<typeof createIncidentWorkflow> | null>(null);
  if (workflowRef.current === null)
    workflowRef.current = createIncidentWorkflow(incidentState, dispatchIncident);
  const workflow = workflowRef.current;
  const ownerRef = useRef<ReturnType<typeof createActionOwner> | null>(null);
  if (ownerRef.current === null) ownerRef.current = createActionOwner();
  const owner = ownerRef.current;
  const token = {};
  useLayoutEffect(() => {
    owner.commit(token);
  });
  useLayoutEffect(() => () => owner.dispose(), [owner]);
  useLayoutEffect(() => {
    workflow.mount();
    return workflow.dispose;
  }, [workflow]);
  useLayoutEffect(() => {
    workflow.commit(incidentState);
  }, [workflow, incidentState]);
  const { selectionGeneration, selectedIncidentId } = incidentState;
  const detailPhase = incidentState.detail.phase;
  const detailRequestId = incidentState.detail.requestId;
  const acknowledgementPhase = incidentState.acknowledgement.phase;
  const acknowledgementRequestId = incidentState.acknowledgement.requestId;
  useEffect(() => {
    if (detailPhase !== "loading") return;
    if (isTransientIncident(selectedIncidentId))
      return workflow.request("detail", selectionGeneration, detailRequestId);
    workflow.transition({
      type: "detail-failed",
      generation: selectionGeneration,
      requestId: detailRequestId,
      kind: "unavailable",
      message: "Details are unavailable for this catalog record. Select the transient incident.",
    });
  }, [workflow, detailPhase, detailRequestId, selectionGeneration, selectedIncidentId]);
  useEffect(() => {
    if (acknowledgementPhase === "pending")
      return workflow.request("acknowledgement", selectionGeneration, acknowledgementRequestId);
  }, [workflow, acknowledgementPhase, acknowledgementRequestId, selectionGeneration]);
  const revision = workflow.revision;
  const visibleIncidents = filterIncidents(incidentState.filters);
  const selectedIncident = getIncident(incidentState.selectedIncidentId);
  const resetIncidentConsole = owner.method("resetIncidentConsole", token, true, () =>
    workflow.run("reset", revision),
  );
  const retryIncidentDetails = () => workflow.run("detail", revision);
  const acknowledgeSelectedIncident = () => workflow.run("acknowledgement", revision);
  const clearIncidentFilters = () => workflow.run("clear", revision);

  useEffect(() => {
    const previousSelection = previousSelectionRef.current;
    if (previousSelection !== incidentState.selectedIncidentId) {
      if (incidentState.selectedIncidentId) detailHeadingRef.current?.focus();
      else if (previousSelection) catalogHeadingRef.current?.focus();
      previousSelectionRef.current = incidentState.selectedIncidentId;
    }
  }, [incidentState.selectedIncidentId]);
  useImperativeHandle(ref, () =>
    actionHandle({
      protocol: "incident-actions/v1",
      operations: [
        descriptor({
          name: "resetIncidentConsole",
          safety: "local-state",
          completion: "incident-console-reset",
          availability: { enabled: true },
          owner: "IncidentConsole",
        }),
      ],
      resetIncidentConsole,
    }),
  );

  return (
    <main className="incident-console">
      <header className="console-header">
        <div>
          <p className="eyebrow">On-call operations</p>
          <h1>Incident triage console</h1>
          <p className="console-summary">
            Diagnose a bounded incident catalog, recover a failed details read, and record the
            current response.
          </p>
        </div>
        <button
          type="button"
          className="button-secondary"
          onClick={() => runVisibleAction(resetIncidentConsole)}
        >
          Reset incident console
        </button>
      </header>

      <section className="console-toolbar" aria-label="Incident filters">
        <IncidentFilters
          ref={filtersRef ?? filtersActionRef}
          query={incidentState.filters.query}
          severity={incidentState.filters.severity}
          onClear={clearIncidentFilters}
          onQueryChange={(query) => workflow.transition({ query, type: "set-query" })}
          onSeverityChange={(severity) => workflow.transition({ severity, type: "set-severity" })}
        />
        <output className="catalog-count" aria-live="polite">
          {visibleIncidents.length} visible incidents
        </output>
      </section>

      <section className="console-grid" aria-label="Incident workspace">
        <IncidentList
          headingRef={catalogHeadingRef}
          incidents={visibleIncidents}
          selectedIncidentId={incidentState.selectedIncidentId}
          onSelect={(incidentId) => workflow.transition({ incidentId, type: "select-incident" })}
        />
        <div className="detail-column">
          <IncidentDetail
            ref={detailRef ?? detailActionRef}
            acknowledgement={incidentState.acknowledgement}
            detail={incidentState.detail}
            headingRef={detailHeadingRef}
            incident={selectedIncident}
            selectionGeneration={incidentState.selectionGeneration}
            onAcknowledge={acknowledgeSelectedIncident}
            onRetry={retryIncidentDetails}
          />
          <IncidentTimeline timeline={incidentState.timeline} />
        </div>
      </section>
    </main>
  );
}

/**
 * @aiPurpose Renders filters and exposes the local clear capability with explicit safety metadata.
 * @aiUsage Pass controlled filter values and an owner callback; attach the ref to discover clearIncidentFilters.
 */
export function IncidentFilters({
  ref,
  onClear,
  onQueryChange,
  onSeverityChange,
  query,
  severity,
}: {
  readonly ref?: RefObject<IncidentFiltersActionHandle | null>;
  readonly onClear: () => Promise<void>;
  readonly onQueryChange: (query: string) => void;
  readonly onSeverityChange: (severity: SeverityFilter) => void;
  readonly query: string;
  readonly severity: SeverityFilter;
}) {
  const ownerRef = useRef<ReturnType<typeof createActionOwner> | null>(null);
  if (ownerRef.current === null) ownerRef.current = createActionOwner();
  const owner = ownerRef.current;
  const token = {};
  useLayoutEffect(() => {
    owner.commit(token);
  });
  useLayoutEffect(() => () => owner.dispose(), [owner]);
  const clearIncidentFilters = owner.method("clearIncidentFilters", token, true, onClear);
  useImperativeHandle(ref, () =>
    actionHandle({
      protocol: "incident-actions/v1",
      operations: [
        descriptor({
          name: "clearIncidentFilters",
          safety: "local-state",
          completion: "incident-filters-settled",
          availability: { enabled: true },
          owner: "IncidentFilters",
        }),
      ],
      clearIncidentFilters,
    }),
  );
  return (
    <form className="filters" onSubmit={(event) => event.preventDefault()}>
      <label>
        Filter incidents
        <input
          name="incident-filter"
          value={query}
          onChange={(event) => onQueryChange(event.currentTarget.value)}
          placeholder="ID, component, or summary"
        />
      </label>
      <label>
        Severity
        <select
          name="incident-severity"
          value={severity}
          onChange={(event) => onSeverityChange(event.currentTarget.value as SeverityFilter)}
        >
          <option value="all">All severities</option>
          <option value="critical">Critical</option>
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </select>
      </label>
      <button
        type="button"
        className="button-secondary"
        onClick={() => runVisibleAction(clearIncidentFilters)}
      >
        Clear incident filters
      </button>
    </form>
  );
}

/**
 * @aiPurpose Presents the bounded incident catalog and owns selection entry points.
 * @aiUsage Pass visible incidents, current selection and a page-owned selection callback.
 */
export function IncidentList({
  headingRef,
  incidents,
  onSelect,
  selectedIncidentId,
}: {
  readonly headingRef: RefObject<HTMLHeadingElement | null>;
  readonly incidents: readonly Incident[];
  readonly onSelect: (incidentId: string) => void;
  readonly selectedIncidentId: string | null;
}) {
  const headingId = useId();

  return (
    <section className="incident-list" aria-labelledby={headingId}>
      <div className="region-heading">
        <div>
          <p className="eyebrow">Catalog</p>
          <h2 id={headingId} ref={headingRef} tabIndex={-1}>
            Active incidents
          </h2>
        </div>
      </div>
      {incidents.length === 0 ? (
        <output className="empty-state" aria-live="polite">
          No incidents match the current filters.
        </output>
      ) : (
        <ul className="incident-list-items">
          {incidents.map((incident) => (
            <li key={incident.id}>
              <button
                type="button"
                className="incident-row"
                aria-label={incident.summary}
                aria-pressed={selectedIncidentId === incident.id}
                onClick={() => onSelect(incident.id)}
              >
                <span className={`severity severity-${incident.severity}`}>
                  {incident.severity}
                </span>
                <span className="incident-row-main">
                  <strong>{incident.summary}</strong>
                  <span>{incident.componentLabel}</span>
                  <span className="incident-id">{incident.id}</span>
                </span>
                <time dateTime={incident.timestamp}>{formatTimestamp(incident.timestamp)}</time>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/**
 * @aiPurpose Renders selected Incident details and exposes retry and acknowledgement capabilities.
 * @aiUsage Pass detail resources, selected incident and owner callbacks; attach a ref for public action discovery.
 */
export function IncidentDetail({
  ref,
  selectionGeneration,
  acknowledgement,
  detail,
  headingRef,
  incident,
  onAcknowledge,
  onRetry,
}: {
  readonly selectionGeneration: number;
  readonly ref?: RefObject<IncidentDetailActionHandle | null>;
  readonly acknowledgement: AcknowledgementResource;
  readonly detail: DetailResource;
  readonly headingRef: RefObject<HTMLHeadingElement | null>;
  readonly incident: Incident | undefined;
  readonly onAcknowledge: () => Promise<void>;
  readonly onRetry: () => Promise<void>;
}) {
  const headingId = useId();
  const canReadDetails = isTransientIncident(incident?.id ?? null);
  const detailsPending = detail.phase === "loading";
  const acknowledgementPending = acknowledgement.phase === "pending";
  const ownerRef = useRef<ReturnType<typeof createActionOwner> | null>(null);
  if (ownerRef.current === null) ownerRef.current = createActionOwner();
  const owner = ownerRef.current;
  const token = {};
  useLayoutEffect(() => {
    owner.commit(token, selectionGeneration);
  });
  useLayoutEffect(() => () => owner.dispose(), [owner]);
  const retryIncidentDetails = owner.method(
    "retryIncidentDetails",
    token,
    canReadDetails && !detailsPending,
    onRetry,
  );
  const acknowledgeIncident = owner.method(
    "acknowledgeIncident",
    token,
    canReadDetails && !acknowledgementPending,
    onAcknowledge,
  );

  useImperativeHandle(ref, () =>
    actionHandle({
      protocol: "incident-actions/v1",
      operations: [
        descriptor({
          name: "retryIncidentDetails",
          safety: "network-read",
          completion: "incident-detail-terminal",
          availability: {
            enabled: canReadDetails && !detailsPending,
            ...(incident ? { selectedIncidentId: incident.id } : {}),
          },
          owner: "IncidentDetail",
        }),
        descriptor({
          name: "acknowledgeIncident",
          safety: "mutation",
          completion: "incident-acknowledgement-terminal",
          availability: {
            enabled: canReadDetails && !acknowledgementPending,
            ...(incident ? { selectedIncidentId: incident.id } : {}),
          },
          owner: "IncidentDetail",
        }),
      ],
      retryIncidentDetails,
      acknowledgeIncident,
    }),
  );

  return (
    <section className="incident-detail" aria-labelledby={headingId}>
      <div className="region-heading">
        <div>
          <p className="eyebrow">Selected incident</p>
          <h2 id={headingId} ref={headingRef} tabIndex={-1}>
            Incident details
          </h2>
        </div>
        {incident ? (
          <span className={`severity severity-${incident.severity}`}>{incident.severity}</span>
        ) : null}
      </div>

      {!incident ? (
        <output className="empty-state" aria-live="polite">
          Select an incident to inspect its bounded details and recovery state.
        </output>
      ) : (
        <>
          <dl className="incident-facts">
            <div>
              <dt>Incident ID</dt>
              <dd>{incident.id}</dd>
            </div>
            <div>
              <dt>Component</dt>
              <dd>{incident.componentLabel}</dd>
            </div>
            <div>
              <dt>Detected</dt>
              <dd>{formatTimestamp(incident.timestamp)}</dd>
            </div>
          </dl>
          <DetailOutcome detail={detail} />
          {canReadDetails && detail.phase === "ready" ? (
            <p className="long-identity">Correlation identity: {LONG_CORRELATION_ID}</p>
          ) : null}
        </>
      )}

      <fieldset className="detail-actions">
        <legend className="visually-hidden">Incident actions</legend>
        <button
          type="button"
          onClick={() => runVisibleAction(retryIncidentDetails)}
          disabled={!canReadDetails || detailsPending}
        >
          Retry incident details
        </button>
        <button
          type="button"
          className="button-danger"
          onClick={() => runVisibleAction(acknowledgeIncident)}
          disabled={!canReadDetails || acknowledgementPending}
        >
          Acknowledge incident
        </button>
      </fieldset>
      <AcknowledgementOutcome acknowledgement={acknowledgement} />
    </section>
  );
}

/**
 * @aiPurpose Presents bounded local activity summaries for the Incident workflow.
 * @aiUsage Pass the current timeline entries from IncidentConsole state.
 */
export function IncidentTimeline({ timeline }: { readonly timeline: ConsoleState["timeline"] }) {
  const headingId = useId();

  return (
    <section className="incident-timeline" aria-labelledby={headingId}>
      <div className="region-heading">
        <div>
          <p className="eyebrow">Bounded activity</p>
          <h2 id={headingId}>Incident timeline</h2>
        </div>
        <span>{timeline.length} events</span>
      </div>
      {timeline.length === 0 ? (
        <output className="empty-state" aria-live="polite">
          Timeline starts when an incident is selected.
        </output>
      ) : (
        <ol>
          {timeline.map((entry) => (
            <li key={entry.id}>
              <span className={`timeline-kind timeline-${entry.kind}`}>{entry.kind}</span>
              <span>{entry.message}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function DetailOutcome({ detail }: { readonly detail: DetailResource }) {
  if (detail.phase === "idle") return null;
  if (detail.phase === "loading")
    return (
      <output className="resource-state" aria-live="polite">
        Loading incident details.
      </output>
    );
  if (detail.phase === "ready")
    return (
      <output className="resource-state success" aria-live="polite">
        {detail.summary}
      </output>
    );
  return (
    <p className="resource-state failure" role="alert">
      {detail.message}
    </p>
  );
}

function AcknowledgementOutcome({
  acknowledgement,
}: {
  readonly acknowledgement: AcknowledgementResource;
}) {
  if (acknowledgement.phase === "idle") return null;
  if (acknowledgement.phase === "pending") {
    return (
      <output className="acknowledgement-state" aria-live="polite">
        Acknowledging incident.
      </output>
    );
  }
  if (acknowledgement.phase === "acknowledged") {
    return (
      <output className="acknowledgement-state success" aria-live="polite">
        Incident acknowledged.
      </output>
    );
  }
  return (
    <p className="acknowledgement-state failure" role="alert">
      {acknowledgement.message}
    </p>
  );
}

function formatTimestamp(timestamp: string): string {
  return timestamp.replace("T", " ").replace("Z", " UTC");
}
