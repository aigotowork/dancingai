/** @aiPurpose Serve pinned historical versions, ordered review bases and original evidence with explicit missing results. */
import {createHash} from 'node:crypto';
import {canonicalJson, summarizeEvidence, validateEvidenceManifest} from '../model/index.js';
import type {EvidenceSummary, JsonValue} from '../model/index.js';
import type {FeedbackHistoryReader, HistoryAddress, HistoryEvidence, HistoryKind, HistoryRecord, HistoryResult, HistoryValues, OpenFeedbackHistory} from './contracts.js';
import {checked, fail, failure, kinds, object} from './format.js';
import type {Limits, Snapshot} from './format.js';
import {absent} from './files.js';
import type {HistoryFiles} from './files.js';
const same = (a: unknown, b: unknown) => canonicalJson(a as JsonValue) === canonicalJson(b as JsonValue);
const key = (address: HistoryAddress) => JSON.stringify([address.kind, address.id, address.version]);
export function createReader(snapshot: Snapshot, input: OpenFeedbackHistory, files: HistoryFiles, limits: Limits): FeedbackHistoryReader {
  const project = checked('project', snapshot.project);
  if (project.projectId !== input.projectId) fail('integrity', 'Selected project differs from stored identity.');
  const records = new Map<string, HistoryRecord>();
  for (const row of snapshot.records) { if (records.has(key(row.address))) fail('integrity', 'Duplicate historical version.'); records.set(key(row.address), row); }
  const heads = new Map<string, HistoryAddress>();
  for (const address of snapshot.heads) {const identity = JSON.stringify([address.kind, address.id]); if (heads.has(identity) || !records.has(key(address))) fail('integrity', 'Original head is duplicate or its exact record is missing.'); heads.set(identity, address);}
  const ordered = [...records.values()].sort((a, b) => a.address.kind.localeCompare(b.address.kind) || a.address.id.localeCompare(b.address.id) || a.address.version - b.address.version);
  let closed = false, closing: Promise<void> | undefined;
  const reading = new Set<Promise<unknown>>();
  function guard<T>(work: () => T): HistoryResult<T> {
    try { if (closed) fail('closed', 'Historical reader is closed.'); return {status: 'available', value: structuredClone(work())}; } catch (error) { return failure(error); }
  }
  function read<K extends HistoryKind>(address: HistoryAddress & {kind: K}): HistoryRecord<K> {
    if (!address || !kinds.includes(address.kind) || typeof address.id !== 'string' || !Number.isSafeInteger(address.version) || address.version < 1) fail('invalid', 'Select an exact original record identity and positive version.');
    const row = records.get(key(address));
    if (!row) fail('missing', 'The exact historical record is absent.');
    return row as HistoryRecord<K>;
  }
  function original<K extends HistoryKind>(kind: K, id: string): HistoryValues[K] {
    const rows = ordered.filter(row => row.address.kind === kind && row.address.id === id);
    if (rows.length !== 1) fail(rows.length ? 'integrity' : 'missing', rows.length ? 'Immutable historical identity has multiple versions.' : 'Original historical metadata is absent.');
    return rows[0]!.value as HistoryValues[K];
  }
  async function evidence(request: Parameters<FeedbackHistoryReader['evidence']>[0]): Promise<HistoryResult<HistoryEvidence>> {
    try {
      const {owner, ref} = request;
      checked('evidenceRef', ref);
      const selected = read(owner);
      let summary: EvidenceSummary | undefined;
      if (selected.address.kind === 'packetBundle') {
        const bundle = selected.value as HistoryValues['packetBundle'];
        summary = bundle.items.flatMap(item => item.evidence).find(item => item.evidenceId === ref.evidenceId && item.revisionId === ref.revisionId);
        if (!summary) fail('missing', 'Evidence is outside the selected fixed Packet.');
      } else {
        if (!['annotation', 'resolutionRecord'].includes(selected.address.kind)) fail('invalid', 'Select an annotation, fixed Packet or human decision as evidence owner.');
        const value = selected.value as HistoryValues['annotation' | 'resolutionRecord'];
        if (!value.evidenceIds.includes(ref.evidenceId)) fail('missing', 'Evidence is outside the selected original record.');
      }
      const item = original('evidence', ref.evidenceId);
      if (item.revisionId !== ref.revisionId) fail('missing', 'Evidence has a different historical revision.');
      if (summary && !same(summarizeEvidence(item), summary)) fail('integrity', 'Evidence metadata differs from the fixed Packet.');
      if (item.completeness === 'missing') fail('missing', item.gap.description);
      const metadata = snapshot.manifests.find(row => row.key === JSON.stringify([project.projectId, ref.evidenceId, ref.revisionId]));
      if (item.content.kind !== 'blob') {
        return {status: 'available', value: structuredClone({ref, evidence: item, representation: {kind: 'content', content: item.content}})};
      }
      if (!metadata) fail('missing', 'Original byte manifest is absent.');
      const manifest = checked('byteManifest', metadata.value);
      if (!validateEvidenceManifest(item, manifest, ref).ok) fail('integrity', 'Original byte manifest differs from its evidence.');
      if (manifest.byteLength > limits.evidenceBytes) fail('limit', 'Original evidence exceeds the selected byte budget.');
      const binding = snapshot.bindings.find(row => row.key === metadata.key);
      if (!binding) fail('integrity', 'Original evidence has no committed binding.');
      const bound = object(binding.value), attachment = object(bound.attachment);
      const stageRow = snapshot.stages.find(row => row.key === attachment.stageId);
      if (!stageRow) fail('integrity', 'Original evidence stage is absent.');
      const stored = object(stageRow.value), stage = input.backend === 'filesystem' ? object(stored.stage) : stored;
      if (stage.status !== 'bound' || !same(stage.ref, ref) || !same(stage.attachment, attachment) || !same(bound.ref, ref) || !same(attachment.content, item.content) || !same(attachment.manifest, manifest)) fail('integrity', 'Original byte binding differs from immutable history.');
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u.test(item.content.blobRef)) fail('integrity', 'Original byte object identity is invalid.');
      let bytes: Uint8Array;
      try { bytes = await files.read(['evidence-objects', item.content.blobRef], limits.evidenceBytes); }
      catch (error) { if (absent(error)) fail('missing', 'The original evidence byte object is absent.'); throw error; }
      if (bytes.length !== manifest.byteLength || `sha256:${createHash('sha256').update(bytes).digest('hex')}` !== manifest.digest) fail('integrity', 'Original evidence bytes differ from the stored digest or length.');
      return {status: 'available', value: structuredClone({ref, evidence: item, representation: {kind: 'bytes', bytes, manifest}})};
    } catch (error) { return failure(error); }
  }
  return {
    selection: {sourceId: input.sourceId, backend: input.backend, snapshotId: snapshot.snapshotId, project: structuredClone(project)},
    read: address => guard(() => read(address)),
    head: address => guard(() => {const original = heads.get(JSON.stringify([address.kind, address.id])); if (!original) fail('missing', 'Original provider head is absent.'); return read({...original, kind: address.kind});}),
    list: ({kind, id, annotationId, resourceId, workflow, versions = 'all', offset = 0, limit = 100}) => guard(() => {
      if (!['all', 'heads'].includes(versions)) fail('invalid', 'Unknown historical version selection.');
      if (kind && !kinds.includes(kind)) fail('invalid', 'Unknown historical record kind.');
      if (![offset, limit].every(Number.isSafeInteger) || offset < 0 || limit < 1 || limit > 200) fail('invalid', 'Historical page requires offset >= 0 and limit 1–200.');
      const rows = ordered.filter(row => {
        if (versions === 'heads' && heads.get(JSON.stringify([row.address.kind, row.address.id]))?.version !== row.address.version) return false;
        if (kind && row.address.kind !== kind || id && row.address.id !== id) return false;
        const value = row.value;
        if (annotationId && (!('annotationId' in value) || value.annotationId !== annotationId)) return false;
        if (workflow && (!('workflow' in value) || value.workflow !== workflow)) return false;
        if (resourceId) {
          if ('target' in value) return value.target.resourceId === resourceId;
          if ('resourceId' in value) return value.resourceId === resourceId;
          return false;
        }
        return true;
      });
      return {records: rows.slice(offset, offset + limit), total: rows.length, nextOffset: offset + limit < rows.length ? offset + limit : null};
    }),
    review: address => guard(() => {
      const review = read(address).value;
      return {review, slots: (review.submittedSnapshot ?? []).map(basis => {
        const result = guard(() => { const annotation = read({kind: 'annotation', id: basis.annotationId, version: basis.version}).value; if (annotation.target.revisionId !== basis.targetRevisionId) fail('integrity', 'Annotation differs from the submitted historical basis.'); return annotation; });
        return {basis, result};
      })};
    }),
    evidence: input => {
      if (closed) return Promise.resolve({status: 'unavailable', reason: 'closed', description: 'Historical reader is closed.'});
      const result = evidence(structuredClone(input)); reading.add(result); void result.finally(() => reading.delete(result)); return result;
    },
    receipt: input => guard(() => {
      if (![input.actorId, input.operation, input.clientMutationId].every(value => typeof value === 'string' && value.trim())) fail('invalid', 'Receipt observation requires the complete original key.');
      const retained = snapshot.receipts.find(row => row.key === JSON.stringify([project.projectId, input.actorId, input.operation, input.clientMutationId]));
      return retained ? {observation: 'recorded' as const, retained: retained.value} : {observation: 'unknown' as const};
    }),
    close: () => { closed = true; return closing ??= Promise.allSettled([...reading]).then(() => undefined); },
  };
}
