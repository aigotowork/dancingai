import type {
  ReactComponentPublicContextPort,
  ReactOperationLeaseState,
  ReactOperationProviderOwner,
} from "./ReactOperationProviderContracts.js";
import {
  abortedResult,
  deniedResult,
  errorResult,
  lifecycleResult,
  notFoundResult,
  okResult,
  requestInvalidation,
  staleResult,
} from "./ReactOperationProviderResults.js";
import {
  cloneComponent,
  sameComponentIdentity,
  validateContext,
} from "./ReactOperationProviderValidation.js";

const MAX_PUBLIC_APIS = 8;

export interface ReactPublicContextRevision {
  readonly identityToken: string;
  readonly mountedRevision: number;
  readonly revision: number;
}

export function createReactComponentPublicContextPort(
  owner: ReactOperationProviderOwner,
  lease: ReactOperationLeaseState,
  revisions: Map<string, ReactPublicContextRevision>,
): ReactComponentPublicContextPort {
  return {
    resolve(context) {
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
      const resolved = owner.resolvePublicApis(component);
      const invalid = requestInvalidation(
        owner,
        lease,
        validated.signal,
        producerEpoch,
        mountedRevision,
      );
      if (invalid !== undefined) return invalid;
      if (resolved.status !== "found") return resolved;
      if (resolved.publicApis.length > MAX_PUBLIC_APIS) {
        return errorResult("invalid-driver-result");
      }
      const publicApis = resolved.publicApis.map((api) => ({ ...api }));
      const contextRevision = publicContextRevisionFor(
        revisions,
        component.id,
        mountedRevision,
        resolved.identityToken,
      );
      return okResult(
        {
          component: cloneComponent(component),
          lifecycle: { revision: contextRevision, state: "mounted" },
          publicApis,
          signal: validated.signal,
        },
        producerEpoch,
        mountedRevision,
      );
    },
  };
}

function publicContextRevisionFor(
  revisions: Map<string, ReactPublicContextRevision>,
  componentId: string,
  mountedRevision: number,
  identityToken: string,
): number {
  const previous = revisions.get(componentId);
  if (previous?.identityToken === identityToken && previous.mountedRevision === mountedRevision) {
    return previous.revision;
  }
  const next = Math.min(
    Number.MAX_SAFE_INTEGER,
    Math.max(mountedRevision, (previous?.revision ?? -1) + 1),
  );
  revisions.set(componentId, { identityToken, mountedRevision, revision: next });
  return next;
}
