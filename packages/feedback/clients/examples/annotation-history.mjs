import { callClientQuery, parseAnnotationContext, parseEvidencePayload } from '../../src/clients/index.js';

/** @aiPurpose Demonstrates reading a saved annotation and one selected evidence without a Packet. @aiUsage Supply the actual bound Product client, full saved basis and selected evidenceId; metadata gaps remain visible, and each evidence read is reauthorized by Product. This example owns no client/provider resources. */
export async function inspectAnnotationEvidence(client, basis, evidenceId, options = {}) {
  const originalBasis = Object.freeze({ ...basis });
  const context = await callClientQuery(
    () => client.readAnnotationContext(originalBasis, options),
    input => parseAnnotationContext(originalBasis, input),
    options,
  );
  if (!context.ok) return context;
  if (context.value.annotation.projectId !== client.projectId) {
    return { ok: false, error: { kind: 'client', code: 'invalid-response', message: 'Historical context belongs to another project' } };
  }
  const selected = context.value.evidenceSlots.find(slot => (slot.status === 'available' ? slot.summary.evidenceId : slot.evidenceId) === evidenceId);
  if (!selected) {
    return { ok: false, error: { kind: 'domain', error: { code: 'not-found', message: 'Selected evidence is not in this annotation', retryable: false } } };
  }
  if (selected.status === 'gap') return { ok: true, value: { context: context.value, selected } };
  const ref = Object.freeze({ evidenceId: selected.summary.evidenceId, revisionId: selected.summary.revisionId });
  const evidence = await callClientQuery(
    () => client.readAnnotationEvidence({ basis: originalBasis, ref }, options),
    input => parseEvidencePayload(ref, input),
    options,
  );
  if (!evidence.ok) return evidence;
  return { ok: true, value: { context: context.value, selected, payload: evidence.value } };
}
