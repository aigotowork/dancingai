import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { exportPacketBundle } from "@icomment/sources/cli";
import { parseContract } from "@dancingai/feedback/history-model";
import { parsePacketPage } from "@dancingai/feedback/clients";

export const hostile = '</script><script>globalThis.packetAttack=true</script><img src="https://invalid.example/leak" onerror="globalThis.packetAttack=true">';
const actor = { actorId: "offline-guru-author", kind: "user" }, time = "2026-09-25T00:00:00.000Z";
export async function exportFixture(outputDirectory, kind = "normal") {
  const bytes = Buffer.from("Historical attachment\n", "utf8");
  const digest = "sha256:" + createHash("sha256").update(bytes).digest("hex");
  const payloads = new Map();
  const makeItem = (number, statuses) => {
    const itemId = "offline-item-" + number, annotationId = "offline-annotation-" + number;
    const target = { targetId: "offline-target-" + number, resourceId: "resource-" + number, revisionId: "target-revision-" + number,
      kind: "text", selectors: [{ type: "text-quote", exact: "Frozen target " + number }], sourceCapabilities: ["text"], capturedLabel: "src/example-" + number + ".ts" };
    const evidence = statuses.map((status, index) => {
      const ref = { evidenceId: "evidence-" + number + "-" + index, revisionId: "evidence-revision-" + number + "-" + index };
      const summary = { ...ref, role: index ? "context" : "primary", mediaType: status === "bytes" ? "application/octet-stream" : "text/plain", completeness: "complete" };
      if (status === "captured-missing") return { ...summary, completeness: "missing", gap: { code: "missing-evidence", severity: "warning", description: "Missing at capture", canContinue: true } };
      if (status === "bytes") { summary.digest = digest; payloads.set(ref.evidenceId, { ok: true, value: { status: "bytes", ref, bytes, manifest: { digest, byteLength: bytes.length, mediaType: summary.mediaType, representation: { kind: "binary" } } } }); }
      else if (status === "available") payloads.set(ref.evidenceId, { ok: true, value: { status, ref, content: { kind: "inline-text", text: "Exact historical evidence " + number + "\n" + hostile } } });
      else if (status === "external") payloads.set(ref.evidenceId, { ok: true, value: { status: "available", ref, content: { kind: "external", uri: "https://invalid.example/never-fetch", expiresAt: "2026-01-01T00:00:00.000Z" } } });
      else if (status === "read-failed") payloads.set(ref.evidenceId, { ok: false, error: { kind: "client", code: "transport-unavailable", message: "Fixture transport unavailable" } });
      else payloads.set(ref.evidenceId, { ok: true, value: { status, ref, description: status + " historical evidence" } });
      return summary;
    });
    const annotation = { annotationId, projectId: "offline-guru-project", target, body: { bodyVersionId: "body-" + number + "-v1", text: number === 1 ? "Alpha historical body " + hostile : "Beta second resource", createdAt: time, createdBy: actor },
      evidenceIds: evidence.map(value => value.evidenceId), threadId: "thread-" + number, labels: ["offline"], priority: "high", workflow: "submitted", locationStatus: "captured", createdBy: actor, createdAt: time, version: 4 };
    return { status: "item", itemId, gaps: [], item: { itemId, annotation, target, evidence,
      thread: [{ messageId: "message-" + number, threadId: annotation.threadId, author: actor, kind: "comment", text: "Frozen discussion " + number, createdAt: time }] } };
  };
  const slots = kind === "empty" ? [] : [makeItem(1, kind === "partial" ? ["available", "captured-missing", "unavailable", "forbidden", "read-failed", "external"] : ["available", "bytes"]), makeItem(2, ["available"])];
  if (kind === "partial") slots.splice(1, 0, { status: "gap", itemId: "offline-gap", gaps: [{ itemId: "offline-gap", code: "packet-expired", description: "Historical slot expired", blocking: true }, { itemId: "offline-gap", code: "annotation-unavailable", description: "Historical body missing", blocking: false }] });
  const packet = { packetId: "offline-packet-" + kind, projectId: "offline-guru-project", itemIds: slots.map(slot => slot.itemId), createdAt: time, schemaVersion: "packet/1", readPolicy: "embedded-evidence",
    sourceSnapshot: slots.map(slot => slot.status === "item" ? { annotationId: slot.item.annotation.annotationId, version: slot.item.annotation.version, targetRevisionId: slot.item.target.revisionId } : { annotationId: "offline-gap-annotation", version: 7, targetRevisionId: "offline-gap-revision" }) };
  const client = {
    projectId: packet.projectId, readPacket: async () => ({ ok: true, value: packet }),
    readPacketItems: async () => ({ ok: true, value: { packetId: packet.packetId, snapshotId: packet.packetId, startIndex: 0, slots, nextCursor: null } }),
    readEvidence: async ({ ref }) => { assert(payloads.has(ref.evidenceId)); return payloads.get(ref.evidenceId); },
  };
  assert.equal(parseContract("packet", packet).ok, true, JSON.stringify(parseContract("packet", packet)));
  const page = (await client.readPacketItems()).value;
  assert.equal(parsePacketPage(page).ok, true, JSON.stringify(parsePacketPage(page)));
  const exported = await exportPacketBundle({ packetId: packet.packetId, outputDirectory, allowPartial: kind === "partial" }, { client });
  assert.equal(exported.exitCode, kind === "partial" ? 2 : 0, JSON.stringify(exported.report));
  return { packet, slots, exported: exported.report };
}
