/** Reuse canonical handling under the same live actor, Feedback owner and admitted resource relations. */
import type {FeedbackServiceSpaceConfiguration} from '../binding.js';
import type {Feedback} from '@dancingai/feedback/node';
import type {FeedbackDecisionSelection, FeedbackHandlingInput, FeedbackDecisionInput} from '../contract.js';
import {FeedbackAdmissionError, recordAdmission} from '../admission.js';

export async function handlingService(space: FeedbackServiceSpaceConfiguration, serverId: string,
  selection: Pick<FeedbackDecisionSelection, 'feedback' | 'processing' | 'materials'>, authorize: () => Promise<void>, requestId?: string): Promise<{decisions: ReturnType<Feedback['decisionsWithAdmission']>; destination: string | undefined}> {
  const feedback = space.feedback;
  const admits = recordAdmission(space, serverId);
  await authorize();
  if (!await admits(selection.feedback) || selection.processing && !await admits(selection.processing)) throw new FeedbackAdmissionError(404, 'object-unavailable');
  const readers = new Set([selection.feedback, ...(selection.processing ? [selection.processing] : [])]);
  const resources = new Set<string>();
  for (const owner of readers) {
    const links = await feedback.resources(owner);
    if (!links.ok) throw new FeedbackAdmissionError(404, 'object-unavailable');
    for (const link of links.value.items) if (link.address) resources.add(link.address);
  }
  // Additional materials must already belong to the selected Feedback/processing record.
  if (selection.materials?.some(address => !resources.has(address))) throw new FeedbackAdmissionError(404, 'object-unavailable');
  const destination = requestId ? feedback.paths.place({directory: space.directory, name: 'handling-' + requestId}) : undefined;
  const decisions = feedback.decisionsWithAdmission(async operation => {
    await authorize();
    if (operation.kind === 'create') {
      if (operation.address !== destination) throw new Error('Handling destination changed');
    } else if (operation.kind === 'setStatus') {
      if (operation.address !== selection.feedback || !await recordAdmission(space, serverId)(operation.address)) throw new Error('Handling status target is not admitted');
    } else if (!readers.has(operation.address) && !resources.has(operation.address)) throw new Error('Handling read is not admitted');
  });
  return {decisions, destination};
}

export function handlingSelection(input: FeedbackHandlingInput | FeedbackDecisionInput) {
  return {feedback: input.basis.feedback.address, ...(input.basis.processing ? {processing: input.basis.processing.address} : {}), materials: input.basis.selectedMaterials};
}
