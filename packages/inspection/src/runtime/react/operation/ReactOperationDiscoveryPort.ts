import type { ComponentOperation } from "@dancingai/inspection-contracts/values";
import type {
  ReactOperationDiscoveryPort,
  ReactOperationLeaseState,
  ReactOperationProviderOwner,
} from "./ReactOperationProviderContracts.js";
import {
  abortedResult,
  deniedResult,
  errorResult,
  lifecycleResult,
  mapDiscovery,
  notFoundResult,
  okResult,
  requestInvalidation,
  staleResult,
} from "./ReactOperationProviderResults.js";
import {
  cloneOperation,
  sameComponentIdentity,
  validateContext,
} from "./ReactOperationProviderValidation.js";

export interface ReactOperationBinding {
  readonly componentId: string;
  readonly componentRevision: number;
  readonly registryGeneration: number;
  readonly producerEpoch: number;
  readonly mountedRevision: number;
  readonly operations: readonly ComponentOperation[];
  readonly capabilityTokens: ReadonlyMap<string, string>;
  coreDiscoveryRevision?: string;
}

export function createReactOperationDiscoveryPort(
  owner: ReactOperationProviderOwner,
  lease: ReactOperationLeaseState,
  bindings: Map<string, ReactOperationBinding>,
): ReactOperationDiscoveryPort {
  return {
    discover(context) {
      const lifecycle = lifecycleResult(owner, lease);
      if (lifecycle !== undefined) return lifecycle;
      const validated = validateContext(context);
      if (validated === undefined) return deniedResult("invalid-request");
      if (validated.signal.aborted) return abortedResult();

      const producerEpoch = owner.getEpoch();
      const mountedRevision = owner.getMountedRevision();
      const component = owner.getComponent(validated.component.id);
      if (component === undefined) return notFoundResult("component-not-found");
      if (!sameComponentIdentity(component, validated.component)) {
        return staleResult("core-context-stale");
      }

      const discovered = owner.discoverOperations(component);
      const invalid = requestInvalidation(
        owner,
        lease,
        validated.signal,
        producerEpoch,
        mountedRevision,
      );
      if (invalid !== undefined) return invalid;
      const mapped = mapDiscovery(discovered);
      if (mapped.status !== "ok") return mapped;

      const operations = mapped.value.operations.map(cloneOperation);
      const capabilities = owner.resolveOperationCapabilities(component, operations);
      if (capabilities.status !== "found") return capabilities;
      const capabilityTokens = new Map(
        capabilities.tokens.map(({ operationId, token }) => [operationId, token]),
      );
      if (
        capabilityTokens.size !== operations.length ||
        operations.some((operation) => !capabilityTokens.has(operation.id))
      ) {
        return errorResult("invalid-driver-result");
      }
      bindings.set(component.id, {
        componentId: component.id,
        componentRevision: validated.componentRevision,
        registryGeneration: validated.registryGeneration,
        producerEpoch,
        mountedRevision,
        operations,
        capabilityTokens,
      });
      return okResult(
        {
          operations: operations.map(cloneOperation),
          diagnostics: mapped.value.diagnostics.map((diagnostic) => ({ ...diagnostic })),
        },
        producerEpoch,
        mountedRevision,
      );
    },
  };
}
