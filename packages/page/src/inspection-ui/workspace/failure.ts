import {
  DevtoolsTransportError,
  type DevtoolsTransportFailure,
} from "@dancingai/api/inspection/transport";
import type { DevtoolsFailure } from "./model.js";

export function normalizeApplicationFailure(error: unknown): DevtoolsFailure {
  if (error instanceof DevtoolsTransportError) {
    const source =
      error.provenance === "remote-protocol"
        ? "protocol"
        : error.provenance === "request-validation"
          ? "validation"
          : "transport";
    return { code: error.code, message: error.message, source };
  }
  if (isDevtoolsFailure(error)) return error;
  return {
    code: "TRANSPORT_ERROR",
    message: error instanceof Error ? error.message : "Unknown transport failure",
    source: "transport",
  };
}

export function connectionApplicationFailure(failure: DevtoolsTransportFailure): DevtoolsFailure {
  return normalizeApplicationFailure(new DevtoolsTransportError(failure));
}

export function applicationValidationError(message: string): DevtoolsFailure {
  return { code: "INVALID_RESPONSE", message, source: "validation" };
}

function isDevtoolsFailure(value: unknown): value is DevtoolsFailure {
  return (
    typeof value === "object" &&
    value !== null &&
    "code" in value &&
    typeof value.code === "string" &&
    "message" in value &&
    typeof value.message === "string" &&
    "source" in value &&
    (value.source === "transport" || value.source === "protocol" || value.source === "validation")
  );
}
