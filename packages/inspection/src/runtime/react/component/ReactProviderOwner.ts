import type { ReactProviderPortLeaseOwner } from "./ReactProviderPortLease.js";

/** Composes producer callbacks into the single provider-owner port. */
export function createReactProviderOwner(
  dependencies: ReactProviderPortLeaseOwner,
): ReactProviderPortLeaseOwner {
  return { ...dependencies };
}
