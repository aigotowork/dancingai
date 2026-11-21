/** @aiPurpose Defines and validates a bounded, self-contained fixed Packet read-view with no Client acquisition. */
import * as C from '@dancingai/feedback/history-model';
import { parseEvidencePayload, parsePacketPage } from '@dancingai/feedback/clients';
import type { PacketSlot } from '@dancingai/feedback/clients';
import { hashBytes } from '../../src/node.js';
import { constants } from 'node:fs';
import { lstat, open, opendir } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';

/** @aiPurpose Identifies the only supported portable envelope. @aiUsage Do not confuse this version with nested Packet.schemaVersion. */
export const PACKET_BUNDLE_SCHEMA = 'icomment.packet-export/1' as const;
/** @aiPurpose Publishes hard resource limits for the local format. @aiUsage Callers may lower totalBytes; they cannot raise these limits. */
export const PACKET_BUNDLE_LIMITS = Object.freeze({ totalBytes: 64 * 1024 * 1024, jsonBytes: 8 * 1024 * 1024, attachmentBytes: 16 * 1024 * 1024, slots: 10_000, depth: 64, files: 100_000 });
/** @aiPurpose Declares an integrity-bound payload file. @aiUsage Paths are fixed names or slot/evidence ordinal attachment names. */
export type PacketBundleFile = { readonly path: string; readonly mediaType: string; readonly byteLength: number; readonly digest: C.ByteDigest };
/** @aiPurpose Binds one fixed Packet to the complete local payload inventory. @aiUsage Consume only after successful inspectPacketBundle verification. */
export type PacketBundleManifest = {
  readonly schemaVersion: typeof PACKET_BUNDLE_SCHEMA; readonly scope: 'packet-read-view'; readonly packet: C.Packet;
  readonly producer: { readonly name: '@icomment/sources'; readonly version: string };
  readonly exportId: string; readonly observedAt: C.IsoDateTime; readonly scopeCompleteness: 'complete' | 'partial'; readonly files: readonly PacketBundleFile[];
};
/** @aiPurpose Preserves each historical summary alongside its separately observed evidence outcome. @aiUsage No file is attached to unavailable, forbidden or captured-missing evidence. */
export type PacketBundleEvidence = { readonly itemId: C.ItemId; readonly summary: C.EvidenceSummary } & (
  | { readonly status: 'captured-missing' }
  | { readonly status: 'available-content'; readonly content: Extract<C.EvidenceContent, { kind: 'inline-text' | 'structured' }> }
  | { readonly status: 'available-bytes'; readonly path: string; readonly manifest: C.ByteManifest }
  | { readonly status: 'external-unarchived'; readonly content: Extract<C.EvidenceContent, { kind: 'external' }> }
  | { readonly status: 'unavailable' | 'forbidden'; readonly description: string }
  | { readonly status: 'read-failed'; readonly failure: { readonly kind: 'client' | 'provider' | 'domain'; readonly code: string } }
);
/** @aiPurpose Selects an explicit offline directory with a bounded read budget. @aiUsage Supply an absolute directory; no process environment or online configuration is read. */
export type InspectPacketBundleRequest = { readonly bundleDirectory: string; readonly maxBytes?: number };
/** @aiPurpose Returns the same validated facts used to render the portable review. @aiUsage Valid partial is not corruption; unverified reports carry no parsed content. */
export type PacketInspectionReport = {
  readonly schemaVersion: 'icomment.cli-packet-inspect-report/1'; readonly bundleDirectory: string; readonly domainWrites: 0; readonly bytesRead: number;
} & (
  | { readonly status: 'complete' | 'partial'; readonly integrity: 'verified'; readonly manifest: PacketBundleManifest; readonly slots: readonly PacketSlot[]; readonly evidence: readonly PacketBundleEvidence[] }
  | { readonly status: 'corrupt' | 'unsupported' | 'incomplete' | 'cancelled' | 'invalid'; readonly integrity: 'unverified'; readonly problem: { readonly code: string; readonly message: string } }
);
/** @aiPurpose Associates the structured inspection report with Product's process mapping. @aiUsage Product owns stdout and process exit. */
export type PacketInspectionResult = { readonly exitCode: 0 | 1 | 2 | 130; readonly report: PacketInspectionReport };

/** @aiPurpose Shares explicit local failure classification between reader and writer. @aiUsage Internal implementation contract; not a provider or process error. */
export class BundleError extends Error {
  constructor(readonly code: string, message: string, readonly classification: 'corrupt' | 'unsupported' | 'incomplete' | 'cancelled' | 'invalid' = 'corrupt') { super(message); }
}
/** @aiPurpose Enforces local invariants consistently. @aiUsage Internal reader/writer validation helper. */
export function requireBundle(condition: unknown, message: string): asserts condition { if (!condition) throw new BundleError('invalid-bundle', message); }
/** @aiPurpose Stops a pre-publication or offline operation on caller cancellation. @aiUsage Does not close the borrowed Client. */
export function checkBundleSignal(signal?: AbortSignal): void { if (signal?.aborted) throw new BundleError('cancelled', 'Packet operation cancelled.', 'cancelled'); }
/** @aiPurpose Validates explicit request bounds without truthiness fallback. @aiUsage Internal common boundary for the two public helpers. */
export function bundleBudget(value: number | undefined): number {
  const limit = value === undefined ? PACKET_BUNDLE_LIMITS.totalBytes : value;
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > PACKET_BUNDLE_LIMITS.totalBytes) throw new BundleError('invalid-input', 'maxBytes must be a positive integer at most 67108864.', 'invalid');
  return limit;
}
/** @aiPurpose Keeps request paths explicit and rejects accidental relative destinations. @aiUsage Internal request validation; bundle payload names use stricter rules. */
export function bundleDirectory(value: unknown): asserts value is string {
  if (typeof value !== 'string' || !isAbsolute(value) || value.includes('\0')) throw new BundleError('invalid-input', 'An absolute directory is required.', 'invalid');
}
/** @aiPurpose Unwraps a canonical parser result without redefining Core validation. @aiUsage Internal helper; invalid canonical values abort bundle validation. */
export function parsed<T>(result: C.DomainResult<T>): T { if (!result.ok) throw new BundleError('invalid-contract', result.error.message); return result.value; }
function object(value: unknown, required: readonly string[], optional: readonly string[] = []): Record<string, unknown> {
  requireBundle(C.isJsonObject(value), 'Expected a JSON object.');
  requireBundle(required.every(k => Object.hasOwn(value, k)) && Object.keys(value).every(k => required.includes(k) || optional.includes(k)), 'Missing or unknown bundle field.');
  return value;
}
function text(value: unknown): asserts value is string { requireBundle(typeof value === 'string' && value.trim().length > 0 && !/[\u0000-\u001f]/.test(value), 'Expected nonempty text.'); }
function version(value: unknown): void { if (value !== PACKET_BUNDLE_SCHEMA) throw new BundleError('unsupported-schema', 'Unsupported packet bundle schema.', 'unsupported'); }
/** @aiPurpose Parses bounded UTF-8 JSON before invoking recursive public parsers. @aiUsage Internal reader/producer codec; strings do not contribute structural nesting. */
export function decodeBundleJson(bytes: Uint8Array): unknown {
  requireBundle(bytes.length <= PACKET_BUNDLE_LIMITS.jsonBytes, 'JSON exceeds 8 MiB.');
  const source = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  let depth = 0, quoted = false, escaped = false;
  for (const char of source) {
    if (quoted) { if (escaped) escaped = false; else if (char === '\\') escaped = true; else if (char === '"') quoted = false; }
    else if (char === '"') quoted = true;
    else if (char === '{' || char === '[') { if (++depth > PACKET_BUNDLE_LIMITS.depth) throw new BundleError('limit-exceeded', 'JSON depth exceeds 64.'); }
    else if (char === '}' || char === ']') depth--;
  }
  return JSON.parse(source);
}
/** @aiPurpose Encodes portable JSON and checks the same bounded reader accepts it. @aiUsage Never use this generated encoding as an original evidence byte digest. */
export function encodeBundleJson(value: unknown): Uint8Array { const bytes = Buffer.from(JSON.stringify(value, null, 2) + '\n'); decodeBundleJson(bytes); return bytes; }
/** @aiPurpose Checks the nested Packet version independently from the envelope. @aiUsage Current Product emits packet/1; historical fixture labels are not compatibility promises. */
export function validateBundlePacket(value: unknown): C.Packet {
  const packet = parsed(C.parseContract('packet', value));
  if (packet.schemaVersion !== 'packet/1') throw new BundleError('unsupported-packet', 'Only nested Packet schema packet/1 is supported.', 'unsupported');
  requireBundle(packet.itemIds.length <= PACKET_BUNDLE_LIMITS.slots, 'Packet exceeds 10000 slots.');
  return packet;
}
/** @aiPurpose Checks exact frozen order and scope using the public Packet parser. @aiUsage Validate the entire terminal collection, retaining gaps in place. */
export function validateBundleSlots(packet: C.Packet, input: unknown): readonly PacketSlot[] {
  const page = parsed(parsePacketPage({ packetId: packet.packetId, snapshotId: packet.packetId, startIndex: 0, slots: input, nextCursor: null }));
  requireBundle(page.slots.length === packet.itemIds.length, 'Slot count differs from the fixed Packet.');
  page.slots.forEach((slot, index) => {
    requireBundle(slot.itemId === packet.itemIds[index], 'Slot order differs from the fixed Packet.');
    if (slot.status === 'item') {
      const frozen = packet.sourceSnapshot[index]!, item = slot.item, a = item.annotation;
      requireBundle(a.projectId === packet.projectId && a.annotationId === frozen.annotationId && a.version === frozen.version && a.target.revisionId === frozen.targetRevisionId, 'Frozen annotation triple or project differs.');
      requireBundle(isDeepStrictEqual(item.target, a.target), 'Item target differs from annotation target.');
      requireBundle(new Set(item.evidence.map(e => e.evidenceId)).size === item.evidence.length, 'Duplicate item evidence.');
      requireBundle(item.evidence.every(e => a.evidenceIds.includes(e.evidenceId)), 'Item evidence is outside the annotation.');
      const missing = a.evidenceIds.filter(id => !item.evidence.some(e => e.evidenceId === id));
      const gaps = [...(packet.gaps ?? []), ...slot.gaps];
      requireBundle(missing.every(id => gaps.some(g => (g.itemId === undefined || g.itemId === slot.itemId) && g.evidenceIds?.includes(id))), 'Missing evidence metadata lacks an explicit gap.');
      requireBundle(item.thread.every(m => m.threadId === a.threadId), 'Thread message belongs to another annotation.');
    }
  });
  return page.slots;
}
/** @aiPurpose Creates an identifier-independent relative attachment name. @aiUsage Slot/evidence indices are bounded before publishing. */
export function bundleAttachmentPath(slot: number, evidence: number): string {
  requireBundle(slot >= 0 && evidence >= 0 && slot < 1_000_000 && evidence < 1_000_000, 'Attachment ordinal exceeds the path format.');
  return `bytes/${String(slot).padStart(6, '0')}-${String(evidence).padStart(6, '0')}.bin`;
}
/** @aiPurpose Checks received evidence bytes against historical and byte metadata. @aiUsage Shape validation alone does not establish actual byte integrity. */
export function validateBundleBytes(summary: C.EvidenceSummary, manifest: C.ByteManifest, bytes: Uint8Array): void {
  parsed(C.parseContract('byteManifest', manifest));
  const representation = manifest.representation;
  if (representation.kind === 'text') {
    const { encoding, bom, newline } = representation;
    const hasBom = encoding === 'utf-8' ? bytes[0] === 239 && bytes[1] === 187 && bytes[2] === 191 : encoding === 'utf-16le' ? bytes[0] === 255 && bytes[1] === 254 : bytes[0] === 254 && bytes[1] === 255;
    const decoded = new TextDecoder(encoding, { fatal: true, ignoreBOM: true }).decode(bytes);
    const kinds = new Set(decoded.match(/\r\n|\r|\n/g) ?? []);
    const actual = kinds.size === 0 ? 'none' : kinds.size > 1 ? 'mixed' : kinds.has('\r\n') ? 'crlf' : kinds.has('\r') ? 'cr' : 'lf';
    requireBundle(hasBom === bom && actual === newline, 'Evidence text representation differs from bytes.');
  } else if (representation.kind === 'json') decodeBundleJson(bytes);
  requireBundle(summary.completeness !== 'missing' && bytes.length <= PACKET_BUNDLE_LIMITS.attachmentBytes && bytes.length === manifest.byteLength && manifest.mediaType === summary.mediaType && hashBytes(bytes) === manifest.digest && (summary.digest === undefined || summary.digest === manifest.digest), 'Evidence bytes, digest, length or media type differ.');
}
const baseMedia: Record<string, string> = { 'slots.json': 'application/json', 'evidence.json': 'application/json', 'REVIEW.md': 'text/markdown; charset=utf-8' };
function parseManifest(input: unknown): PacketBundleManifest {
  const raw = object(input, ['schemaVersion', 'scope', 'packet', 'producer', 'exportId', 'observedAt', 'scopeCompleteness', 'files']);
  version(raw.schemaVersion); requireBundle(raw.scope === 'packet-read-view', 'Unsupported bundle scope.');
  const packet = validateBundlePacket(raw.packet), producer = object(raw.producer, ['name', 'version']);
  requireBundle(producer.name === '@icomment/sources', 'Unexpected producer package.'); text(producer.version); text(raw.exportId); C.asIsoDateTime(raw.observedAt);
  requireBundle(raw.scopeCompleteness === 'complete' || raw.scopeCompleteness === 'partial', 'Invalid completeness.');
  requireBundle(Array.isArray(raw.files) && raw.files.length <= PACKET_BUNDLE_LIMITS.files, 'Invalid file inventory.');
  const paths = new Set<string>();
  for (const inputFile of raw.files) {
    const file = object(inputFile, ['path', 'mediaType', 'byteLength', 'digest']); text(file.path); text(file.mediaType);
    requireBundle(Object.hasOwn(baseMedia, file.path) || /^bytes\/[0-9]{6}-[0-9]{6}\.bin$/.test(file.path), 'Unsafe or unknown payload path.');
    requireBundle(!paths.has(file.path), 'Duplicate payload path.'); paths.add(file.path); C.asByteDigest(file.digest);
    const cap = file.path.endsWith('.json') ? PACKET_BUNDLE_LIMITS.jsonBytes : file.path.startsWith('bytes/') ? PACKET_BUNDLE_LIMITS.attachmentBytes : PACKET_BUNDLE_LIMITS.totalBytes;
    requireBundle(typeof file.byteLength === 'number' && Number.isSafeInteger(file.byteLength) && file.byteLength >= 0 && file.byteLength <= cap, 'Invalid file byte length.');
    requireBundle(!baseMedia[file.path] || file.mediaType === baseMedia[file.path], 'Payload media type differs.');
  }
  requireBundle(Object.keys(baseMedia).every(p => paths.has(p)), 'Required payload is missing.');
  return { ...raw, packet } as PacketBundleManifest;
}
/** @aiPurpose Computes read-view completeness without modifying capture metadata. @aiUsage A bounded historical summary alone does not imply an export gap. */
export function bundleCompleteness(packet: C.Packet, slots: readonly PacketSlot[], evidence: readonly PacketBundleEvidence[]): 'complete' | 'partial' {
  return packet.gaps?.length || slots.some(s => s.status === 'gap' || s.gaps.length) || evidence.some(e => e.status !== 'available-content' && e.status !== 'available-bytes') ? 'partial' : 'complete';
}
function validateEvidence(slots: readonly PacketSlot[], raw: unknown, files: ReadonlyMap<string, Uint8Array>, inventory: readonly PacketBundleFile[]): readonly PacketBundleEvidence[] {
  requireBundle(Array.isArray(raw), 'Expected evidence records.');
  const results: PacketBundleEvidence[] = [], usedBytes = new Set<string>(); let offset = 0;
  for (const [slotIndex, slot] of slots.entries()) {
    if (slot.status === 'gap') continue;
    for (const [evidenceIndex, summary] of slot.item.evidence.entries()) {
      const input = raw[offset++]; requireBundle(C.isJsonObject(input), 'Missing evidence record.');
      const status = input.status;
      const fields = status === 'available-bytes' ? ['path', 'manifest'] : status === 'available-content' || status === 'external-unarchived' ? ['content'] : status === 'unavailable' || status === 'forbidden' ? ['description'] : status === 'read-failed' ? ['failure'] : [];
      const entry = object(input, ['itemId', 'summary', 'status', ...fields]);
      requireBundle(entry.itemId === slot.itemId && isDeepStrictEqual(entry.summary, summary), 'Evidence record order or historical summary differs.');
      const ref = { evidenceId: summary.evidenceId, revisionId: summary.revisionId };
      if (status === 'captured-missing') requireBundle(summary.completeness === 'missing', 'Captured-missing requires a historical gap.');
      else {
        requireBundle(summary.completeness !== 'missing', 'Captured missing evidence cannot acquire content.');
        if (status === 'available-bytes') {
          const path = bundleAttachmentPath(slotIndex, evidenceIndex); requireBundle(entry.path === path, 'Attachment ordinal differs.');
          const bytes = files.get(path); requireBundle(bytes, 'Evidence file is absent.');
          const payload = parsed(parseEvidencePayload(ref, { status: 'bytes', ref, bytes, manifest: entry.manifest }));
          requireBundle(payload.status === 'bytes', 'Invalid bytes payload.'); validateBundleBytes(summary, payload.manifest, payload.bytes);
          requireBundle(inventory.find(f => f.path === path)?.mediaType === payload.manifest.mediaType, 'Inventory/evidence media type differs.'); usedBytes.add(path);
        } else if (status === 'available-content' || status === 'external-unarchived') {
          const payload = parsed(parseEvidencePayload(ref, { status: 'available', ref, content: entry.content })); requireBundle(payload.status === 'available', 'Invalid content payload.');
          requireBundle((payload.content.kind === 'external') === (status === 'external-unarchived'), 'External references must remain unarchived.');
          if (payload.content.kind === 'inline-text' && summary.digest !== undefined) requireBundle(hashBytes(Buffer.from(payload.content.text)) === summary.digest, 'Inline source digest differs.');
        } else if (status === 'unavailable' || status === 'forbidden') parsed(parseEvidencePayload(ref, { status, ref, description: entry.description }));
        else if (status === 'read-failed') {
          const f = object(entry.failure, ['kind', 'code']);
          requireBundle(f.kind === 'client' && f.code === 'transport-unavailable' || f.kind === 'provider' && f.code === 'unavailable' || f.kind === 'domain' && (f.code === 'not-found' || f.code === 'evidence-gap'), 'Failure is not a partial-eligible evidence read.');
        } else throw new BundleError('invalid-bundle', 'Unknown evidence outcome.');
      }
      results.push(entry as PacketBundleEvidence);
    }
  }
  requireBundle(offset === raw.length, 'Extra evidence record.');
  requireBundle(inventory.filter(f => f.path.startsWith('bytes/')).every(f => usedBytes.has(f.path)), 'Unreferenced attachment.');
  return results;
}
function presented(value: unknown): string { return JSON.stringify(JSON.parse(C.canonicalJson(value as C.JsonValue)), null, 2); }
function quoted(value: unknown): string {
  // A fixed four-space block makes all supplied Markdown/HTML inert, including embedded fences.
  return String(value).split(/\r\n|\r|\n/).map(line => `    ${line}`).join('\n');
}
/** @aiPurpose Renders checked facts as an inert, derived readable view. @aiUsage Only ordinal local attachments become links; source URIs and body markup remain code text. */
export function renderPacketReview(packet: C.Packet, slots: readonly PacketSlot[], evidence: readonly PacketBundleEvidence[]): string {
  const byItem = new Map<C.ItemId, PacketBundleEvidence[]>();
  for (const entry of evidence) { const group = byItem.get(entry.itemId) ?? []; group.push(entry); byItem.set(entry.itemId, group); }
  const lines = ['# Fixed Packet review', '', `Scope: packet-read-view — ${bundleCompleteness(packet, slots, evidence).toUpperCase()}`, '', '## Packet', '', quoted(presented(packet))];
  for (const slot of slots) {
    lines.push('', '## Slot', '', quoted(slot.itemId), '', quoted(presented(slot)));
    for (const entry of byItem.get(slot.itemId) ?? []) {
      lines.push('', '### Evidence', '', quoted(presented(entry)));
      if (entry.status === 'available-bytes') lines.push('', `[Local attachment](${entry.path})`);
    }
  }
  return lines.join('\n') + '\n';
}
/** @aiPurpose Validates the same complete inventory before publication and during offline inspection. @aiUsage Internal common validator; no Client or filesystem side effects. */
export function validateBundleFiles(files: ReadonlyMap<string, Uint8Array>, maxBytes: number): { manifest: PacketBundleManifest; slots: readonly PacketSlot[]; evidence: readonly PacketBundleEvidence[] } {
  let total = 0; for (const bytes of files.values()) total += bytes.length;
  requireBundle(total <= maxBytes, 'Bundle exceeds the total byte budget.');
  const markerBytes = files.get('publication.json'), manifestBytes = files.get('manifest.json'); requireBundle(markerBytes && manifestBytes, 'Missing publication or manifest.');
  const marker = object(decodeBundleJson(markerBytes), ['schemaVersion', 'manifestDigest', 'scopeCompleteness']); version(marker.schemaVersion);
  requireBundle(C.asByteDigest(marker.manifestDigest) === hashBytes(manifestBytes), 'Publication manifest digest differs.');
  const manifest = parseManifest(decodeBundleJson(manifestBytes));
  requireBundle(marker.scopeCompleteness === manifest.scopeCompleteness, 'Publication completeness differs.');
  requireBundle(files.size === manifest.files.length + 2, 'File inventory is not closed.');
  for (const entry of manifest.files) {
    const bytes = files.get(entry.path); requireBundle(bytes && bytes.length === entry.byteLength && hashBytes(bytes) === entry.digest, 'Payload is missing or its length/digest differs.');
  }
  const slots = validateBundleSlots(manifest.packet, decodeBundleJson(files.get('slots.json')!));
  const evidence = validateEvidence(slots, decodeBundleJson(files.get('evidence.json')!), files, manifest.files);
  requireBundle(bundleCompleteness(manifest.packet, slots, evidence) === manifest.scopeCompleteness, 'Declared completeness hides a gap.');
  requireBundle(Buffer.from(files.get('REVIEW.md')!).equals(Buffer.from(renderPacketReview(manifest.packet, slots, evidence))), 'Readable view differs from checked JSON facts.');
  return { manifest, slots, evidence };
}
async function readRegular(path: string, maxBytes: number, signal?: AbortSignal): Promise<Uint8Array> {
  checkBundleSignal(signal);
  const before = await lstat(path); requireBundle(before.isFile() && !before.isSymbolicLink() && before.size <= maxBytes, 'Nonregular or oversized bundle file.');
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = await file.stat(); requireBundle(stat.isFile() && stat.dev === before.dev && stat.ino === before.ino && stat.size <= maxBytes, 'Bundle file changed before opening.');
    const bytes = Buffer.alloc(stat.size + 1); let offset = 0;
    while (offset < bytes.length) { checkBundleSignal(signal); const read = await file.read(bytes, offset, bytes.length - offset, offset); if (read.bytesRead === 0) break; offset += read.bytesRead; }
    const after = await file.stat(); requireBundle(offset === stat.size && after.size === stat.size && after.mtimeMs === stat.mtimeMs, 'Bundle file changed while reading.');
    return bytes.subarray(0, offset);
  } finally { await file.close(); }
}
async function inventory(root: string, signal?: AbortSignal): Promise<string[]> {
  const result: string[] = [];
  async function list(relative: string): Promise<void> {
    const dir = await opendir(join(root, relative));
    for await (const entry of dir) {
      checkBundleSignal(signal);
      if (!relative && entry.name === 'bytes' && entry.isDirectory()) { const before = result.length; await list('bytes'); requireBundle(result.length > before, 'Empty attachment directory is outside the inventory.'); continue; }
      const name = relative ? `${relative}/${entry.name}` : entry.name;
      requireBundle(entry.isFile() && (name === 'manifest.json' || name === 'publication.json' || Object.hasOwn(baseMedia, name) || /^bytes\/[0-9]{6}-[0-9]{6}\.bin$/.test(name)), 'Unknown path, symlink or nonregular entry.');
      result.push(name); requireBundle(result.length <= PACKET_BUNDLE_LIMITS.files + 2, 'Too many bundle files.');
    }
  }
  await list(''); return result;
}
/** @aiPurpose Verifies and reads an offline fixed Packet bundle without acquiring any Client or online configuration. @aiUsage Pass an absolute bundleDirectory and optional maxBytes/signal; complete and valid partial return verified facts, failures return no content. */
export async function inspectPacketBundle(request: InspectPacketBundleRequest, context: { readonly signal?: AbortSignal } = {}): Promise<PacketInspectionResult> {
  let bytesRead = 0;
  const base = () => ({ schemaVersion: 'icomment.cli-packet-inspect-report/1' as const, bundleDirectory: request.bundleDirectory, domainWrites: 0 as const, bytesRead });
  try {
    const maxBytes = bundleBudget(request.maxBytes); bundleDirectory(request.bundleDirectory); checkBundleSignal(context.signal);
    const dir = await lstat(request.bundleDirectory); requireBundle(dir.isDirectory() && !dir.isSymbolicLink(), 'Bundle root must be a real directory.');
    try { await lstat(join(request.bundleDirectory, 'publication.json')); }
    catch (error) { if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw new BundleError('not-published', 'Publication marker is absent.', 'incomplete'); throw error; }
    const files = new Map<string, Uint8Array>();
    async function read(name: string): Promise<Uint8Array> {
      const cap = name.endsWith('.json') ? PACKET_BUNDLE_LIMITS.jsonBytes : name.startsWith('bytes/') ? PACKET_BUNDLE_LIMITS.attachmentBytes : maxBytes;
      const bytes = await readRegular(join(request.bundleDirectory, name), Math.min(cap, maxBytes - bytesRead), context.signal);
      files.set(name, bytes); bytesRead += bytes.length; return bytes;
    }
    const marker = object(decodeBundleJson(await read('publication.json')), ['schemaVersion', 'manifestDigest', 'scopeCompleteness']); version(marker.schemaVersion);
    const manifestBytes = await read('manifest.json');
    requireBundle(C.asByteDigest(marker.manifestDigest) === hashBytes(manifestBytes), 'Publication manifest digest differs.');
    const manifest = parseManifest(decodeBundleJson(manifestBytes));
    const names = await inventory(request.bundleDirectory, context.signal);
    const expected = new Set(['publication.json', 'manifest.json', ...manifest.files.map(f => f.path)]);
    requireBundle(names.length === expected.size && names.every(n => expected.has(n)), 'File inventory is not closed.');
    for (const entry of manifest.files) await read(entry.path);
    const validated = validateBundleFiles(files, maxBytes); checkBundleSignal(context.signal);
    return { exitCode: validated.manifest.scopeCompleteness === 'complete' ? 0 : 2, report: { ...base(), status: validated.manifest.scopeCompleteness, integrity: 'verified', ...validated } };
  } catch (error) {
    const failure = error instanceof BundleError ? error : new BundleError('unreadable-bundle', 'Bundle files cannot be read or decoded safely.');
    return { exitCode: failure.classification === 'cancelled' ? 130 : 1, report: { ...base(), status: failure.classification, integrity: 'unverified', problem: { code: failure.code, message: failure.message } } };
  }
}
