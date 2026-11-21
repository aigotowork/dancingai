export const SCENARIO_ID = "SCN-INCIDENT-TRIAGE-01";
export const SEED_VERSION = "examples-scenario-suite/v1";
export const TRANSIENT_INCIDENT_ID = "incident-transient-001";
export const MAX_TIMELINE_ENTRIES = 8;
export const LONG_CORRELATION_ID = `incident-${"x".repeat(151)}`;

export type IncidentSeverity = "critical" | "high" | "medium" | "low";
export type SeverityFilter = IncidentSeverity | "all";
export type DetailPhase = "idle" | "loading" | "failed" | "ready" | "unavailable";
export type AcknowledgementPhase = "idle" | "pending" | "acknowledged" | "failed";

export interface Incident {
  readonly componentLabel: string;
  readonly id: string;
  readonly severity: IncidentSeverity;
  readonly summary: string;
  readonly timestamp: string;
}

export interface IncidentFilters {
  readonly query: string;
  readonly severity: SeverityFilter;
}

export interface DetailResource {
  readonly message?: string;
  readonly phase: DetailPhase;
  readonly requestId: number;
  readonly summary?: string;
}

export interface AcknowledgementResource {
  readonly message?: string;
  readonly phase: AcknowledgementPhase;
  readonly requestId: number;
}

export interface TimelineEntry {
  readonly id: number;
  readonly message: string;
  readonly kind: "acknowledgement" | "detail" | "selection";
}

export interface ConsoleState {
  readonly acknowledgement: AcknowledgementResource;
  readonly detail: DetailResource;
  readonly filters: IncidentFilters;
  readonly nextTimelineId: number;
  readonly operatorToken: string;
  readonly selectedIncidentId: string | null;
  readonly selectionGeneration: number;
  readonly timeline: readonly TimelineEntry[];
}

export type ConsoleAction =
  | { readonly type: "clear-filters" }
  | {
      readonly generation: number;
      readonly kind: "retryable" | "unavailable";
      readonly message: string;
      readonly requestId: number;
      readonly type: "detail-failed";
    }
  | {
      readonly generation: number;
      readonly requestId: number;
      readonly summary: string;
      readonly type: "detail-ready";
    }
  | {
      readonly generation: number;
      readonly message: string;
      readonly requestId: number;
      readonly type: "acknowledgement-failed";
    }
  | {
      readonly generation: number;
      readonly requestId: number;
      readonly type: "acknowledgement-ready";
    }
  | { readonly type: "acknowledgement-started" }
  | { readonly type: "reset" }
  | { readonly incidentId: string; readonly type: "select-incident" }
  | { readonly type: "retry-details" }
  | { readonly query: string; readonly type: "set-query" }
  | { readonly severity: SeverityFilter; readonly type: "set-severity" };

export const INCIDENT_CATALOG: readonly Incident[] = [
  {
    componentLabel: "PaymentRetryPanel",
    id: TRANSIENT_INCIDENT_ID,
    severity: "high",
    summary: "Payment gateway retry backlog",
    timestamp: "2026-08-12T09:30:00Z",
  },
  {
    componentLabel: "CheckoutSummary",
    id: "incident-checkout-002",
    severity: "medium",
    summary: "Checkout confirmation latency above threshold",
    timestamp: "2026-08-12T09:12:00Z",
  },
  {
    componentLabel: "AccountRecoveryForm",
    id: "incident-recovery-003",
    severity: "low",
    summary: "Recovery email delivery queue delayed",
    timestamp: "2026-08-12T08:44:00Z",
  },
  {
    componentLabel: "AuditTimeline",
    id: "incident-observability-004",
    severity: "critical",
    summary: "Trace correlation requires operator review",
    timestamp: "2026-08-12T08:05:00Z",
  },
];

export function createInitialFilters(): IncidentFilters {
  return { query: "", severity: "all" };
}

export function createInitialConsoleState(): ConsoleState {
  return {
    acknowledgement: createAcknowledgementResource(),
    detail: createDetailResource(),
    filters: createInitialFilters(),
    nextTimelineId: 1,
    operatorToken: "incident-console-local-token",
    selectedIncidentId: null,
    selectionGeneration: 0,
    timeline: [],
  };
}

export function consoleReducer(state: ConsoleState, action: ConsoleAction): ConsoleState {
  switch (action.type) {
    case "set-query":
      return applyFilters(state, { ...state.filters, query: action.query });
    case "set-severity":
      return applyFilters(state, { ...state.filters, severity: action.severity });
    case "clear-filters":
      return applyFilters(state, createInitialFilters());
    case "select-incident":
      return selectIncident(state, action.incidentId);
    case "retry-details":
      return retryDetails(state);
    case "detail-failed":
      return applyDetailFailure(state, action);
    case "detail-ready":
      return applyDetailReady(state, action);
    case "acknowledgement-started":
      return startAcknowledgement(state);
    case "acknowledgement-failed":
      return applyAcknowledgementFailure(state, action);
    case "acknowledgement-ready":
      return applyAcknowledgementReady(state, action);
    case "reset":
      return createInitialConsoleState();
    default: {
      const exhaustiveAction: never = action;
      return exhaustiveAction;
    }
  }
}

export function filterIncidents(filters: IncidentFilters): readonly Incident[] {
  const query = filters.query.trim().toLowerCase();
  return INCIDENT_CATALOG.filter((incident) => {
    const matchesSeverity = filters.severity === "all" || incident.severity === filters.severity;
    const matchesQuery =
      query.length === 0 ||
      `${incident.id} ${incident.componentLabel} ${incident.summary}`.toLowerCase().includes(query);
    return matchesSeverity && matchesQuery;
  });
}

export function getIncident(incidentId: string | null): Incident | undefined {
  return INCIDENT_CATALOG.find((incident) => incident.id === incidentId);
}

export function isTransientIncident(incidentId: string | null): boolean {
  return incidentId === TRANSIENT_INCIDENT_ID;
}

function applyFilters(state: ConsoleState, filters: IncidentFilters): ConsoleState {
  const selectedIncident = getIncident(state.selectedIncidentId);
  const selectedRemainsVisible =
    selectedIncident !== undefined &&
    filterIncidents(filters).some((incident) => incident.id === selectedIncident.id);

  if (state.selectedIncidentId !== null && !selectedRemainsVisible) {
    return {
      ...state,
      acknowledgement: createAcknowledgementResource(state.acknowledgement.requestId),
      detail: createDetailResource(state.detail.requestId),
      filters,
      selectedIncidentId: null,
      selectionGeneration: state.selectionGeneration + 1,
      timeline: [],
    };
  }

  return { ...state, filters };
}

function selectIncident(state: ConsoleState, incidentId: string): ConsoleState {
  if (!getIncident(incidentId)) return state;

  const generation = state.selectionGeneration + 1;
  const requestId = state.detail.requestId + 1;
  return {
    ...state,
    acknowledgement: createAcknowledgementResource(state.acknowledgement.requestId),
    detail: { phase: "loading", requestId },
    selectedIncidentId: incidentId,
    selectionGeneration: generation,
    ...appendTimeline(state, "selection", `Selected ${incidentId}.`),
  };
}

function retryDetails(state: ConsoleState): ConsoleState {
  if (state.selectedIncidentId === null || state.detail.phase === "loading") return state;

  const requestId = state.detail.requestId + 1;
  return {
    ...state,
    detail: { phase: "loading", requestId },
    ...appendTimeline(state, "detail", "Retrying incident details."),
  };
}

function applyDetailFailure(
  state: ConsoleState,
  action: Extract<ConsoleAction, { readonly type: "detail-failed" }>,
): ConsoleState {
  if (!isCurrentDetailRequest(state, action.generation, action.requestId)) return state;

  const phase: DetailPhase = action.kind === "retryable" ? "failed" : "unavailable";
  return {
    ...state,
    detail: { message: action.message, phase, requestId: action.requestId },
    ...appendTimeline(state, "detail", action.message),
  };
}

function applyDetailReady(
  state: ConsoleState,
  action: Extract<ConsoleAction, { readonly type: "detail-ready" }>,
): ConsoleState {
  if (!isCurrentDetailRequest(state, action.generation, action.requestId)) return state;

  return {
    ...state,
    detail: { phase: "ready", requestId: action.requestId, summary: action.summary },
    ...appendTimeline(state, "detail", "Incident details are ready."),
  };
}

function startAcknowledgement(state: ConsoleState): ConsoleState {
  if (state.selectedIncidentId === null || state.acknowledgement.phase === "pending") return state;

  return {
    ...state,
    acknowledgement: { phase: "pending", requestId: state.acknowledgement.requestId + 1 },
    ...appendTimeline(state, "acknowledgement", "Acknowledging incident."),
  };
}

function applyAcknowledgementFailure(
  state: ConsoleState,
  action: Extract<ConsoleAction, { readonly type: "acknowledgement-failed" }>,
): ConsoleState {
  if (!isCurrentAcknowledgementRequest(state, action.generation, action.requestId)) return state;

  return {
    ...state,
    acknowledgement: { message: action.message, phase: "failed", requestId: action.requestId },
    ...appendTimeline(state, "acknowledgement", action.message),
  };
}

function applyAcknowledgementReady(
  state: ConsoleState,
  action: Extract<ConsoleAction, { readonly type: "acknowledgement-ready" }>,
): ConsoleState {
  if (!isCurrentAcknowledgementRequest(state, action.generation, action.requestId)) return state;

  return {
    ...state,
    acknowledgement: { phase: "acknowledged", requestId: action.requestId },
    ...appendTimeline(state, "acknowledgement", "Incident acknowledged."),
  };
}

function createDetailResource(requestId = 0): DetailResource {
  return { phase: "idle", requestId };
}

function createAcknowledgementResource(requestId = 0): AcknowledgementResource {
  return { phase: "idle", requestId };
}

function isCurrentDetailRequest(
  state: ConsoleState,
  generation: number,
  requestId: number,
): boolean {
  return (
    state.selectedIncidentId !== null &&
    state.selectionGeneration === generation &&
    state.detail.phase === "loading" &&
    state.detail.requestId === requestId
  );
}

function isCurrentAcknowledgementRequest(
  state: ConsoleState,
  generation: number,
  requestId: number,
): boolean {
  return (
    state.selectedIncidentId !== null &&
    state.selectionGeneration === generation &&
    state.acknowledgement.phase === "pending" &&
    state.acknowledgement.requestId === requestId
  );
}

function appendTimeline(
  state: ConsoleState,
  kind: TimelineEntry["kind"],
  message: string,
): Pick<ConsoleState, "nextTimelineId" | "timeline"> {
  const entry: TimelineEntry = { id: state.nextTimelineId, kind, message };
  return {
    nextTimelineId: state.nextTimelineId + 1,
    timeline: [...state.timeline, entry].slice(-MAX_TIMELINE_ENTRIES),
  };
}
