/** @aiPurpose Admit disclosure of one actual Feedback owner's complete observation population. */
export type FeedbackObservationGrant = {
  /** Includes all source records and non-record evidence, positions, counts and source errors. */
  population: 'owner';
  /** Non-secret effective-authority identity; change it when that disclosure permission changes. */
  generation: string;
};
export type FeedbackObservationAuthority = {
  capabilities?: {observeCurrent?: boolean};
  observationGrants?: Readonly<Record<string, FeedbackObservationGrant>>;
};
/** @aiPurpose Fail closed independently of selection, per-record admission or ordinary space read permission. */
export function observationGrant(actor: FeedbackObservationAuthority, spaceId: string): FeedbackObservationGrant | undefined {
  if (actor.capabilities?.observeCurrent === false || !actor.observationGrants || !Object.hasOwn(actor.observationGrants, spaceId)) return undefined;
  const grant = actor.observationGrants[spaceId];
  if (!grant || grant.population !== 'owner' || typeof grant.generation !== 'string' || !grant.generation.trim() ||
      new TextEncoder().encode(grant.generation).byteLength > 128) return undefined;
  return {population: 'owner', generation: grant.generation};
}
