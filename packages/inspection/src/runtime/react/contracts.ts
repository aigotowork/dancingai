export type ReactRuntimeCapability =
  | "component-association"
  | "component-indexing"
  | "hook-runtime-reading"
  | "controlled-prop-analysis"
  | "operation-discovery";

export type ReactRuntimeUnsupportedReason =
  | "driver-not-configured"
  | "unsupported-react-version"
  | "unsupported-fiber-layout"
  | "capability-disabled";

export type ReactRuntimeUnavailableReason = "component-not-found" | "fiber-not-found" | "unmounted";

export type ReactRuntimeFailureReason =
  | "driver-failure"
  | "invalid-driver-result"
  | "definition-not-found"
  | "definition-generation-mismatch"
  | "refresh-invalidated";

export interface SupportedReactCapability {
  capability: ReactRuntimeCapability;
  status: "supported";
  implementation: string;
  reactVersions?: readonly string[];
}

export interface UnsupportedReactCapability {
  capability: ReactRuntimeCapability;
  status: "unsupported";
  reason: ReactRuntimeUnsupportedReason;
  detail?: string;
}

export type ReactCapabilitySupport = SupportedReactCapability | UnsupportedReactCapability;

export type ReactInspectionResult<T> =
  | {
      capability: ReactRuntimeCapability;
      status: "ok";
      value: T;
    }
  | UnsupportedReactCapability
  | {
      capability: ReactRuntimeCapability;
      status: "unavailable";
      reason: ReactRuntimeUnavailableReason;
      detail?: string;
    }
  | {
      capability: ReactRuntimeCapability;
      status: "error";
      reason: ReactRuntimeFailureReason;
      detail?: string;
    };

export function unsupportedReactCapability(
  capability: ReactRuntimeCapability,
  reason: ReactRuntimeUnsupportedReason,
  detail?: string,
): UnsupportedReactCapability {
  return {
    capability,
    status: "unsupported",
    reason,
    ...(detail === undefined ? {} : { detail }),
  };
}

function isInspectionResult(value: unknown): value is ReactInspectionResult<unknown> {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as { capability?: unknown; reason?: unknown; status?: unknown };
  if (typeof candidate.capability !== "string") return false;

  switch (candidate.status) {
    case "ok":
      return Object.hasOwn(value, "value");
    case "unsupported":
      return [
        "driver-not-configured",
        "unsupported-react-version",
        "unsupported-fiber-layout",
        "capability-disabled",
      ].includes(String(candidate.reason));
    case "unavailable":
      return ["component-not-found", "fiber-not-found", "unmounted"].includes(
        String(candidate.reason),
      );
    case "error":
      return [
        "driver-failure",
        "invalid-driver-result",
        "definition-not-found",
        "definition-generation-mismatch",
        "refresh-invalidated",
      ].includes(String(candidate.reason));
    default:
      return false;
  }
}

export function executeReactDriver<T>(
  capability: ReactCapabilitySupport,
  operation: () => ReactInspectionResult<T>,
): ReactInspectionResult<T> {
  if (capability.status === "unsupported") return capability;

  try {
    const result = operation();
    if (!isInspectionResult(result) || result.capability !== capability.capability) {
      return {
        capability: capability.capability,
        status: "error",
        reason: "invalid-driver-result",
      };
    }
    return result as ReactInspectionResult<T>;
  } catch {
    return {
      capability: capability.capability,
      status: "error",
      reason: "driver-failure",
    };
  }
}
