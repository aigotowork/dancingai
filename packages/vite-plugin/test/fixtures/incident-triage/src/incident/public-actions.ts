export type IncidentActionName =
  | "retryIncidentDetails"
  | "acknowledgeIncident"
  | "clearIncidentFilters"
  | "resetIncidentConsole";

export type IncidentActionSafety = "network-read" | "mutation" | "local-state";

export type IncidentActionCompletion =
  | "incident-detail-terminal"
  | "incident-acknowledgement-terminal"
  | "incident-filters-settled"
  | "incident-console-reset";

export interface IncidentActionAvailability {
  readonly enabled: boolean;
  readonly selectedIncidentId?: string;
}

export interface IncidentActionDescriptor {
  readonly name: IncidentActionName;
  readonly safety: IncidentActionSafety;
  readonly parameters: readonly [];
  readonly completion: IncidentActionCompletion;
  readonly availability: IncidentActionAvailability;
  readonly owner: "IncidentDetail" | "IncidentFilters" | "IncidentConsole";
}

export interface IncidentActionHandle {
  readonly protocol: "incident-actions/v1";
  readonly operations: readonly IncidentActionDescriptor[];
}

export interface IncidentDetailActionHandle extends IncidentActionHandle {
  readonly retryIncidentDetails: () => Promise<void>;
  readonly acknowledgeIncident: () => Promise<void>;
}

export interface IncidentFiltersActionHandle extends IncidentActionHandle {
  readonly clearIncidentFilters: () => Promise<void>;
}

export interface IncidentConsoleActionHandle extends IncidentActionHandle {
  readonly resetIncidentConsole: () => Promise<void>;
}

export function descriptor(
  value: Omit<IncidentActionDescriptor, "parameters">,
): IncidentActionDescriptor {
  return Object.freeze({
    ...value,
    availability: Object.freeze({ ...value.availability }),
    parameters: Object.freeze([] as const),
  });
}

export function actionHandle<T extends IncidentActionHandle>(value: T): T {
  return Object.freeze({ ...value, operations: Object.freeze([...value.operations]) });
}

export type IncidentActionErrorCode =
  | "unavailable"
  | "stale"
  | "unmounted"
  | "pending"
  | "invalid-arguments";

/** Bounded owner errors; service failures instead resolve after their visible terminal state commits. */
export class IncidentActionError extends Error {
  constructor(readonly code: IncidentActionErrorCode) {
    super(`Incident action rejected: ${code}.`);
    this.name = "IncidentActionError";
  }
}
