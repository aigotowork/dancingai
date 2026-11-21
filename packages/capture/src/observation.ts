/** @aiPurpose Validates source-local observation relationships without creating canonical identities or accessing a host. */
import { asByteDigest, asIsoDateTime, canonicalJson, isJsonObject, parseContract } from '@dancingai/feedback/history-model';
import type { JsonValue, Revision, Selector, Target } from '@dancingai/feedback/history-model';
import type { RevisionFact } from '@dancingai/feedback/clients';
import type { ObservedCandidateOpenRequest, SelectedObservedCandidate, SourceResolution, SourceResult } from './index.js';

function fields(value: unknown, required: readonly string[], optional: readonly string[] = []): asserts value is Record<string, JsonValue> {
  if (!isJsonObject(value) || required.some(key => !Object.hasOwn(value, key)) || Object.keys(value).some(key => !required.includes(key) && !optional.includes(key))) throw new TypeError(`Expected JSON fields: ${required.join(', ')}`);
}
function nonempty(value: unknown, label: string): void {
  if (typeof value !== 'string' || !value.trim() || /[\u0000-\u001f]/.test(value)) throw new TypeError(`${label} must be a nonempty string without control characters`);
}
function uniqueKeys(values: readonly string[], label: string): void {
  values.forEach(value => nonempty(value, label));
  if (new Set(values).size !== values.length) throw new TypeError(`${label} must be unique`);
}
function revisionFact(fact: RevisionFact, originalRevision: Revision): void {
  fields(fact, ['revisionKey', 'capturedAt', 'identity', 'availability', 'gaps'], ['contentDigest', 'sizeBytes', 'parentRevisionKeys']);
  nonempty(fact.revisionKey, 'revisionKey');
  asIsoDateTime(fact.capturedAt);
  if (!['available', 'partial', 'unavailable'].includes(fact.availability) || !Array.isArray(fact.gaps) || fact.availability !== 'available' && !fact.gaps.length) throw new TypeError('Revision availability requires explicit gaps');
  for (const gap of fact.gaps) {
    const checked = parseContract('contextGap', gap);
    if (!checked.ok) throw new TypeError(checked.error.message);
  }
  if (fact.contentDigest !== undefined) asByteDigest(fact.contentDigest);
  if (fact.sizeBytes !== undefined && (!Number.isSafeInteger(fact.sizeBytes) || fact.sizeBytes < 0)) throw new TypeError('Revision size must be a nonnegative safe integer');
  if (fact.parentRevisionKeys !== undefined) {
    if (!Array.isArray(fact.parentRevisionKeys)) throw new TypeError('Parent revision keys must be an array');
    uniqueKeys(fact.parentRevisionKeys, 'parentRevisionKey');
  }
  // Local content keys need not have a persistence graph or canonical EvidenceRef.
  if (!isJsonObject(fact.identity)) throw new TypeError('Revision identity must be JSON');
  if (fact.identity.kind === 'file') {
    fields(fact.identity, ['kind', 'workspaceId', 'relativePath', 'dirtyState', 'contentEvidenceKey']);
    nonempty(fact.identity.workspaceId, 'workspaceId'); nonempty(fact.identity.relativePath, 'relativePath');
    nonempty(fact.identity.contentEvidenceKey, 'contentEvidenceKey');
    if (!['clean', 'modified', 'untracked', 'unknown'].includes(fact.identity.dirtyState)) throw new TypeError('Invalid dirtyState');
  } else if (fact.identity.kind === 'snapshot') {
    fields(fact.identity, ['kind', 'snapshotEvidenceKey', 'mediaType']);
    nonempty(fact.identity.snapshotEvidenceKey, 'snapshotEvidenceKey'); nonempty(fact.identity.mediaType, 'mediaType');
  } else {
    // These identity variants contain no local content references. Reuse the canonical
    // shape validator with existing IDs, without publishing a canonical current revision.
    const { revisionKey: _key, parentRevisionKeys: _parents, ...shape } = fact;
    const checked = parseContract('revision', { revisionId: originalRevision.revisionId, resourceId: originalRevision.resourceId, sourceId: originalRevision.sourceId, ...shape });
    if (!checked.ok) throw new TypeError(checked.error.message);
  }
}
function candidateFact(candidate: SourceResolution['candidateFacts'][number], target: Target): void {
  fields(candidate, ['candidateKey', 'revisionKey', 'label', 'locators', 'reasons']);
  nonempty(candidate.candidateKey, 'candidateKey'); nonempty(candidate.revisionKey, 'candidate revisionKey'); nonempty(candidate.label, 'candidate label');
  if (!Array.isArray(candidate.locators) || !candidate.locators.length || !Array.isArray(candidate.reasons) || !candidate.reasons.length) throw new TypeError('Candidate needs complete locators and reasons');
  // Reuse Core's selector grammar with the real historical target references, only for shape checking.
  // This temporary projection neither changes target nor asserts a canonical current revision.
  const locators = parseContract('target', { ...target, selectors: candidate.locators, capturedLabel: candidate.label });
  if (!locators.ok) throw new TypeError(locators.error.message);
  for (const reason of candidate.reasons) {
    fields(reason, ['selectorType', 'reason'], ['score']);
    if (!candidate.locators.some(locator => locator.type === reason.selectorType) || typeof reason.reason !== 'string' || !reason.reason.trim()) throw new TypeError('Candidate reason must describe one of its locator types');
    if (reason.score !== undefined && (typeof reason.score !== 'number' || !Number.isFinite(reason.score) || reason.score < 0 || reason.score > 1)) throw new TypeError('Candidate score must be between zero and one');
  }
}

/** @aiPurpose Validates the complete local observation and selects its explicitly named existing candidate/revision facts. @aiUsage Call with the original observation; the host must separately reject forged/cross-session observations and return selection-expired for formerly valid stale selections. */
export function selectObservedCandidate(request: ObservedCandidateOpenRequest): SourceResult<SelectedObservedCandidate> {
  try {
    if (request.intent !== 'observed-candidate') throw new TypeError('Expected observed-candidate intent');
    const target = parseContract('target', request.target), original = parseContract('revision', request.originalRevision);
    if (!target.ok) throw new TypeError(target.error.message);
    if (!original.ok) throw new TypeError(original.error.message);
    if (request.target.resourceId !== request.originalRevision.resourceId || request.target.revisionId !== request.originalRevision.revisionId) throw new TypeError('Original target/revision relationship differs');
    const { observation, selection } = request;
    fields(observation, ['observationId', 'targetId', 'status', 'observedAt', 'revisionFacts', 'candidateFacts', 'validity']);
    fields(selection, ['observationId', 'candidateKey']);
    nonempty(observation.observationId, 'observationId'); nonempty(selection.observationId, 'selected observationId'); nonempty(selection.candidateKey, 'selected candidateKey');
    asIsoDateTime(observation.observedAt);
    if (observation.targetId !== request.target.targetId || selection.observationId !== observation.observationId) throw new TypeError('Selection/observation refers to another target or observation');
    fields(observation.validity, ['provider', 'version', 'context']);
    nonempty(observation.validity.provider, 'validity provider'); nonempty(observation.validity.version, 'validity version');
    if (!isJsonObject(observation.validity.context)) throw new TypeError('Host validity context must be a JSON object');
    if (!Array.isArray(observation.revisionFacts) || !Array.isArray(observation.candidateFacts)) throw new TypeError('Observation facts must be arrays');
    const count = observation.candidateFacts.length;
    const cardinality = observation.status === 'exact' || observation.status === 'candidate' ? count === 1 : observation.status === 'ambiguous' ? count >= 2 : ['not-found', 'unsupported', 'not-attempted'].includes(observation.status) && count === 0;
    if (!cardinality) throw new TypeError('Candidate cardinality must match the complete observation status');
    observation.revisionFacts.forEach(fact => revisionFact(fact, request.originalRevision));
    uniqueKeys(observation.revisionFacts.map(fact => fact.revisionKey), 'revisionKey');
    const revisions = new Map(observation.revisionFacts.map(fact => [fact.revisionKey, fact]));
    for (const fact of observation.revisionFacts) for (const key of fact.parentRevisionKeys ?? []) {
      if (key === fact.revisionKey || !revisions.has(key)) throw new TypeError('Parent revision key must reference another observed fact');
    }
    observation.candidateFacts.forEach(candidate => candidateFact(candidate, request.target));
    uniqueKeys(observation.candidateFacts.map(candidate => candidate.candidateKey), 'candidateKey');
    uniqueKeys(observation.candidateFacts.map(candidate => candidate.label), 'candidate label');
    const landings = observation.candidateFacts.map(candidate => {
      if (!revisions.has(candidate.revisionKey)) throw new TypeError('Candidate references an unknown revisionKey');
      return canonicalJson({ revisionKey: candidate.revisionKey, locators: candidate.locators.map((locator: Selector) => canonicalJson(locator as unknown as JsonValue)).sort() });
    });
    if (new Set(landings).size !== count) throw new TypeError('Candidate landing points must be distinct; group their locator reasons');
    const candidate = observation.candidateFacts.find(fact => fact.candidateKey === selection.candidateKey);
    if (!candidate) throw new TypeError('Selected candidateKey is unknown in this observation');
    return { ok: true, value: { candidate, revision: revisions.get(candidate.revisionKey)! } };
  } catch (error) {
    return { ok: false, error: { code: 'invalid-input', message: error instanceof Error ? error.message : 'Invalid observed candidate input' } };
  }
}
