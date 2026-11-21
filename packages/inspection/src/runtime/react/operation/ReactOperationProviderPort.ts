import {
  createReactComponentPublicContextPort,
  type ReactPublicContextRevision,
} from "./ReactComponentPublicContextPort.js";
import {
  createReactOperationDiscoveryPort,
  type ReactOperationBinding,
} from "./ReactOperationDiscoveryPort.js";
import { createReactOperationInvocationPort } from "./ReactOperationInvocationPort.js";
import type {
  ReactOperationLeaseState,
  ReactOperationPortSet,
  ReactOperationProviderOwner,
} from "./ReactOperationProviderContracts.js";

export type {
  ReactComponentPublicApi,
  ReactComponentPublicContext,
  ReactComponentPublicContextPort,
  ReactOperationCapabilityResolution,
  ReactOperationDiscoveryPort,
  ReactOperationDiscoveryPortSnapshot,
  ReactOperationExecutionBlock,
  ReactOperationExecutionOutcome,
  ReactOperationFailureOutcome,
  ReactOperationInvocationPort,
  ReactOperationInvocationValue,
  ReactOperationLeaseState,
  ReactOperationPortSet,
  ReactOperationProviderOwner,
  ReactOperationProviderResult,
  ReactPublicApiResolution,
} from "./ReactOperationProviderContracts.js";
export { COMPONENT_OPERATION_PROVIDER_CAPABILITY } from "./ReactOperationProviderContracts.js";
export {
  errorOperationProviderResult,
  unsupportedOperationProviderResult,
} from "./ReactOperationProviderResults.js";

/** Composes three operation slices over one binding/revision store and one release path. */
export function createReactOperationPortSet(
  owner: ReactOperationProviderOwner,
  lease: ReactOperationLeaseState,
): ReactOperationPortSet {
  const bindings = new Map<string, ReactOperationBinding>();
  const publicContextRevisions = new Map<string, ReactPublicContextRevision>();
  return {
    operationDiscovery: createReactOperationDiscoveryPort(owner, lease, bindings),
    invocation: createReactOperationInvocationPort(owner, lease, bindings),
    publicContext: createReactComponentPublicContextPort(owner, lease, publicContextRevisions),
    release() {
      bindings.clear();
      publicContextRevisions.clear();
    },
  };
}
