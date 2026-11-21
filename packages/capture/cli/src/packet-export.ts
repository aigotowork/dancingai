/** @aiPurpose Exports an existing fixed Packet through public read APIs and commits a locally validated bundle create-only. */
import * as C from '@dancingai/feedback/history-model';
import { callClientQuery, parseEvidencePayload, readPacketPages } from '@dancingai/feedback/clients';
import type { ClientError, PacketSlot, ProjectClient } from '@dancingai/feedback/clients';
import { hashBytes, SOURCE_PACKAGE_VERSION } from '../../src/node.js';
import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { link, lstat, mkdir, mkdtemp, open, rmdir, unlink } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { BundleError, PACKET_BUNDLE_LIMITS, PACKET_BUNDLE_SCHEMA, bundleAttachmentPath, bundleBudget, bundleCompleteness, bundleDirectory, checkBundleSignal, encodeBundleJson, inspectPacketBundle, renderPacketReview, requireBundle, validateBundleBytes, validateBundleFiles, validateBundlePacket, validateBundleSlots } from './packet-bundle.js';
import type { PacketBundleEvidence, PacketBundleManifest } from './packet-bundle.js';

/** @aiPurpose Borrows only public fixed Packet and evidence reads. @aiUsage Product owns Client scope, initialization, provider lifetime and close. */
export type PacketExportClient = Pick<ProjectClient, 'projectId' | 'readPacket' | 'readPacketItems' | 'readEvidence'>;
/** @aiPurpose Selects one existing Packet and a new absolute destination. @aiUsage Defaults are strict, pageSize 50 and maxBytes 64 MiB; false/zero are never treated as absent. */
export type ExportPacketBundleRequest = { readonly packetId: C.PacketId; readonly outputDirectory: string; readonly allowPartial?: boolean; readonly pageSize?: number; readonly maxBytes?: number };
/** @aiPurpose Preserves explicit publication uncertainty independently from evidence completeness. @aiUsage Inspect a retained publication-unconfirmed destination; never automatically remove or retry into it. */
export type PacketExportReport = {
  readonly schemaVersion: 'icomment.cli-packet-export-report/1'; readonly packetId: C.PacketId; readonly outputDirectory: string; readonly domainWrites: 0;
  readonly publicationStatus: 'not-published' | 'published-complete' | 'published-partial' | 'publication-unconfirmed';
  readonly scopeCompleteness: 'complete' | 'partial' | null; readonly integrity: 'verified' | 'unverified'; readonly bytesWritten: number;
  readonly policy: { readonly allowPartial: boolean; readonly pageSize: number; readonly maxBytes: number };
  readonly gaps: readonly ({ readonly kind: 'packet'; readonly gap: C.PacketGap } | { readonly kind: 'slot'; readonly itemId: C.ItemId; readonly gap: C.PacketGap } | { readonly kind: 'evidence'; readonly itemId: C.ItemId; readonly ref: C.EvidenceRef; readonly status: PacketBundleEvidence['status'] })[];
  readonly problem?: { readonly code: string; readonly message: string }; readonly cleanupPending?: readonly string[];
};
/** @aiPurpose Returns helper outcomes without taking over process IO or exiting. @aiUsage Product maps exitCode and separately awaits its provider close. */
export type PacketExportResult = { readonly exitCode: 0 | 1 | 2 | 130; readonly report: PacketExportReport };

function code(error: ClientError): string { return error.kind === 'domain' ? error.error.code : error.code; }
function failQuery(error: ClientError): never {
  const reason = code(error);
  throw new BundleError(reason, `Fixed Packet read failed (${reason}).`, reason === 'cancelled' ? 'cancelled' : reason === 'unsupported-contract' || reason === 'schema-unsupported' || reason === 'unsupported' ? 'unsupported' : 'corrupt');
}
function partialFailure(error: ClientError): { kind: 'client' | 'provider' | 'domain'; code: string } | undefined {
  const reason = code(error);
  if (error.kind === 'client' && reason === 'transport-unavailable' || error.kind === 'provider' && reason === 'unavailable' || error.kind === 'domain' && (reason === 'not-found' || reason === 'evidence-gap')) return { kind: error.kind, code: reason };
  return undefined;
}
async function collect(client: PacketExportClient, request: ExportPacketBundleRequest, pageSize: number, maxBytes: number, signal?: AbortSignal) {
  const options = signal ? { signal } : {};
  const header = await callClientQuery(() => client.readPacket(request.packetId, options), raw => C.parseContract('packet', raw), options);
  if (!header.ok) failQuery(header.error);
  const packet = validateBundlePacket(header.value);
  requireBundle(packet.packetId === request.packetId && packet.projectId === client.projectId, 'Packet does not match the explicit request and bound Client.');
  const slots: PacketSlot[] = [];
  // readPacketPages owns cursor semantics. Its independent header must be the same fixed view.
  const reader: PacketExportClient = { ...client, projectId: client.projectId,
    readEvidence: client.readEvidence.bind(client), readPacketItems: client.readPacketItems.bind(client),
    async readPacket(id, callOptions) {
      const current = await callClientQuery(() => client.readPacket(id, callOptions), raw => C.parseContract('packet', raw), callOptions);
      return current.ok && !isDeepStrictEqual(current.value, packet) ? { ok: false, error: { kind: 'client', code: 'invalid-response', message: 'Fixed Packet header changed.' } } : current;
    },
  };
  let pageBytes = 0;
  for await (const result of readPacketPages(reader, request.packetId, { pageSize, ...options })) {
    if (!result.ok) failQuery(result.error);
    pageBytes += encodeBundleJson(result.value.slots).length;
    requireBundle(pageBytes <= maxBytes, 'Packet pages exceed the total byte budget.');
    slots.push(...result.value.slots);
  }
  validateBundleSlots(packet, slots);
  const evidence: PacketBundleEvidence[] = [], files = new Map<string, Uint8Array>();
  let evidenceBytes = 0, attachmentBytes = 0;
  for (const [slotIndex, slot] of slots.entries()) {
    if (slot.status === 'gap') continue;
    for (const [evidenceIndex, summary] of slot.item.evidence.entries()) {
      checkBundleSignal(signal);
      const base = { itemId: slot.itemId, summary }, ref = { evidenceId: summary.evidenceId, revisionId: summary.revisionId };
      let entry: PacketBundleEvidence;
      if (summary.completeness === 'missing') entry = { ...base, status: 'captured-missing' };
      else {
        const result = await callClientQuery(() => client.readEvidence({ packetId: packet.packetId, itemId: slot.itemId, ref }, options), raw => {
          if (raw && typeof raw === 'object' && 'bytes' in raw && raw.bytes instanceof Uint8Array && raw.bytes.length > PACKET_BUNDLE_LIMITS.attachmentBytes) return { ok: false, error: { code: 'validation', message: 'Evidence exceeds the attachment limit.', retryable: false } };
          return parseEvidencePayload(ref, raw);
        }, options);
        if (!result.ok) {
          const failure = partialFailure(result.error); if (!failure) failQuery(result.error);
          entry = { ...base, status: 'read-failed', failure };
        } else {
          const payload = result.value;
          if (payload.status === 'bytes') {
            validateBundleBytes(summary, payload.manifest, payload.bytes);
            attachmentBytes += payload.bytes.length; requireBundle(attachmentBytes + pageBytes + evidenceBytes <= maxBytes, 'Evidence exceeds the total byte budget.');
            const path = bundleAttachmentPath(slotIndex, evidenceIndex); files.set(path, payload.bytes);
            entry = { ...base, status: 'available-bytes', path, manifest: payload.manifest };
          } else if (payload.status === 'available') entry = payload.content.kind === 'external' ? { ...base, status: 'external-unarchived', content: payload.content } : { ...base, status: 'available-content', content: payload.content };
          else entry = { ...base, status: payload.status, description: payload.description };
        }
      }
      evidenceBytes += encodeBundleJson(entry).length;
      requireBundle(evidenceBytes <= PACKET_BUNDLE_LIMITS.jsonBytes && attachmentBytes + pageBytes + evidenceBytes <= maxBytes, 'Evidence metadata exceeds its byte budget.');
      evidence.push(entry);
    }
  }
  files.set('slots.json', encodeBundleJson(slots)); files.set('evidence.json', encodeBundleJson(evidence));
  files.set('REVIEW.md', Buffer.from(renderPacketReview(packet, slots, evidence)));
  const scopeCompleteness = bundleCompleteness(packet, slots, evidence);
  const byPath = new Map(evidence.filter(e => e.status === 'available-bytes').map(e => [e.path, e.manifest.mediaType]));
  const manifest: PacketBundleManifest = {
    schemaVersion: PACKET_BUNDLE_SCHEMA, scope: 'packet-read-view', packet, producer: { name: '@icomment/sources', version: SOURCE_PACKAGE_VERSION },
    exportId: randomUUID(), observedAt: C.asIsoDateTime(new Date().toISOString()), scopeCompleteness,
    files: [...files].map(([path, bytes]) => ({ path, mediaType: byPath.get(path) ?? (path === 'REVIEW.md' ? 'text/markdown; charset=utf-8' : 'application/json'), byteLength: bytes.length, digest: hashBytes(bytes) })),
  };
  const manifestBytes = encodeBundleJson(manifest); files.set('manifest.json', manifestBytes);
  files.set('publication.json', encodeBundleJson({ schemaVersion: PACKET_BUNDLE_SCHEMA, manifestDigest: hashBytes(manifestBytes), scopeCompleteness }));
  validateBundleFiles(files, maxBytes);
  return { packet, slots, evidence, files, scopeCompleteness };
}
async function syncDirectory(path: string): Promise<void> {
  const handle = await open(path, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
  try { await handle.sync(); } finally { await handle.close(); }
}
async function exists(path: string): Promise<boolean> { try { await lstat(path); return true; } catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false; throw error; } }
async function removeOwned(root: string, files: ReadonlySet<string>, hasBytes: boolean): Promise<string[]> {
  const pending: string[] = [];
  for (const name of files) { try { await unlink(join(root, name)); } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') pending.push(join(root, name)); } }
  if (hasBytes) { try { await rmdir(join(root, 'bytes')); } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') pending.push(join(root, 'bytes')); } }
  try { await rmdir(root); } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') pending.push(root); }
  return pending;
}
/** @aiPurpose Exports a fixed Packet read-view and commits an integrity-checked directory without overwriting any existing destination. @aiUsage Borrow a scoped read-only Client; inspect publication-unconfirmed output before any retry, and leave provider close and SIGINT forwarding to Product. */
export async function exportPacketBundle(request: ExportPacketBundleRequest, context: { readonly client: PacketExportClient; readonly signal?: AbortSignal }): Promise<PacketExportResult> {
  const policy = { allowPartial: request.allowPartial === undefined ? false : request.allowPartial, pageSize: request.pageSize === undefined ? 50 : request.pageSize, maxBytes: request.maxBytes === undefined ? PACKET_BUNDLE_LIMITS.totalBytes : request.maxBytes };
  let publicationStatus: PacketExportReport['publicationStatus'] = 'not-published', scopeCompleteness: PacketExportReport['scopeCompleteness'] = null;
  let integrity: PacketExportReport['integrity'] = 'unverified', bytesWritten = 0, stage: string | undefined, destinationOwned = false, markerPossible = false, hasBytes = false;
  const stageFiles = new Set<string>(), destinationFiles = new Set<string>(), cleanupPending: string[] = [];
  const gaps: PacketExportReport['gaps'][number][] = [];
  const report = (): PacketExportReport => ({ schemaVersion: 'icomment.cli-packet-export-report/1', packetId: request.packetId, outputDirectory: request.outputDirectory, domainWrites: 0, publicationStatus, scopeCompleteness, integrity, bytesWritten, policy, gaps, ...(cleanupPending.length ? { cleanupPending } : {}) });
  try {
    bundleDirectory(request.outputDirectory); bundleBudget(policy.maxBytes); C.asPacketId(request.packetId);
    if (typeof policy.allowPartial !== 'boolean' || !Number.isSafeInteger(policy.pageSize) || policy.pageSize < 1 || policy.pageSize > 500) throw new BundleError('invalid-input', 'allowPartial must be boolean; pageSize must be an integer from 1 to 500.', 'invalid');
    checkBundleSignal(context.signal);
    if (await exists(request.outputDirectory)) throw new BundleError('output-exists', 'Output already exists; inspect it or choose a new directory.', 'invalid');
    const collected = await collect(context.client, request, policy.pageSize, policy.maxBytes, context.signal);
    scopeCompleteness = collected.scopeCompleteness; integrity = 'verified';
    for (const gap of collected.packet.gaps ?? []) gaps.push({ kind: 'packet', gap });
    for (const slot of collected.slots) for (const gap of slot.gaps) gaps.push({ kind: 'slot', itemId: slot.itemId, gap });
    for (const entry of collected.evidence) if (entry.status !== 'available-bytes' && entry.status !== 'available-content') gaps.push({ kind: 'evidence', itemId: entry.itemId, ref: { evidenceId: entry.summary.evidenceId, revisionId: entry.summary.revisionId }, status: entry.status });
    if (scopeCompleteness === 'partial' && !policy.allowPartial) throw new BundleError('partial-not-allowed', 'Read-view has explicit gaps; use allowPartial to publish them.', 'invalid');
    checkBundleSignal(context.signal);
    const parent = dirname(request.outputDirectory);
    // Stage on the same filesystem; verify directory sync capability before claiming output.
    await syncDirectory(parent);
    stage = await mkdtemp(join(parent, '.icomment-packet-'));
    hasBytes = [...collected.files.keys()].some(path => path.startsWith('bytes/'));
    if (hasBytes) await mkdir(join(stage, 'bytes'), { mode: 0o700 });
    for (const [name, bytes] of collected.files) {
      checkBundleSignal(context.signal);
      const handle = await open(join(stage, name), 'wx', 0o600); stageFiles.add(name);
      try { await handle.writeFile(bytes); await handle.sync(); } finally { await handle.close(); }
      bytesWritten += bytes.length;
    }
    if (hasBytes) await syncDirectory(join(stage, 'bytes')); await syncDirectory(stage);
    const staged = await inspectPacketBundle({ bundleDirectory: stage, maxBytes: policy.maxBytes }, { signal: context.signal });
    if (staged.report.integrity !== 'verified') throw new BundleError('staging-invalid', 'Staged bytes failed offline inspection.', staged.report.status);
    checkBundleSignal(context.signal);
    try { await mkdir(request.outputDirectory, { mode: 0o700 }); destinationOwned = true; }
    catch (error) { if ((error as NodeJS.ErrnoException).code === 'EEXIST') throw new BundleError('output-exists', 'A concurrent writer already owns the output.', 'invalid'); throw error; }
    if (hasBytes) await mkdir(join(request.outputDirectory, 'bytes'), { mode: 0o700 });
    for (const name of collected.files.keys()) {
      if (name === 'publication.json') continue; checkBundleSignal(context.signal);
      await link(join(stage, name), join(request.outputDirectory, name)); destinationFiles.add(name);
    }
    if (hasBytes) await syncDirectory(join(request.outputDirectory, 'bytes')); await syncDirectory(request.outputDirectory);
    checkBundleSignal(context.signal);
    markerPossible = true;
    await link(join(stage, 'publication.json'), join(request.outputDirectory, 'publication.json'));
    // No cancellation rollback after the create-only marker commit point.
    await syncDirectory(request.outputDirectory); await syncDirectory(parent);
    publicationStatus = scopeCompleteness === 'complete' ? 'published-complete' : 'published-partial';
    cleanupPending.push(...await removeOwned(stage, stageFiles, hasBytes)); stage = undefined;
    return { exitCode: scopeCompleteness === 'complete' ? 0 : 2, report: report() };
  } catch (error) {
    if (markerPossible) {
      try { markerPossible = await exists(join(request.outputDirectory, 'publication.json')); } catch { /* An ambiguous marker check must preserve potential publication. */ }
    }
    if (destinationOwned && !markerPossible) cleanupPending.push(...await removeOwned(request.outputDirectory, destinationFiles, hasBytes));
    if (stage !== undefined) cleanupPending.push(...await removeOwned(stage, stageFiles, hasBytes));
    if (markerPossible) publicationStatus = 'publication-unconfirmed';
    const failure = error instanceof BundleError ? error : new BundleError('local-io', `Local bundle publication failed at ${basename(request.outputDirectory)}.`);
    return { exitCode: !markerPossible && failure.classification === 'cancelled' ? 130 : 1, report: { ...report(), problem: { code: failure.code, message: failure.message } } };
  }
}
