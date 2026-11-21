import { parseClientQueryResult, parseEvidencePayload, readPacketPages } from '../../src/clients/index.js';

/** @aiPurpose Demonstrates incremental manual review with one explicitly selected historical evidence read. @aiUsage Supply an actual Product client, packetId and selection {itemId,evidenceId}; the iterator closes before evidence is fetched. This example creates no provider or transport. */
export async function inspectPacketEvidence(client, packetId, selection, { pageSize = 2, signal } = {}) {
  let selected;
  for await (const page of readPacketPages(client, packetId, { pageSize, signal })) {
    if (!page.ok) return page;
    selected = page.value.slots.find(slot => slot.itemId === selection.itemId);
    if (selected) break;
  }
  if (!selected) return { ok: false, error: { kind: 'domain', error: { code: 'not-found', message: 'Selected item is not in this Packet', retryable: false } } };
  if (selected.status === 'gap') return { ok: true, value: { slot: selected } };
  const summary = selected.item.evidence.find(item => item.evidenceId === selection.evidenceId);
  if (!summary) return { ok: false, error: { kind: 'domain', error: { code: 'not-found', message: 'Selected evidence is not in this fixed item', retryable: false } } };
  if (signal?.aborted) return { ok: false, error: { kind: 'client', code: 'cancelled', message: 'Evidence read cancelled' } };
  const ref = { evidenceId: summary.evidenceId, revisionId: summary.revisionId };
  const response = await client.readEvidence({ packetId, itemId: selected.itemId, ref }, { signal });
  const parsed = parseClientQueryResult(response, input => parseEvidencePayload(ref, input));
  if (!parsed.ok) return { ok: false, error: { kind: 'client', code: 'invalid-response', message: parsed.error.message } };
  if (!parsed.value.ok) return parsed.value;
  return { ok: true, value: { slot: selected, payload: parsed.value.value } };
}

// A subsequent reply uses getThread(item.annotation.threadId).value.version for
// expectedVersion. The selected frozen item only supplies Packet reply provenance;
// its historical thread length is never a current concurrency version.
