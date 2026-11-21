/** @aiPurpose Retain original Packet read/evidence CLI output over a narrow historical reader. */
import * as C from '@dancingai/feedback/history-model';
import {readPacketPages} from '@dancingai/feedback/clients';
import type {PacketPage, QueryResult} from '@dancingai/feedback/clients';
import type {PacketAgentClient} from '@dancingai/feedback/clients';
type PacketReadClient = Pick<PacketAgentClient, 'projectId' | 'readPacket' | 'readPacketItems' | 'readEvidence'>;
/** @aiPurpose Read fixed Packet pages or evidence without a complete mutable ProjectClient. @aiUsage The caller checks the original config/session and owns reader close; input and output retain the previous command protocol. */
export async function runPacketReadCommand(command: string, values: Readonly<Record<string, unknown>>, client: PacketReadClient, signal?: AbortSignal): Promise<{output: unknown; exitCode: number}> {
  if (command === "packet read") {
    const packetId = C.asPacketId(value(values, "packet"));
    if (values.all !== true) return queryReport(await client.readPacketItems({ packetId, pageSize: pageSize(values), ...(optional(values, "cursor") ? { cursor: value(values, "cursor") } : {}) }, { signal }));
    if (values.cursor !== undefined) throw new TypeError("--all starts from the fixed Packet's first slot; omit --cursor");
    const pages: PacketPage[] = [];
    for await (const page of readPacketPages(client, packetId, { pageSize: pageSize(values), signal })) {
      if (!page.ok) return { output: { ...page, partialPages: pages }, exitCode: 1 };
      pages.push(page.value);
    }
    return { output: { ok: true, packetId, pages }, exitCode: 0 };
  }
  if (command === "packet evidence") {
    const result = await client.readEvidence({ packetId: C.asPacketId(value(values, "packet")), itemId: C.asItemId(value(values, "item")), ref: { evidenceId: C.asEvidenceId(value(values, "evidence")), revisionId: C.asRevisionId(value(values, "revision")) } }, { signal });
    if (result.ok && result.value.status === "bytes") return { output: { ok: true, value: { ...result.value, bytes: Buffer.from(result.value.bytes).toString("base64"), byteEncoding: "base64" } }, exitCode: 0 };
    return queryReport(result);
  }
  throw new TypeError("Expected packet read or packet evidence");
}
function queryReport<T>(result: QueryResult<T>) {return {output: result, exitCode: result.ok ? 0 : 1};}
function optional(values: Readonly<Record<string, unknown>>, name: string): string | undefined { const found = values[name]; if (found === undefined) return undefined; if (typeof found !== "string" || !found) throw new TypeError(`--${name} requires a value`); return found; }
function value(values: Readonly<Record<string, unknown>>, name: string): string { const found = optional(values, name); if (found === undefined) throw new TypeError(`--${name} is required`); return found; }
function positive(raw: string, name: string): number { const parsed = Number(raw); if (!Number.isSafeInteger(parsed) || parsed < 1) throw new TypeError(`--${name} must be a positive integer`); return parsed; }
function pageSize(values: Readonly<Record<string, unknown>>): number { return positive(optional(values, "page-size") ?? "50", "page-size"); }
