import { SEED_VERSION, TRANSIENT_INCIDENT_ID } from "./domain";

const API_BASE = "/api/examples/v1";
const DETAILS_PATH = `${API_BASE}/incident-triage/incidents/${TRANSIENT_INCIDENT_ID}/details`;
const ACKNOWLEDGEMENT_PATH = `${API_BASE}/incident-triage/incidents/${TRANSIENT_INCIDENT_ID}/acknowledgements`;

export type ServiceFailureKind = "retryable" | "unavailable";

export interface IncidentDetails {
  readonly incidentId: typeof TRANSIENT_INCIDENT_ID;
  readonly scenario: "incident-triage";
  readonly seedVersion: typeof SEED_VERSION;
  readonly status: "ready";
  readonly summary: string;
}

export interface IncidentAcknowledgement {
  readonly acknowledged: true;
  readonly acknowledgementId: "incident-ack-001";
  readonly incidentId: typeof TRANSIENT_INCIDENT_ID;
  readonly scenario: "incident-triage";
  readonly seedVersion: typeof SEED_VERSION;
}

export class IncidentServiceError extends Error {
  readonly kind: ServiceFailureKind;

  constructor(kind: ServiceFailureKind, message: string) {
    super(message);
    this.kind = kind;
  }
}

export async function fetchIncidentDetails(signal?: AbortSignal): Promise<IncidentDetails> {
  const response = await request(
    DETAILS_PATH,
    withSignal({ headers: { accept: "application/json" } }, signal),
  );
  const body = await readJson(response);

  if (!response.ok) {
    throw responseFailure(
      response.status,
      body,
      "Incident details are unavailable.",
      "Incident details are temporarily unavailable. Retry safely.",
    );
  }
  if (!isIncidentDetails(body)) {
    throw new IncidentServiceError(
      "unavailable",
      "Incident details returned an unsupported response.",
    );
  }

  return body;
}

export async function acknowledgeIncident(signal?: AbortSignal): Promise<IncidentAcknowledgement> {
  const response = await request(
    ACKNOWLEDGEMENT_PATH,
    withSignal(
      {
        body: JSON.stringify({ acknowledged: true }),
        headers: { "content-type": "application/json" },
        method: "POST",
      },
      signal,
    ),
  );
  const body = await readJson(response);

  if (!response.ok) {
    throw responseFailure(
      response.status,
      body,
      "Incident acknowledgement is unavailable.",
      "Incident acknowledgement is temporarily unavailable. Retry safely.",
    );
  }
  if (!isIncidentAcknowledgement(body)) {
    throw new IncidentServiceError(
      "unavailable",
      "Incident acknowledgement returned an unsupported response.",
    );
  }

  return body;
}

function request(path: string, init: RequestInit): Promise<Response> {
  return fetch(path, init);
}

function withSignal(init: RequestInit, signal: AbortSignal | undefined): RequestInit {
  return signal ? { ...init, signal } : init;
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return undefined;
  }
}

function responseFailure(
  status: number,
  body: unknown,
  fallback: string,
  retryableMessage: string,
): IncidentServiceError {
  if (status === 503 && isRetryableFailure(body)) {
    return new IncidentServiceError("retryable", retryableMessage);
  }
  return new IncidentServiceError("unavailable", fallback);
}

function isRetryableFailure(value: unknown): boolean {
  return (
    isRecord(value) &&
    value.scenario === "incident-triage" &&
    value.seedVersion === SEED_VERSION &&
    value.code === "UPSTREAM_UNAVAILABLE" &&
    value.retryable === true
  );
}

function isIncidentDetails(value: unknown): value is IncidentDetails {
  return (
    isRecord(value) &&
    value.scenario === "incident-triage" &&
    value.seedVersion === SEED_VERSION &&
    value.incidentId === TRANSIENT_INCIDENT_ID &&
    value.status === "ready" &&
    typeof value.summary === "string" &&
    value.summary.length > 0
  );
}

function isIncidentAcknowledgement(value: unknown): value is IncidentAcknowledgement {
  return (
    isRecord(value) &&
    value.scenario === "incident-triage" &&
    value.seedVersion === SEED_VERSION &&
    value.incidentId === TRANSIENT_INCIDENT_ID &&
    value.acknowledged === true &&
    value.acknowledgementId === "incident-ack-001"
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
