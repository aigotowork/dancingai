/** @aiPurpose Record explicit handling with retained basis, then attempt its independent status change once. */
import {currentBasisConflict, currentDocumentFingerprint, currentRecordLocation, isFeedbackAddress} from '../../model/model/index.js';
import type {CurrentDocument, CurrentFailure} from '../../model/model/index.js';
import {currentDecisionActions, isCurrentDecisionBasis, readCurrentHandling} from '../../model/model/decisions/index.js';
import type {CurrentHandling} from '../../model/model/decisions/index.js';
import type {CurrentDecisionDependencies, CurrentDecisionInput, CurrentDecisionResult, CurrentDecisionStep, CurrentFeedbackDecisions} from './contracts.js';
import {decisionBasis, failure} from './basis.js';

/** @aiPurpose Compose processing and human verification over existing current ports. @aiUsage Hosts serialize complete calls and retain outcomes; no resources, actor registry, retries or historical receipt store are created. */
export function composeCurrentFeedbackDecisions(deps: CurrentDecisionDependencies): CurrentFeedbackDecisions {
  const basis = decisionBasis(deps);
  const validateDestination = deps.validateDestination ?? ((address: string) => !currentRecordLocation(address).field.length && /\.(?:md|markdown|yaml|yml)$/i.test(address));
  async function execute(supplied: CurrentDecisionInput, action: 'report' | 'confirm' | 'reopen'): Promise<CurrentDecisionResult> {
    const steps: CurrentDecisionStep[] = [];
    const failed = (error: CurrentFailure): CurrentDecisionResult => ({ok: false, error, effect: steps.some(step => step.effect === 'unknown') ? 'unknown' : steps.some(step => step.effect === 'saved') ? 'partial' : 'none', steps});
    let active: CurrentDecisionStep | undefined;
    try {
      const input = structuredClone(supplied);
      if (!isFeedbackAddress(input.address) || !validateDestination(input.address) ||
        typeof input.author !== 'string' || !/\S/.test(input.author) || typeof input.explanation !== 'string' || !isCurrentDecisionBasis(input.basis)) return failed(failure('Expected an admitted destination, author, explanation and exact reviewed basis.'));
      const original = input.basis.feedback, status = original.metadata.status;
      steps.push({kind: 'record', address: input.address, effect: 'not_attempted'}, {kind: 'status', address: original.address, effect: 'not_attempted'});
      if (typeof status !== 'string' || !currentDecisionActions(status).includes(action)) return failed(failure('This action is not supported for the original status; custom values remain unchanged.', original.address));
      if (action === 'report' && input.basis.processing || action === 'confirm' && !input.basis.processing || action !== 'report' && !/\S/.test(input.explanation)) return failed(failure('Report needs no prior processing selection; confirm needs its explicit processing basis; human decisions need an explanation.'));
      if (input.address === original.address || input.address === input.basis.processing?.address || input.basis.materials.some(item => item.address === input.address)) return failed(failure('A handling destination cannot replace its basis.', input.address));
      const handling: CurrentHandling = {schema: 'feedback-handling/1', basis: input.basis, ...(action === 'report' ? {kind: 'processing', statusIntent: 'addressed'} as const
        : action === 'confirm' ? {kind: 'verification', choice: 'confirm', statusIntent: 'resolved'} as const : {kind: 'verification', choice: 'reopen', statusIntent: 'open'} as const)};
      const document: CurrentDocument = {address: input.address, metadata: {schema: 'feedback-response', reply_to: original.address, thread: original.address,
        author: input.author, created_at: deps.now?.() ?? new Date().toISOString(), outputs: input.basis.selectedMaterials, handling}, content: input.explanation};
      const checked = readCurrentHandling(document);
      if (checked.kind !== 'handling') return failed(failure('The resulting handling record is invalid or too large.', input.address));
      const expected = await currentDocumentFingerprint(original);
      const fresh = await basis.compare(input.basis);
      if (!fresh.ok) return failed(fresh.error);
      if (!fresh.value.unchanged) return failed(currentBasisConflict(original.address));
      active = steps[0]!;
      const created = await deps.writer.create(document);
      active.effect = created.ok ? 'saved' : created.effect;
      if (!created.ok) {active.error = created.error; return failed(created.error);}
      active = undefined;
      // Creation does not update the Annotation or reserve an ordinary reply sequence.
      const stillCurrent = await basis.compare(input.basis);
      if (!stillCurrent.ok || !stillCurrent.value.unchanged) return failed(stillCurrent.ok ? currentBasisConflict(original.address) : stillCurrent.error);
      active = steps[1]!;
      const changed = await deps.setStatus(original.address, handling.statusIntent, expected);
      active.effect = changed.ok ? 'saved' : changed.effect;
      if (!changed.ok) {active.error = changed.error; return failed(changed.error);}
      return {ok: true, value: {record: checked.record}, steps};
    } catch (error) {
      const problem = failure(String(error), active?.address, 'io_error');
      if (active) {active.effect = 'unknown'; active.error = problem;}
      return failed(problem);
    }
  }
  return {
    observe: basis.observe, compare: basis.compare,
    async read(address) {const value = await basis.read(address); return value.ok ? {ok: true, value: readCurrentHandling(value.value)} : value;},
    report: input => execute(input, 'report'),
    decide: input => input.choice === 'confirm' || input.choice === 'reopen' ? execute(input, input.choice)
      : Promise.resolve({ok: false, error: failure('Expected an explicit confirm or reopen choice.'), effect: 'none', steps: []}),
  };
}
