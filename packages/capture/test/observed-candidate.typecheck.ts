/** @aiPurpose Exercises D-024 through built public exports while retaining all canonical Open forms. */
import type * as Core from '@dancingai/feedback/history-model';
import type { HostValidity, ObservationBinding, ObservedCandidateOpenRequest, SourceAdapter, SourceOpenRequest, SourceResolution } from '@icomment/sources';
import { selectObservedCandidate } from '@icomment/sources';

declare const adapter: SourceAdapter<unknown>;
declare const target: Core.Target;
declare const revision: Core.Revision;
declare const resolution: Core.Resolution;
declare const selection: Core.CandidateSelection;
declare const observationBinding: ObservationBinding;
declare const validity: HostValidity;
declare const observation: SourceResolution;
const observed: ObservedCandidateOpenRequest = { intent: 'observed-candidate', target, originalRevision: revision, observation, selection: { observationId: observation.observationId, candidateKey: 'B' } };
adapter.open(observed);
const picked = selectObservedCandidate(observed);
if (picked.ok) { picked.value.candidate.locators; picked.value.revision.identity; }
adapter.open({ intent: 'historical', target, revision });
adapter.open({ intent: 'current-resource', target, revision });
adapter.open({ intent: 'candidate', target, revision, resolution, selection, observationBinding, validity });
// @ts-expect-error Canonical candidate still requires its complete application observation binding.
adapter.open({ intent: 'candidate', target, revision, resolution, selection, validity });
// @ts-expect-error The original canonical revision is mandatory for local navigation.
adapter.open({ intent: 'observed-candidate', target, observation, selection: observed.selection });
// @ts-expect-error A canonical CandidateSelection is not a local observation selection.
adapter.open({ intent: 'observed-candidate', target, originalRevision: revision, observation, selection });
// @ts-expect-error A complete observation is mandatory, not just a candidate key.
adapter.open({ intent: 'observed-candidate', target, originalRevision: revision, selection: observed.selection });
// @ts-expect-error Local revision keys are not canonical RevisionIds.
const canonicalId: Core.RevisionId = observed.observation.revisionFacts[0]!.revisionKey;
void canonicalId;
const request: SourceOpenRequest = observed;
if (request.intent === 'observed-candidate') request.originalRevision;
