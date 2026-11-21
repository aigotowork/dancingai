/** Portable current-work projection; selection and traversal stay with Feedback. */
import type {FeedbackActor, FeedbackServiceSpaceConfiguration} from './provider.js';
import {FeedbackAdmissionError} from './provider.js';
import {recordAdmission} from './admission.js';
import {observationGrant} from './observation-access.js';
import {portableObservationInputSchema, portableObservationResultSchema} from './observation-contract.js';
import type {PortableObservationInput, PortableObservationResult} from './observation-contract.js';
export {portableObservationInputSchema, portableObservationResultSchema, portableObservationProcedure} from './observation-contract.js';
export type {PortableObservationInput, PortableObservationResult} from './observation-contract.js';

/** No private source access or consumer checkpoint. Authorization is checked before/after the finite source read and per candidate. */
export async function observePortableCurrent(options: {
  serverId: string; space: FeedbackServiceSpaceConfiguration; actor: FeedbackActor;
  input: PortableObservationInput; signal?: AbortSignal | undefined; authorize(): Promise<void>;
}): Promise<PortableObservationResult> {
  const {serverId, space, actor, signal} = options;
  const {spaceId, ...input} = portableObservationInputSchema.parse(options.input);
  if (spaceId !== space.id) throw new TypeError('Observation space changed');
  const grant = observationGrant(actor, spaceId);
  if (!grant) throw new FeedbackAdmissionError(403, 'observation-population-not-admitted');
  const scope = JSON.stringify([serverId, space.id, actor.id, grant.generation]);
  const admits = recordAdmission(space, serverId);
  signal?.throwIfAborted(); await options.authorize(); signal?.throwIfAborted();
  const result = await space.feedback.observeCurrent(input, {...(signal ? {signal} : {}), scope, admit: async address => {
    signal?.throwIfAborted(); await options.authorize(); signal?.throwIfAborted(); return admits(address);
  }});
  await options.authorize();
  return portableObservationResultSchema.parse({serverId, spaceId, ...result});
}
