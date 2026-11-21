/** Fresh synthetic C04-only facts and fault ports; no accepted C02/P8 fixture or provider data is consumed. */
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { bindCaptureFacts, toClientByteRepresentation } from '@icomment/sources';

if (!process.env.BR_C04_ARTIFACT_DIR) throw new Error('Set the explicitly owned BR_C04_ARTIFACT_DIR; do not silently use unpublished output.');
export const runtime = await import(pathToFileURL(resolve(process.env.BR_C04_ARTIFACT_DIR, 'src/project-entry.js')).href);
export const codec = await import(pathToFileURL(resolve(process.env.BR_C04_ARTIFACT_DIR, 'src/chrome/project-capture.js')).href);
export const descriptor = {
  profile: { sourceType: 'browser', version: '1', targetKinds: ['text', 'element', 'region'], selectorTypes: ['dom', 'text-quote', 'rect', 'custom'], evidenceKinds: ['inline-text', 'blob'], canResolve: true, canCaptureFullRevision: false },
  sourceVersion: '0.1.0', sdkContractVersion: '1.1', operations: Object.fromEntries(['capture', 'resolve', 'open'].map(key => [key, { status: 'conditional', description: 'Fresh synthetic C04 fixture' }])),
};
export const target = { backend: 'sqlite', dataDir: '/C04-synthetic/provider', projectId: 'project-c04-fenu', actor: { actorId: 'actor-c04-fenu', kind: 'user', displayName: 'Synthetic C04' } };
export const source = { sourceId: 'source-c04-fenu', projectId: target.projectId, sourceType: 'browser', sourceVersion: descriptor.sourceVersion, label: 'Synthetic C04 Browser', externalIdentity: 'c04-fenu-disjoint', profile: descriptor.profile, status: 'active', createdAt: '2026-01-01T00:00:00.000Z' };

export function intent({ size = 0, id = 'mutation-c04-fenu' } = {}) {
  const gaps = [{ code: 'full-revision-unavailable', severity: 'warning', description: 'Synthetic bounded original page', canContinue: true }];
  const facts = {
    captureId: `capture-${id}`, capturedAt: source.createdAt, source: { sourceType: 'browser', sourceVersion: descriptor.sourceVersion, capabilities: ['text', 'inline-text'] },
    resourceHint: { kind: 'web-page', label: 'Original C04 page', addresses: [{ kind: 'url', value: 'https://c04.invalid/original', redactions: [] }] },
    revisionFacts: [{ revisionKey: 'page', capturedAt: source.createdAt, availability: 'partial', gaps, identity: { kind: 'web', url: 'https://c04.invalid/original', title: 'Original', loadedAt: source.createdAt, viewport: { width: 100, height: 100, devicePixelRatio: 1 } } }],
    targetFact: { revisionKey: 'page', kind: 'text', selectors: [{ type: 'text-quote', exact: '原文 😀\r\n', prefix: '', suffix: '' }], sourceCapabilities: ['text', 'inline-text'] },
    evidenceFacts: [{ evidenceKey: 'quote', revisionKey: 'page', role: 'primary', mediaType: 'text/plain;charset=utf-8', state: 'inline', completeness: 'bounded', content: { kind: 'inline-text', text: '原文 😀\r\n' }, capturedAt: source.createdAt, redactions: [] }],
    gaps, attachments: [],
  };
  if (size) {
    const bytes = Uint8Array.from({ length: size }, (_, index) => index % 251);
    const manifest = { digest: `sha256:${createHash('sha256').update(bytes).digest('hex')}`, byteLength: size, mediaType: 'application/octet-stream', representation: { kind: 'binary' } };
    facts.attachments.push({ evidenceKey: 'exact-bytes', manifest, bytes });
    facts.evidenceFacts.push({ evidenceKey: 'exact-bytes', revisionKey: 'page', role: 'visual', mediaType: manifest.mediaType, state: 'acquired', completeness: 'bounded', bytes: toClientByteRepresentation(manifest, []), capturedAt: source.createdAt, redactions: [] });
  }
  const bound = bindCaptureFacts(facts, { sourceId: source.sourceId });
  if (!bound.ok) throw new Error(bound.error.message);
  return { version: 1, id, profileId: 'configured-c04', target: structuredClone(target), source: structuredClone(source),
    key: { operation: 'submitCapture', projectId: target.projectId, actorId: target.actor.actorId, clientMutationId: id }, facts,
    request: { clientMutationId: id, graph: bound.value, body: { text: 'Approved original body' }, resourceChoice: { kind: 'create-new' }, stages: [], acceptedMissingEvidenceKeys: [], acceptedGaps: gaps },
    createdAt: source.createdAt };
}

export function memoryStore() {
  const records = new Map(), references = new Map();
  const fault = { add: false, commit: false };
  return {
    fault, records,
    async add(value) {
      if (fault.add) throw new Error('Injected atomic transaction/quota failure.');
      const record = await runtime.retainBrowserCaptureIntent(value);
      if (records.has(value.id)) throw new Error('Original immutable intent already exists.');
      records.set(value.id, structuredClone(record)); return structuredClone(record);
    },
    async get(id) { return structuredClone(records.get(id)); },
    async list() { return structuredClone([...records.values()]); },
    async compare(id, revision, delivery) {
      const original = records.get(id);
      if (!original || original.revision !== revision) return undefined;
      if (fault.commit && delivery.status === 'committed') throw new Error('Injected local receipt recording failure.');
      const record = { ...original, revision: revision + 1, delivery: structuredClone(delivery) };
      records.set(id, record); return structuredClone(record);
    },
    async remove(id) { const item = records.get(id); if (['unknown', 'dispatching'].includes(item?.delivery.status)) return false; return records.delete(id); },
    async rememberAction(value) {
      if (references.has(value.reference) && JSON.stringify(references.get(value.reference)) !== JSON.stringify(value)) throw new Error('Reference scope changed');
      if ([...references.values()].some(item => item.reference !== value.reference && item.operation === value.operation && JSON.stringify(item.target) === JSON.stringify(value.target))) throw new Error('Original action reference is already retained');
      references.set(value.reference, structuredClone(value));
    },
    async actionReferences() { return structuredClone([...references.values()]); },
    async forgetAction(reference) { references.delete(reference); },
    close() {},
  };
}

export function session(value, changes = {}) {
  const calls = { submit: [], stage: [], lookup: [], stageLookup: [], verify: [], actions: [] };
  const invalidation = new AbortController();
  const receipt = { key: value.key, requestSignature: 'injected-test-verifier-only', expiresAt: '2027-01-01T00:00:00.000Z', replayed: false, value: { fixture: 'not-an-authoritative-product-receipt' } };
  const client = {
    projectId: target.projectId, actor: structuredClone(target.actor),
    async getProject() { return { ok: true, value: { projectId: target.projectId, sourceIds: [source.sourceId] } }; },
    async getSource() { return { ok: true, value: structuredClone(source) }; },
    async previewCapture() { return { ok: true, value: { resource: { status: 'unmatched' }, gaps: value.facts.gaps } }; },
    async getResource() { return { ok: true, value: {} }; },
    async stageAttachment(input) {
      calls.stage.push(structuredClone(input));
      const attachment = value.facts.attachments.find(item => item.evidenceKey === input.stageKey.evidenceKey);
      return { ok: true, value: { status: 'staged', receipt: { stageKey: input.stageKey, stageId: 'stage-c04', manifest: attachment.manifest, expiresAt: '2027-01-01T00:00:00.000Z', projectId: target.projectId, captureId: value.facts.captureId, evidenceKey: attachment.evidenceKey } } };
    },
    async submitCapture(input) { calls.submit.push(structuredClone(input)); return { status: 'committed', receipt }; },
    async lookupReceipt(key) { calls.lookup.push(structuredClone(key)); return { ok: true, value: { status: 'found', receipt } }; },
    async getAttachmentStage(key) { calls.stageLookup.push(structuredClone(key)); return { ok: true, value: { status: 'expired', stageKey: key, reason: 'Synthetic expired stage' } }; },
    ...changes,
  };
  return { calls, invalidation, receipt, target: structuredClone(target), client, invalidated: invalidation.signal,
    verifyCaptureReceipt(request, actual) { calls.verify.push({ request: structuredClone(request), receipt: structuredClone(actual) }); return { ok: true, value: undefined }; },
    actions: Object.fromEntries(['registerSource', 'createReview', 'editBody', 'appendMessage', 'setReviewMembers', 'submitReview'].map(operation => [operation, {
      async prepare(input, options) { calls.actions.push({ operation, input, options }); return { ok: true, value: { reference: options.reference, target, operation, dispatch: 'prepared', input } }; },
      async listPending() { return { ok: true, value: [] }; }, async execute() { throw new Error('No implicit action execution allowed.'); }, async recover() { throw new Error('No implicit action recovery allowed.'); },
    }])),
    async close() { invalidation.abort(); return { ok: true, value: undefined }; },
  };
}
