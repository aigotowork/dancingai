import type { ReactInspectionResult } from "../contracts.js";
import type { ReactOperationDiscoverySnapshot } from "./ReactOperationDiscovery.js";
import {
  COMPONENT_OPERATION_PROVIDER_CAPABILITY,
  type ReactOperationDiscoveryPortSnapshot,
  type ReactOperationExecutionBlock,
  type ReactOperationLeaseState,
  type ReactOperationProviderOwner,
  type ReactOperationProviderResult,
} from "./ReactOperationProviderContracts.js";
import { cloneOperation } from "./ReactOperationProviderValidation.js";

export function mapDiscovery(
  result: ReactInspectionResult<ReactOperationDiscoverySnapshot>,
): ReactOperationProviderResult<ReactOperationDiscoveryPortSnapshot> {
  if (result.status === "ok") {
    return okResult(
      {
        operations: result.value.operations.map(cloneOperation),
        diagnostics: result.value.diagnostics.map((diagnostic) => ({ ...diagnostic })),
      },
      0,
      0,
    );
  }
  if (result.status === "unavailable") {
    if (result.reason === "unmounted") return unmountedResult();
    return notFoundResult(
      result.reason === "fiber-not-found" ? "fiber-not-found" : "component-not-found",
    );
  }
  if (result.status === "unsupported") {
    if (
      result.reason === "unsupported-react-version" ||
      result.reason === "unsupported-fiber-layout" ||
      result.reason === "capability-disabled"
    ) {
      return unsupportedResult(result.reason, result.detail);
    }
    return unsupportedResult("capability-disabled", result.detail);
  }
  return errorResult(
    result.reason === "invalid-driver-result" ? "invalid-driver-result" : "driver-failure",
  );
}

export function requestInvalidation(
  owner: ReactOperationProviderOwner,
  lease: ReactOperationLeaseState,
  signal: AbortSignal,
  producerEpoch: number,
  mountedRevision: number,
): ReactOperationExecutionBlock | undefined {
  const lifecycle = lifecycleResult(owner, lease);
  if (lifecycle?.status === "released" || lifecycle?.status === "disposed") return lifecycle;
  if (signal.aborted) return abortedResult();
  if (owner.getEpoch() !== producerEpoch) return staleResult("producer-invalidated");
  if (owner.getMountedRevision() !== mountedRevision) {
    return staleResult("mounted-revision-changed");
  }
  return undefined;
}

export function lifecycleResult(
  owner: ReactOperationProviderOwner,
  lease: ReactOperationLeaseState,
): ReactOperationExecutionBlock | undefined {
  if (lease.isReleased()) return releasedResult();
  if (owner.isDisposed()) return disposedResult();
  return undefined;
}

export function okResult<T>(
  value: T,
  producerEpoch: number,
  mountedRevision: number,
): ReactOperationProviderResult<T> {
  return {
    capability: COMPONENT_OPERATION_PROVIDER_CAPABILITY,
    status: "ok",
    value,
    producerEpoch,
    mountedRevision,
  };
}

export function notFoundResult(
  reason: "component-not-found" | "fiber-not-found",
): ReactOperationProviderResult<never> {
  return { capability: COMPONENT_OPERATION_PROVIDER_CAPABILITY, status: "not-found", reason };
}

export function unmountedResult(): ReactOperationProviderResult<never> {
  return {
    capability: COMPONENT_OPERATION_PROVIDER_CAPABILITY,
    status: "unmounted",
    reason: "component-unmounted",
  };
}

export function unsupportedOperationProviderResult(
  reason: Extract<
    ReactOperationProviderResult<never>,
    { readonly status: "unsupported" }
  >["reason"],
  detail?: string,
): ReactOperationProviderResult<never> {
  return unsupportedResult(reason, detail);
}

export function unsupportedResult(
  reason: Extract<
    ReactOperationProviderResult<never>,
    { readonly status: "unsupported" }
  >["reason"],
  detail?: string,
): ReactOperationProviderResult<never> {
  return {
    capability: COMPONENT_OPERATION_PROVIDER_CAPABILITY,
    status: "unsupported",
    reason,
    ...(detail === undefined ? {} : { detail }),
  };
}

export function staleResult(
  reason: Extract<ReactOperationProviderResult<never>, { readonly status: "stale" }>["reason"],
): ReactOperationExecutionBlock {
  return { capability: COMPONENT_OPERATION_PROVIDER_CAPABILITY, status: "stale", reason };
}

export function deniedResult(
  reason: Extract<ReactOperationProviderResult<never>, { readonly status: "denied" }>["reason"],
): ReactOperationProviderResult<never> {
  return { capability: COMPONENT_OPERATION_PROVIDER_CAPABILITY, status: "denied", reason };
}

export function abortedResult(): ReactOperationExecutionBlock {
  return {
    capability: COMPONENT_OPERATION_PROVIDER_CAPABILITY,
    status: "aborted",
    reason: "request-aborted",
  };
}

function releasedResult(): ReactOperationExecutionBlock {
  return {
    capability: COMPONENT_OPERATION_PROVIDER_CAPABILITY,
    status: "released",
    reason: "lease-released",
  };
}

function disposedResult(): ReactOperationExecutionBlock {
  return {
    capability: COMPONENT_OPERATION_PROVIDER_CAPABILITY,
    status: "disposed",
    reason: "producer-disposed",
  };
}

export function errorOperationProviderResult(
  reason: "driver-failure" | "execution-failed" | "invalid-driver-result",
): ReactOperationProviderResult<never> {
  return errorResult(reason);
}

export function errorResult(
  reason: "driver-failure" | "execution-failed" | "invalid-driver-result",
): ReactOperationProviderResult<never> {
  return { capability: COMPONENT_OPERATION_PROVIDER_CAPABILITY, status: "error", reason };
}
