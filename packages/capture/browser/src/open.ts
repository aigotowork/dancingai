/** @aiPurpose Validates observed and canonical candidate requests against Browser-held immutable observations before any focus or highlight. */
import { canonicalJson, parseContract, selectResolutionCandidate } from '@dancingai/feedback/history-model';
import type { JsonValue, Revision, Target } from '@dancingai/feedback/history-model';
import { selectObservedCandidate } from '../../src/index.js';
import type { SourceOpenRequest, SourceOpenOutcome, SourceResolution, SourceResult } from '../../src/index.js';
import type { BrowserHistory } from './history.js';

/** @aiPurpose Retains immutable facts independently from expirable host handles. @aiUsage Only the owning Browser resolver creates these records; expired records have no live DOM handles. */
export type BrowserRetainedObservation = {
  readonly observation: SourceResolution;
  readonly target: Target;
  readonly originalRevision: Revision;
  readonly isCurrent: () => boolean;
  readonly land: (key: string) => boolean;
  readonly release: () => void;
};

/** @aiPurpose Supplies the minimum Browser-owned authority needed by read-only opening. @aiUsage URLs and caller-shaped observations cannot substitute for this retained host state. */
export type BrowserOpenHost = {
  readonly get: (id: string) => BrowserRetainedObservation | undefined;
  readonly associated: (target: Target, revision: Revision) => boolean;
  readonly sourceId: () => string | undefined;
  readonly current: () => boolean;
  readonly history?: BrowserHistory;
  readonly presentHistory?: () => SourceOpenOutcome;
};

const same = (a: unknown, b: unknown) => canonicalJson(a as JsonValue) === canonicalJson(b as JsonValue);
const invalid = (message: string): SourceResult<SourceOpenOutcome> => ({ ok: false, error: { code: 'invalid-input', message } });
const expired = (): SourceResult<SourceOpenOutcome> => ({ ok: true, value: { status: 'selection-expired', representation: 'current', targetLocated: false, description: 'The retained observation expired. Resolve again and choose explicitly; no replacement was opened.' } });

/** @aiPurpose Opens only a selected retained landing after public structural validation and independent host checks. @aiUsage This performs no click, submission, revision registration or persistent target update. */
export function openBrowserRequest(request: SourceOpenRequest, host: BrowserOpenHost): SourceResult<SourceOpenOutcome> {
  try {
    if (request.signal?.aborted) return { ok: false, error: { code: 'cancelled', message: 'Opening was cancelled.' } };
    let retained: BrowserRetainedObservation | undefined, key: string;
    if (request.intent === 'observed-candidate') {
      const selected = selectObservedCandidate(request);
      if (!selected.ok) return selected;
      retained = host.get(request.observation.observationId);
      if (!retained || !same(retained.observation, request.observation) || !same(retained.target, request.target) || !same(retained.originalRevision, request.originalRevision)) return invalid('The original immutable observation and target/revision are not held by this Browser host.');
      key = selected.value.candidate.candidateKey;
    } else if (request.intent === 'candidate') {
      const selected = selectResolutionCandidate({ resolution: request.resolution, selection: request.selection, target: request.target, observedRevision: request.revision });
      if (!selected.ok) return invalid(selected.error.message);
      const binding = request.observationBinding;
      retained = host.get(binding.observationId);
      if (!retained || !same(request.target, retained.target) || !same(request.validity, retained.observation.validity)) return invalid('Canonical request has no matching retained Browser observation.');
      const observed = retained.observation, resolution = request.resolution;
      if (binding.resolutionId !== resolution.resolutionId || resolution.status !== observed.status || resolution.resolvedAt !== observed.observedAt || resolution.resolverSourceId !== retained.originalRevision.sourceId) return invalid('Canonical resolution differs from its complete observation binding.');
      const revisions = binding.revisionBindings, candidates = binding.candidateBindings;
      if (revisions.length !== observed.revisionFacts.length || candidates.length !== observed.candidateFacts.length || resolution.candidates.length !== candidates.length ||
          new Set(revisions.map(item => item.revisionKey)).size !== revisions.length || new Set(revisions.map(item => item.revisionId)).size !== revisions.length ||
          new Set(candidates.map(item => item.candidateKey)).size !== candidates.length || new Set(candidates.map(item => item.candidateId)).size !== candidates.length) return invalid('Canonical binding must map every unique observed revision and candidate exactly once.');
      for (const fact of observed.revisionFacts) if (!revisions.some(item => item.revisionKey === fact.revisionKey)) return invalid('Canonical binding omits an observed revision.');
      for (const fact of observed.candidateFacts) {
        const mapped = candidates.find(item => item.candidateKey === fact.candidateKey);
        const actual = resolution.candidates.find(item => item.candidateId === mapped?.candidateId);
        const revision = revisions.find(item => item.revisionKey === fact.revisionKey);
        if (!actual || !revision || actual.revisionId !== revision.revisionId || actual.resourceId !== request.target.resourceId || !same({ label: actual.label, locators: actual.locators, reasons: actual.reasons }, { label: fact.label, locators: fact.locators, reasons: fact.reasons })) return invalid('Canonical candidate changed the retained landing or its complete locator support.');
      }
      key = candidates.find(item => item.candidateId === selected.value.candidateId)!.candidateKey;
      const fact = observed.revisionFacts.find(item => item.revisionKey === observed.candidateFacts.find(item => item.candidateKey === key)!.revisionKey)!;
      const { revisionKey: _key, parentRevisionKeys: parents, ...expected } = fact;
      const { revisionId: _id, resourceId: _resource, sourceId, parentRevisionIds, ...actual } = request.revision;
      if (sourceId !== retained.originalRevision.sourceId || !same(expected, actual) || !same(parents?.map(parent => revisions.find(item => item.revisionKey === parent)?.revisionId) ?? [], parentRevisionIds ?? [])) return invalid('Canonical observed revision does not represent the retained revision facts.');
    } else if (request.intent === 'historical' || request.intent === 'current-resource') {
      if (!parseContract('target', request.target).ok || !parseContract('revision', request.revision).ok || request.target.resourceId !== request.revision.resourceId || request.target.revisionId !== request.revision.revisionId) return invalid('Historical target/revision relationship is invalid.');
      if (request.intent === 'historical') {
        if (!host.history?.matches(request.target, request.revision)) return { ok: true, value: { status: 'unavailable', representation: 'historical', targetLocated: false, description: 'No matching authorized historical representation was supplied; current content is not historical evidence.' } };
        return { ok: true, value: host.presentHistory?.() ?? { status: 'unsupported', representation: 'historical', targetLocated: false, description: 'A matching frozen representation exists, but no historical view is connected to this host.' } };
      }
      if (!host.associated(request.target, request.revision)) return invalid('Current resource requires an explicit matching source/resource/session association.');
      return { ok: true, value: { status: host.current() ? 'opened' : 'unavailable', representation: 'current', targetLocated: false, description: 'Explicitly associated current document only; no target location or external navigation is implied.' } };
    } else return invalid('Unknown Browser open intent.');
    if (!host.associated(retained.target, retained.originalRevision) || !host.current() || !retained.isCurrent()) { retained.release(); return expired(); }
    if (request.signal?.aborted) return { ok: false, error: { code: 'cancelled', message: 'Opening was cancelled.' } };
    if (!retained.land(key)) return expired();
    return { ok: true, value: { status: 'opened', representation: 'current', scope: 'fragment', targetLocated: true, description: 'Focused and highlighted the explicitly selected retained landing without a business action.' } };
  } catch { return invalid('Malformed Browser open request or incomplete canonical binding.'); }
}
