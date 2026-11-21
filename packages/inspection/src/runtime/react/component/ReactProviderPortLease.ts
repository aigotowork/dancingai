import {
  createReactOperationPortSet,
  type ReactComponentPublicContextPort,
  type ReactOperationDiscoveryPort,
  type ReactOperationInvocationPort,
  type ReactOperationProviderOwner,
} from "../operation/ReactOperationProviderPort.js";
import {
  createReactHookStatePort,
  type ReactHookStatePort,
  type ReactHookStateProviderOwner,
} from "../state/ReactHookStateProviderPort.js";
import {
  createReactAssociationLease,
  type ReactAssociationLeaseOwner,
  type ReactAssociationPort,
} from "./ReactAssociationPort.js";

export interface ReactProviderPortLease {
  readonly association: ReactAssociationPort;
  readonly hookState: ReactHookStatePort;
  readonly operationDiscovery: ReactOperationDiscoveryPort;
  readonly invocation: ReactOperationInvocationPort;
  readonly publicContext: ReactComponentPublicContextPort;
  release(): void;
}

export interface ReactProviderPortLeaseOwner
  extends ReactAssociationLeaseOwner,
    ReactOperationProviderOwner,
    ReactHookStateProviderOwner {}

/** Creates the producer's single lazy lease and shares one terminal release state. */
export function createReactProviderPortLease(
  owner: ReactProviderPortLeaseOwner,
): ReactProviderPortLease {
  let released = false;
  const associationLease = createReactAssociationLease(owner);
  const hookState = createReactHookStatePort(owner, {
    isReleased: () => released,
  });
  const operationPorts = createReactOperationPortSet(owner, {
    isReleased: () => released,
  });

  return {
    association: associationLease.association,
    hookState,
    operationDiscovery: operationPorts.operationDiscovery,
    invocation: operationPorts.invocation,
    publicContext: operationPorts.publicContext,
    release() {
      if (released) return;
      released = true;
      operationPorts.release();
      associationLease.release();
    },
  };
}
