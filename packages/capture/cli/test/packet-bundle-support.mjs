import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { buildCaptureDraft, createPacket, submitReview, summarizeEvidence, parseContract } from '@dancingai/feedback/history-model';
import { crossSourceReviewFixture as cross, fixtureContext } from '@dancingai/feedback/model/fixtures';
import { freezeUtf8Text } from '@icomment/sources/node';

export const ok = value => ({ ok: true, value });
export const value = result => { assert.equal(result.ok, true, JSON.stringify(result)); return result.value; };
export const digest = bytes => `sha256:${createHash('sha256').update(bytes).digest('hex')}`;
export const encode = value => Buffer.from(JSON.stringify(value, null, 2) + '\n');
export const schema = 'icomment.packet-export/1';
export async function bundleApi() { return import(process.env.ICOMMENT_PACKET_TEST_MODULE ?? '@icomment/sources/cli'); }
export async function exportApi() { return import(process.env.ICOMMENT_PACKET_EXPORT_TEST_MODULE ?? '@icomment/sources/cli'); }

// Synthetic public-contract values, not a substitute for Product/provider integration.
export function packetFixture({ gap = false } = {}) {
  const annotations = cross.input.captures.map(f => value(buildCaptureDraft(f.input.capture, fixtureContext())).annotation);
  const submitted = value(submitReview({ review: cross.input.review, annotations, expectedVersion: 1, submittedBy: cross.input.actor, submittedAt: cross.input.createdAt, clientMutationId: cross.input.submitMutationId }));
  const built = value(createPacket({ packetId: cross.input.packetId, ...submitted, threads: cross.input.threads,
    evidence: new Map(cross.input.captures.flatMap(f => f.input.capture.evidence.map(e => [e.evidenceId, summarizeEvidence(e)]))),
    createdAt: cross.input.createdAt, schemaVersion: 'packet/1', readPolicy: 'hybrid', clientMutationId: cross.input.packetMutationId }));
  const packet = structuredClone(built.packet); delete packet.gaps;
  const slots = built.items.map(item => {
    const copy = structuredClone(item);
    copy.evidence = copy.evidence.map(({ gap: _gap, digest: _digest, ...summary }) => ({ ...summary, completeness: 'complete' }));
    return { status: 'item', itemId: copy.itemId, item: copy, gaps: [] };
  });
  const frozen = freezeUtf8Text('\uFEFFFrozen 😀\r\nsecond line\r\n', slots[0].item.evidence[0].mediaType);
  slots[0].item.evidence[0].digest = frozen.manifest.digest;
  if (gap) {
    slots[1] = { status: 'gap', itemId: packet.itemIds[1], gaps: [{ itemId: packet.itemIds[1], code: 'annotation-unavailable', description: 'Historical middle item unavailable', blocking: true }] };
    const last = slots[2].item.evidence.at(-1);
    delete last.digest; last.completeness = 'missing'; last.gap = { code: 'missing-evidence', severity: 'blocking', description: 'Synthetic capture-time gap', canContinue: false };
  }
  slots.forEach(s => { if (s.status === 'item') value(parseContract('packetItem', s.item)); });
  const calls = [], payloads = new Map();
  for (const [si, slot] of slots.entries()) {
    if (slot.status !== 'item') continue;
    for (const [ei, summary] of slot.item.evidence.entries()) {
      const ref = { evidenceId: summary.evidenceId, revisionId: summary.revisionId };
      payloads.set(`${slot.itemId}:${summary.evidenceId}`, si === 0 && ei === 0 ? { status: 'bytes', ref, ...frozen } : { status: 'available', ref, content: { kind: 'inline-text', text: `Frozen evidence ${si}/${ei}` } });
    }
  }
  const client = {
    projectId: packet.projectId,
    async readPacket(id) { calls.push(['header', id]); return ok(structuredClone(packet)); },
    async readPacketItems(input) {
      calls.push(['page', input]); const startIndex = input.cursor === undefined ? 0 : Number(input.cursor);
      const next = startIndex + input.pageSize;
      return ok({ packetId: packet.packetId, snapshotId: packet.packetId, startIndex, slots: structuredClone(slots.slice(startIndex, next)), nextCursor: next >= slots.length ? null : String(next) });
    },
    async readEvidence(input) { calls.push(['evidence', input]); return ok(structuredClone(payloads.get(`${input.itemId}:${input.ref.evidenceId}`))); },
  };
  return { packet, slots, frozen, payloads, calls, client };
}
export async function fixtureFiles(options) {
  const fixture = packetFixture(options), { renderPacketReview } = await import(process.env.ICOMMENT_PACKET_VALIDATOR_MODULE ?? new URL('../../dist/cli/src/packet-bundle.js', import.meta.url).href);
  const evidence = [], files = new Map();
  for (const [si, slot] of fixture.slots.entries()) {
    if (slot.status !== 'item') continue;
    for (const [ei, summary] of slot.item.evidence.entries()) {
      const entry = { itemId: slot.itemId, summary };
      if (summary.completeness === 'missing') evidence.push({ ...entry, status: 'captured-missing' });
      else {
        const payload = fixture.payloads.get(`${slot.itemId}:${summary.evidenceId}`);
        if (payload.status === 'bytes') {
          const path = `bytes/${String(si).padStart(6, '0')}-${String(ei).padStart(6, '0')}.bin`;
          files.set(path, payload.bytes); evidence.push({ ...entry, status: 'available-bytes', path, manifest: payload.manifest });
        } else evidence.push({ ...entry, status: 'available-content', content: payload.content });
      }
    }
  }
  const scopeCompleteness = options?.gap ? 'partial' : 'complete';
  files.set('slots.json', encode(fixture.slots)); files.set('evidence.json', encode(evidence));
  files.set('REVIEW.md', Buffer.from(renderPacketReview(fixture.packet, fixture.slots, evidence)));
  const manifest = { schemaVersion: schema, scope: 'packet-read-view', packet: fixture.packet, producer: { name: '@icomment/sources', version: '0.0.0' }, exportId: 'synthetic-bundle-v1', observedAt: '2026-09-24T00:00:00.000Z', scopeCompleteness,
    files: [...files].map(([path, bytes]) => ({ path, mediaType: path.startsWith('bytes/') ? fixture.frozen.manifest.mediaType : path === 'REVIEW.md' ? 'text/markdown; charset=utf-8' : 'application/json', byteLength: bytes.length, digest: digest(bytes) })) };
  files.set('manifest.json', encode(manifest));
  files.set('publication.json', encode({ schemaVersion: schema, manifestDigest: digest(files.get('manifest.json')), scopeCompleteness }));
  return { ...fixture, files, evidence, manifest };
}
export async function writeFixture(root, files) {
  await mkdir(root, { recursive: true });
  for (const [name, bytes] of files) { if (name.startsWith('bytes/')) await mkdir(join(root, 'bytes'), { recursive: true }); await writeFile(join(root, name), bytes); }
}
export function rebind(files, changes = {}) {
  const manifest = { ...JSON.parse(files.get('manifest.json')), ...changes };
  for (const entry of manifest.files) { const bytes = files.get(entry.path); if (bytes) { entry.digest = digest(bytes); entry.byteLength = bytes.length; } }
  files.set('manifest.json', encode(manifest));
  files.set('publication.json', encode({ schemaVersion: schema, manifestDigest: digest(files.get('manifest.json')), scopeCompleteness: manifest.scopeCompleteness }));
}
