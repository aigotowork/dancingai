import * as C from "../model/index.js";
import { callClientQuery } from "./calls.js";
import type { CallOptions, ClientError, EvidencePayload, PacketPage, PacketSlot, ProjectClient, QueryResult } from "./index.js";

type PacketReaderClient = Pick<ProjectClient, "projectId" | "readPacket" | "readPacketItems">;
type LocalErrorCode = Extract<ClientError, { kind: "client" }>["code"];

function invalid(message: string): never { throw new TypeError(message); }
function validation<T>(error: unknown): C.DomainResult<T> {
  return { ok: false, error: { code: "validation", message: error instanceof Error ? error.message : "Invalid Packet value", retryable: false } };
}
function unwrap<T>(result: C.DomainResult<T>): T {
  if (!result.ok) invalid(result.error.message);
  return result.value;
}
function record(input: unknown, required: readonly string[], optional: readonly string[] = []): Record<string, unknown> {
  if (input === null || typeof input !== "object" || ![Object.prototype, null].includes(Object.getPrototypeOf(input))) invalid("Expected a plain object");
  const value = input as Record<string, unknown>;
  if (required.some(key => !Object.hasOwn(value, key)) || Object.keys(value).some(key => !required.includes(key) && !optional.includes(key))) invalid("Missing or unknown value field");
  return value;
}
function text(value: unknown): string {
  if (typeof value !== "string" || !value.trim() || /[\u0000-\u001f]/.test(value)) invalid("Expected nonempty text without control characters");
  return value;
}

const gapCodes: Record<C.PacketGap["code"], true> = {
  "evidence-unavailable": true, "permission-denied": true, "annotation-unavailable": true, "packet-expired": true,
};
function parseGap(input: unknown, itemId: C.ItemId): C.PacketGap {
  const value = record(input, ["code", "description", "blocking"], ["itemId", "evidenceIds"]);
  if (typeof value.code !== "string" || !Object.hasOwn(gapCodes, value.code) || typeof value.blocking !== "boolean") invalid("Invalid Packet gap");
  if (Object.hasOwn(value, "itemId") && C.asItemId(value.itemId) !== itemId) invalid("Gap belongs to a different item");
  let evidenceIds: C.EvidenceId[] | undefined;
  if (Object.hasOwn(value, "evidenceIds")) {
    if (!Array.isArray(value.evidenceIds)) invalid("Expected gap evidence IDs");
    evidenceIds = value.evidenceIds.map(C.asEvidenceId);
    if (new Set(evidenceIds).size !== evidenceIds.length) invalid("Duplicate gap evidence IDs");
  }
  return {
    code: value.code as C.PacketGap["code"], description: text(value.description), blocking: value.blocking,
    ...(Object.hasOwn(value, "itemId") ? { itemId } : {}), ...(evidenceIds ? { evidenceIds } : {}),
  };
}
function parseSlot(input: unknown): PacketSlot {
  const value = record(input, ["status", "itemId", "gaps"], ["item"]);
  const itemId = C.asItemId(value.itemId);
  if (!Array.isArray(value.gaps)) invalid("Expected Packet slot gaps");
  const gaps = value.gaps.map(gap => parseGap(gap, itemId));
  if (value.status === "gap") {
    if (Object.hasOwn(value, "item") || gaps.length === 0) invalid("A missing item requires gaps and no item payload");
    return { status: "gap", itemId, gaps: [gaps[0]!, ...gaps.slice(1)] };
  }
  if (value.status !== "item") invalid("Unknown Packet slot status");
  const item = unwrap(C.parseContract("packetItem", value.item));
  if (item.itemId !== itemId) invalid("Slot and item IDs differ");
  return { status: "item", itemId, item, gaps };
}

/** @aiPurpose Decodes one fixed Packet page without dropping historical gap slots. @aiUsage Compose with parseClientQueryResult; readPacketPages additionally verifies the original manifest and cursor progression. */
export function parsePacketPage(input: unknown): C.DomainResult<PacketPage> {
  try {
    if (!C.isJsonObject(input)) invalid("Expected a JSON Packet page");
    const value = record(input, ["packetId", "snapshotId", "startIndex", "slots", "nextCursor"]);
    const packetId = C.asPacketId(value.packetId);
    const snapshotId = C.asPacketId(value.snapshotId);
    if (snapshotId !== packetId) invalid("Packet page changed snapshot");
    if (typeof value.startIndex !== "number" || !Number.isSafeInteger(value.startIndex) || value.startIndex < 0) invalid("Expected a nonnegative safe startIndex");
    if (!Array.isArray(value.slots)) invalid("Expected Packet slots");
    const slots = value.slots.map(parseSlot);
    if (new Set(slots.map(slot => slot.itemId)).size !== slots.length) invalid("Duplicate Packet slots");
    const nextCursor = value.nextCursor === null ? null : text(value.nextCursor);
    if (nextCursor !== null && slots.length === 0) invalid("Nonterminal page did not advance");
    return { ok: true, value: { packetId, snapshotId, startIndex: value.startIndex, slots, nextCursor } };
  } catch (error) { return validation(error); }
}

/** @aiPurpose Decodes on-demand evidence for exactly the requested frozen reference. @aiUsage Pass this value parser to parseClientQueryResult; bytes are copied and length-checked, while membership, permissions and digest truth remain provider responsibilities. */
export function parseEvidencePayload(expectedRef: C.EvidenceRef, input: unknown): C.DomainResult<EvidencePayload> {
  try {
    const expected = unwrap(C.parseContract("evidenceRef", expectedRef));
    if (input === null || typeof input !== "object") invalid("Expected evidence payload");
    if ((input as { status?: unknown }).status === "bytes") {
      const value = record(input, ["status", "ref", "bytes", "manifest"]);
      const ref = unwrap(C.parseContract("evidenceRef", value.ref));
      if (ref.evidenceId !== expected.evidenceId || ref.revisionId !== expected.revisionId) invalid("Evidence payload does not match the requested ref");
      const manifest = unwrap(C.parseContract("byteManifest", value.manifest));
      if (!(value.bytes instanceof Uint8Array) || value.bytes.byteLength !== manifest.byteLength) invalid("Evidence bytes do not match manifest byteLength");
      return { ok: true, value: { status: "bytes", ref, bytes: new Uint8Array(value.bytes), manifest } };
    }
    const value = unwrap(C.parseContract("evidenceReadResult", input));
    if (value.ref.evidenceId !== expected.evidenceId || value.ref.revisionId !== expected.revisionId) invalid("Evidence payload does not match the requested ref");
    if (value.status === "available") {
      if (value.content.kind === "blob") invalid("Client evidence must carry bytes, not a storage blob reference");
      return { ok: true, value: { ...value, content: value.content } };
    }
    return { ok: true, value };
  } catch (error) { return validation(error); }
}

function localError(code: LocalErrorCode, message: string): QueryResult<never> {
  return { ok: false, error: { kind: "client", code, message } };
}

function pageProblem(page: PacketPage, packet: C.Packet, offset: number, pageSize: number, cursors: ReadonlySet<string>): string | undefined {
  if (page.packetId !== packet.packetId || page.snapshotId !== packet.packetId) return "Packet page changed snapshot";
  if (page.startIndex !== offset || page.slots.length > pageSize) return "Packet page skipped slots or exceeded pageSize";
  const end = offset + page.slots.length;
  if (end > packet.itemIds.length) return "Packet page has extra slots";
  for (const [index, slot] of page.slots.entries()) {
    if (slot.itemId !== packet.itemIds[offset + index]) return "Packet slots are not in the original order";
    if (slot.status === "item") {
      const frozen = packet.sourceSnapshot[offset + index]!;
      const annotation = slot.item.annotation;
      if (annotation.projectId !== packet.projectId || annotation.annotationId !== frozen.annotationId || annotation.version !== frozen.version || annotation.target.revisionId !== frozen.targetRevisionId) return "Packet item does not match its frozen annotation version";
    }
  }
  if (page.nextCursor === null && end !== packet.itemIds.length) return "Terminal page omitted fixed Packet slots";
  if (page.nextCursor !== null && (end >= packet.itemIds.length || cursors.has(page.nextCursor))) return "Packet cursor repeated or continued beyond the manifest";
  return undefined;
}

/** @aiPurpose Reads fixed Packet pages lazily and retains each historical gap position. @aiUsage Supply a project-scoped client and positive pageSize; consume until nextCursor=null, or stop after the single query/protocol error. Cancellation ends this wait without closing the borrowed client. */
export async function* readPacketPages(client: PacketReaderClient, packetId: C.PacketId, options: { readonly pageSize: number; readonly signal?: AbortSignal }): AsyncGenerator<QueryResult<PacketPage>, void, unknown> {
  const { pageSize, signal } = options;
  if (signal?.aborted) { yield localError("cancelled", "Packet read cancelled"); return; }
  try {
    C.asPacketId(packetId);
    if (!Number.isSafeInteger(pageSize) || pageSize < 1) invalid("pageSize must be a positive safe integer");
  } catch (error) {
    const result = validation<never>(error);
    if (!result.ok) yield { ok: false, error: { kind: "domain", error: result.error } };
    return;
  }
  const callOptions: CallOptions = signal ? { signal } : {};
  const metadata = await callClientQuery(() => client.readPacket(packetId, callOptions), input => C.parseContract("packet", input), callOptions);
  if (!metadata.ok) { yield metadata; return; }
  const packet = metadata.value;
  if (packet.packetId !== packetId || packet.projectId !== client.projectId) {
    yield localError("invalid-response", "Packet metadata does not match the requested scope"); return;
  }
  const cursors = new Set<string>();
  let cursor: string | undefined;
  let offset = 0;
  while (true) {
    const page = await callClientQuery(() => client.readPacketItems({ packetId, pageSize, ...(cursor === undefined ? {} : { cursor }) }, callOptions), parsePacketPage, callOptions);
    if (!page.ok) { yield page; return; }
    const problem = pageProblem(page.value, packet, offset, pageSize, cursors);
    if (problem) { yield localError("invalid-response", problem); return; }
    const nextCursor = page.value.nextCursor;
    offset += page.value.slots.length;
    if (nextCursor !== null) { cursors.add(nextCursor); cursor = nextCursor; }
    yield page;
    if (nextCursor === null) return;
  }
}
