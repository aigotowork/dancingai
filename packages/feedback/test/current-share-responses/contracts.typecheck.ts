/** @aiPurpose Verify public-only consumer composition of fixed reply parsing, preview and explicit import. */
import {createCurrentShareResponses, decodeShareResponses, readCurrentShareResponse, type ShareResponsesInput} from '@dancingai/feedback/sharing/responses';
import {parseShareResponses, type CurrentShareResponseBasis} from '@dancingai/feedback/model/sharing/responses';
import type {FileFeedback} from '@dancingai/feedback/node';
import type {FixedFeedbackShareReader} from '@dancingai/feedback/model/sharing';

/** @aiPurpose Compile one CLI-style consumer against official declarations. @aiUsage This checks contracts only; runtime evidence uses independent temporary files. */
export async function consume(feedback: FileFeedback, fixed: FixedFeedbackShareReader, text: string) {
  const response = parseShareResponses(decodeShareResponses(text));
  const service = createCurrentShareResponses({source: feedback.workspace.root, current: feedback.shareResponses, fixed});
  const input: ShareResponsesInput = {share: 'shares/round.json', response, author: 'User', destinations: ['replies/first.yaml']};
  const preview = await service.preview(input);
  if (!preview.ok) return preview;
  const basis: CurrentShareResponseBasis | undefined = preview.value.entries[0]?.basis;
  if (!basis) return;
  const imported = await service.import({...input, expectedVersion: preview.value.version});
  for (const step of imported.steps) if (step.effect === 'saved') {
    const result = await feedback.shareResponses.readTarget(step.address);
    if (result.ok) readCurrentShareResponse(result.value);
  }
  return imported;
}
