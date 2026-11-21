import type { ReactOperationBinding } from "./ReactOperationDiscoveryPort.js";
import type {
  ReactOperationExecutionBlock,
  ReactOperationInvocationPort,
  ReactOperationLeaseState,
  ReactOperationProviderOwner,
} from "./ReactOperationProviderContracts.js";
import {
  abortedResult,
  deniedResult,
  lifecycleResult,
  mapDiscovery,
  notFoundResult,
  okResult,
  staleResult,
} from "./ReactOperationProviderResults.js";
import {
  cloneOperation,
  sameComponentIdentity,
  sameOperation,
  validateArgs,
  validateContext,
  validateInvocation,
} from "./ReactOperationProviderValidation.js";

export function createReactOperationInvocationPort(
  owner: ReactOperationProviderOwner,
  lease: ReactOperationLeaseState,
  bindings: Map<string, ReactOperationBinding>,
): ReactOperationInvocationPort {
  return {
    async invoke(input, context) {
      const lifecycle = lifecycleResult(owner, lease);
      if (lifecycle !== undefined) return lifecycle;
      const validatedContext = validateContext(context);
      const validatedInvocation = validateInvocation(input);
      if (validatedContext === undefined || validatedInvocation === undefined) {
        return deniedResult("invalid-request");
      }
      if (validatedContext.signal.aborted) return abortedResult();
      if (validatedInvocation.componentId !== validatedContext.component.id) {
        return deniedResult("invalid-request");
      }

      const binding = bindings.get(validatedInvocation.componentId);
      if (binding === undefined) return deniedResult("operation-not-discovered");
      if (
        binding.componentRevision !== validatedContext.componentRevision ||
        binding.registryGeneration !== validatedContext.registryGeneration
      ) {
        return staleResult("core-context-stale");
      }
      if (owner.getEpoch() !== binding.producerEpoch) {
        return staleResult("producer-invalidated");
      }
      if (owner.getMountedRevision() !== binding.mountedRevision) {
        return staleResult("mounted-revision-changed");
      }
      if (
        binding.coreDiscoveryRevision !== undefined &&
        binding.coreDiscoveryRevision !== validatedInvocation.discoveryRevision
      ) {
        return staleResult("discovery-revision-stale");
      }

      const discoveredOperation = binding.operations.find(
        (operation) => operation.id === validatedInvocation.operation.id,
      );
      if (discoveredOperation === undefined) return deniedResult("operation-not-discovered");
      if (discoveredOperation.source !== validatedInvocation.operation.source) {
        return deniedResult("operation-source-mismatch");
      }
      if (!sameOperation(discoveredOperation, validatedInvocation.operation)) {
        return staleResult("operation-changed");
      }

      const args = validateArgs(validatedInvocation.args, discoveredOperation);
      if (args === undefined) return deniedResult("invalid-arguments");
      const component = owner.getComponent(binding.componentId);
      if (component === undefined) return notFoundResult("component-not-found");
      if (!sameComponentIdentity(component, validatedContext.component)) {
        return staleResult("core-context-stale");
      }

      const freshMapped = mapDiscovery(owner.discoverOperations(component));
      if (freshMapped.status !== "ok") return freshMapped;
      const freshOperation = freshMapped.value.operations.find(
        (operation) => operation.id === discoveredOperation.id,
      );
      if (freshOperation === undefined || !sameOperation(freshOperation, discoveredOperation)) {
        return staleResult("operation-changed");
      }
      const freshCapabilities = owner.resolveOperationCapabilities(component, [freshOperation]);
      if (freshCapabilities.status !== "found") return freshCapabilities;
      const expectedCapabilityToken = binding.capabilityTokens.get(discoveredOperation.id);
      const freshCapabilityToken = freshCapabilities.tokens.find(
        ({ operationId }) => operationId === discoveredOperation.id,
      )?.token;
      if (
        expectedCapabilityToken === undefined ||
        freshCapabilityToken === undefined ||
        expectedCapabilityToken !== freshCapabilityToken
      ) {
        return staleResult("mounted-revision-changed");
      }

      const authorize = (): ReactOperationExecutionBlock | undefined => {
        const currentLifecycle = lifecycleResult(owner, lease);
        if (currentLifecycle?.status === "released" || currentLifecycle?.status === "disposed") {
          return currentLifecycle;
        }
        if (validatedContext.signal.aborted) return abortedResult();
        if (bindings.get(binding.componentId) !== binding) {
          return staleResult("discovery-revision-stale");
        }
        if (owner.getEpoch() !== binding.producerEpoch) {
          return staleResult("producer-invalidated");
        }
        if (owner.getMountedRevision() !== binding.mountedRevision) {
          return staleResult("mounted-revision-changed");
        }
        if (
          binding.coreDiscoveryRevision !== undefined &&
          binding.coreDiscoveryRevision !== validatedInvocation.discoveryRevision
        ) {
          return staleResult("discovery-revision-stale");
        }
        return undefined;
      };

      const blocked = authorize();
      if (blocked !== undefined) return blocked;
      binding.coreDiscoveryRevision ??= validatedInvocation.discoveryRevision;
      const executed = await owner.executeOperation({
        component,
        operation: cloneOperation(discoveredOperation),
        args,
        expectedCapabilityToken,
        signal: validatedContext.signal,
        authorize,
      });
      if (executed.status !== "succeeded") return executed;
      return okResult({ value: executed.value }, binding.producerEpoch, binding.mountedRevision);
    },
  };
}
