/** @aiPurpose Read a finite closed Capture SQLite copy without any journal mutation or coordinator import. */
import { DatabaseSync } from "node:sqlite";
import { lstat, realpath, readFile } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import { pathToFileURL } from "node:url";
import { asProjectId, parseContract } from "@dancingai/feedback/history-model";
import { parseClientCommandRequest, parseClientCommandResult } from "@dancingai/feedback/clients";
import type { CaptureIntent, CaptureDeliveryState } from "../contracts.js";
import { encode, validateIntent, json, digest, bytes, type EncodedIntent } from "../codec.js";
import type {
  CaptureHistoryFailure,
  CaptureHistoryRecord,
  CaptureHistoryReader,
  CaptureHistoryResult,
  OpenCaptureHistory,
} from "./index.js";
class ReadFailure extends Error {
  constructor(
    readonly reason: CaptureHistoryFailure["reason"],
    message: string,
  ) {
    super(message);
  }
}
function fail(reason: CaptureHistoryFailure["reason"], message: string): never {
  throw new ReadFailure(reason, message);
}
const failure = (error: unknown): CaptureHistoryFailure => ({
  status: "unavailable",
  reason:
    error instanceof ReadFailure
      ? error.reason
      : error instanceof Error && "code" in error && error.code === "ENOENT"
        ? "missing"
        : "integrity",
  message: error instanceof Error ? error.message : String(error),
});
/** @aiPurpose Pin validated records from an immutable read-only SQLite connection, then close it before returning. @aiUsage No mkdir, migration, checkpoint or writer dependency; source must remain closed and stable during opening. */
export async function openCaptureHistory(
  input: OpenCaptureHistory,
): Promise<CaptureHistoryResult<CaptureHistoryReader>> {
  let sql: DatabaseSync | undefined;
  try {
    const target = structuredClone(input.target),
      limits = { ...input.limits };
    if (
      !isAbsolute(input.directory) ||
      !isAbsolute(target.dataDir) ||
      !["sqlite", "filesystem"].includes(target.backend) ||
      !parseContract("actor", target.actor).ok ||
      typeof input.verifyReceipt !== "function"
    )
      fail("invalid", "Explicit source, original complete target and canonical verifier required.");
    asProjectId(target.projectId);
    if (
      [limits.maxEntries, limits.maxBytes, limits.maxDatabaseBytes].some((value) => !Number.isSafeInteger(value) || value < 1) ||
      limits.maxEntries > 4096 ||
      limits.maxBytes > 268435456 ||
      limits.maxDatabaseBytes > 536870912
    )
      fail("invalid", "Finite Capture reader budgets required.");
    const directory = await realpath(input.directory);
    if (!(await lstat(input.directory)).isDirectory()) fail("invalid", "Source directory must be real, not a symlink.");
    const path = join(directory, "capture-journal.sqlite");
    for (const suffix of ["-wal", "-journal", "-shm"]) {
      const info = await lstat(path + suffix).catch((error) => {
        if (error.code === "ENOENT") return undefined;
        throw error;
      });
      if (info && (!info.isFile() || info.isSymbolicLink() || info.size > 0))
        fail("unsupported", "Capture history requires a closed copy without WAL/SHM/rollback state.");
    }
    const stat = await lstat(path);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1)
      fail("integrity", "Capture database must be one regular file.");
    if (stat.size > limits.maxDatabaseBytes) fail("limit", "Capture database exceeds byte budget.");
    const original = await readFile(path),
      snapshotId = digest(original);
    sql = new DatabaseSync(`${pathToFileURL(path).href}?immutable=1`, {
      readOnly: true,
      allowExtension: false,
      enableDoubleQuotedStringLiterals: false,
    });
    const schema = sql
      .prepare("SELECT name,type,sql FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%' ORDER BY name")
      .all();
    if (
      schema.length !== 2 ||
      schema.some((row) => row.type !== "table") ||
      schema.map((row) => row.name).join(",") !== "captures,metadata" ||
      sql.prepare("PRAGMA user_version").get()?.user_version !== 0 ||
      sql.prepare("PRAGMA application_id").get()?.application_id !== 0
    )
      fail("unsupported", "Unknown Capture SQLite schema.");
    for (const [name, expected] of [
      ["metadata", "id:INTEGER,value:TEXT"],
      ["captures", "id:TEXT,intent:TEXT,digest:TEXT,revision:INTEGER,delivery:TEXT,size:INTEGER"],
    ]) {
      const columns = sql
        .prepare(`PRAGMA table_info(${name})`)
        .all()
        .map((row) => `${row.name}:${row.type}`)
        .join(",");
      if (columns !== expected) fail("unsupported", "Unknown Capture table columns.");
    }
    if (sql.prepare("PRAGMA quick_check").get()?.quick_check !== "ok")
      fail("integrity", "Capture SQLite integrity check failed.");
    const metadataRows = sql.prepare("SELECT id,value FROM metadata").all();
    if (metadataRows.length !== 1 || metadataRows[0]?.id !== 1 || typeof metadataRows[0].value !== "string")
      fail("integrity", "Invalid Capture metadata.");
    if (bytes(metadataRows[0].value) > limits.maxBytes) fail("limit", "Capture metadata exceeds the byte budget.");
    const metadata = JSON.parse(metadataRows[0].value);
    if (metadata.format !== "harness.capture-journal/1") fail("unsupported", "Unsupported Capture journal format.");
    if (json(metadata.target) !== json(target)) fail("invalid", "Capture original target or full Actor differs.");
    if (
      !Number.isSafeInteger(metadata.maxEntries) ||
      metadata.maxEntries < 1 ||
      metadata.maxEntries > 4096 ||
      !Number.isSafeInteger(metadata.maxBytes) ||
      metadata.maxBytes < 1 ||
      metadata.maxBytes > 268435456
    )
      fail("integrity", "Invalid original Capture retention policy.");
    const records = new Map<string, CaptureHistoryRecord>();
    let consumed = 0;
    for (const row of sql
      .prepare("SELECT id,intent,digest,revision,delivery,size FROM captures ORDER BY id")
      .iterate()) {
      if (records.size >= limits.maxEntries || records.size >= metadata.maxEntries)
        fail("limit", "Capture entry budget exceeded.");
      if (typeof row.intent !== "string" || typeof row.delivery !== "string" || typeof row.id !== "string")
        fail("integrity", "Invalid Capture row.");
      const size = bytes(row.intent) + bytes(row.delivery);
      consumed += size;
      if (consumed > limits.maxBytes || consumed > metadata.maxBytes)
        fail("limit", "Capture retained bytes exceed budget.");
      if (
        row.size !== size ||
        digest(row.intent) !== row.digest ||
        !Number.isSafeInteger(row.revision) ||
        Number(row.revision) < 0
      )
        fail("integrity", "Capture size/digest/revision differs.");
      const encoded: EncodedIntent = JSON.parse(row.intent);
      const intent: CaptureIntent = {
        ...encoded,
        attachments: encoded.attachments.map(({ base64, ...attachment }) => {
          const decoded = Buffer.from(base64, "base64");
          if (decoded.toString("base64") !== base64) fail("integrity", "Noncanonical original attachment bytes.");
          return { ...attachment, bytes: Uint8Array.from(decoded) };
        }),
      };
      validateIntent(intent, target);
      if (intent.id !== row.id || encode(intent) !== row.intent)
        fail("integrity", "Original Capture reference/encoding differs.");
      const delivery: CaptureDeliveryState = JSON.parse(row.delivery);
      if (!["prepared", "dispatching", "unknown", "committed", "rejected"].includes(delivery.status))
        fail("integrity", "Unknown Capture delivery state.");
      if (delivery.status !== "prepared") {
        if (!Array.isArray(delivery.stages)) fail("integrity", "Missing original stage receipts.");
        for (const stage of delivery.stages) {
          const attachment = intent.attachments.find((item) => item.evidenceKey === stage.evidenceKey);
          if (
            !attachment ||
            json(stage.stageKey) !==
              json({
                mutation: intent.key,
                captureId: intent.request.graph.captureId,
                evidenceKey: stage.evidenceKey,
              }) ||
            json(stage.manifest) !== json(attachment.manifest) ||
            stage.projectId !== target.projectId ||
            stage.captureId !== intent.request.graph.captureId
          )
            fail("integrity", "Original stage/attachment identity differs.");
        }
        if (new Set(delivery.stages.map((stage) => stage.evidenceKey)).size !== delivery.stages.length)
          fail("integrity", "Duplicate Capture stages.");
      }
      if ((delivery.status === "unknown" || delivery.status === "rejected") && typeof delivery.reason !== "string")
        fail("integrity", "Missing original delivery reason.");
      if (delivery.status === "committed") {
        const parsed = parseClientCommandRequest(
          "submitCapture",
          { ...intent.request, stages: delivery.stages },
          intent.key,
        );
        if (
          !parsed.ok ||
          !parseClientCommandResult(intent.key, { status: "committed", receipt: delivery.receipt }).ok ||
          !input.verifyReceipt(parsed.value, delivery.receipt).ok
        )
          fail("integrity", "Stored Capture receipt differs from original request.");
      }
      records.set(row.id, { intent, revision: Number(row.revision), delivery, digest: String(row.digest) });
    }
    if (digest(await readFile(path)) !== snapshotId) fail("integrity", "Capture source changed while reading.");
    sql.close();
    sql = undefined;
    let closed = false,
      closing: Promise<void> | undefined;
    const active = new Set<Promise<unknown>>();
    function guard<T>(work: () => T): CaptureHistoryResult<T> {
      try {
        if (closed) fail("closed", "Capture reader closed.");
        return { status: "available", value: structuredClone(work()) };
      } catch (error) {
        return failure(error);
      }
    }
    const get = (reference: string) => {
      const record = records.get(reference);
      if (!record) fail("missing", "Original intent absent; execution remains unknown.");
      return record;
    };
    const reader: CaptureHistoryReader = {
      source: { directory, snapshotId, target: structuredClone(target) },
      list: () => guard(() => [...records.keys()]),
      inspect: (reference) => guard(() => get(reference)),
      observe(reference, receipts) {
        const admitted = guard(() => get(reference));
        if (admitted.status !== "available") return Promise.resolve(admitted);
        const work = (async () => {
          try {
            const record = admitted.value;
            if (json(receipts.target) !== json(target))
              fail("invalid", "Receipt source original target/full Actor differs.");
            const provider = await receipts.lookup(structuredClone(record.intent.key));
            if (provider.state === "recorded") {
              const request = {
                ...record.intent.request,
                stages: record.delivery.status === "prepared" ? [] : record.delivery.stages,
              };
              if (
                !parseClientCommandResult(record.intent.key, { status: "committed", receipt: provider.receipt }).ok ||
                !input.verifyReceipt(request, provider.receipt).ok
              )
                fail("integrity", "Provider receipt differs from original Capture request.");
            }
            return { status: "available" as const, value: structuredClone({ record, provider }) };
          } catch (error) {
            return failure(error);
          }
        })();
        active.add(work);
        void work.finally(() => active.delete(work));
        return work;
      },
      close() {
        closed = true;
        return (closing ??= Promise.allSettled([...active]).then(() => undefined));
      },
    };
    return { status: "available", value: reader };
  } catch (error) {
    return failure(error);
  } finally {
    sql?.close();
  }
}
