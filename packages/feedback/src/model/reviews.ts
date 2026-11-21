import { asIsoDateTime, asItemId } from "./ids.js";
import { rejected, snapshot } from "./internal.js";
import type {
  Annotation, AnnotationId, DomainResult, Evidence, EvidenceSummary, ItemId,
  Packet, PacketBundle, PacketGap, PacketId, PacketItem,
} from "./types.js";

/** @aiPurpose Derives an item identity stable within its Packet. @aiUsage Always address this ID together with packetId. */
export function packetItemIdForAnnotation(annotationId: AnnotationId): ItemId {
  return asItemId(`item-${annotationId}`);
}

/** @aiPurpose Projects evidence into immutable Packet metadata without reading bytes. @aiUsage Preserve missing-at-capture separately from later read availability. */
export function summarizeEvidence(evidence: Evidence): EvidenceSummary {
  const base = { evidenceId: evidence.evidenceId, revisionId: evidence.revisionId, role: evidence.role, mediaType: evidence.mediaType };
  return snapshot(evidence.completeness === "missing" ? { ...base, completeness: "missing", gap: evidence.gap } : { ...base, completeness: evidence.completeness, digest: evidence.digest });
}

/** @aiPurpose Carries frozen item identity on both successful and gap reads. @aiUsage Consumers must retain this scope when replying to a Packet. */
export type PacketItemRead = {
  readonly packetId: PacketId; readonly itemId: ItemId; readonly annotationId: AnnotationId;
  readonly annotationVersion: number; readonly targetRevisionId: Annotation["target"]["revisionId"];
  readonly item?: PacketItem; readonly gaps: ReadonlyArray<PacketGap>;
};

/** @aiPurpose Reads an already-frozen item with explicit permission and expiry checks. @aiUsage Application supplies current authorization decisions; this function implements no identity or policy engine. */
export function readPacketItem(bundle: PacketBundle, itemId: ItemId, access: { readonly allowed: boolean; readonly itemAllowed: boolean; readonly now: Packet["createdAt"] }): DomainResult<PacketItemRead> {
  try { asIsoDateTime(access.now); } catch { return rejected("validation", "packet read time must be a valid UTC instant"); }
  if (!access.allowed) return rejected("permission-denied", "packet access denied");
  if (bundle.packet.expiresAt && Date.parse(access.now) >= Date.parse(bundle.packet.expiresAt)) return rejected("packet-expired", "packet has expired");
  if (!access.itemAllowed) return rejected("permission-denied", "packet item access denied");
  const index = bundle.packet.itemIds.indexOf(itemId);
  const entry = bundle.packet.sourceSnapshot[index];
  if (index < 0 || !entry) return rejected("not-found", "item is outside packet scope");
  return { ok: true, value: snapshot({ packetId: bundle.packet.packetId, itemId, annotationId: entry.annotationId, annotationVersion: entry.version, targetRevisionId: entry.targetRevisionId, item: bundle.items.find(item => item.itemId === itemId), gaps: (bundle.packet.gaps ?? []).filter(gap => gap.itemId === itemId) }) };
}
