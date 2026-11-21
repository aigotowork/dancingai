/** @aiPurpose Read a closed original CLI import batch and exact frozen bytes without applying or resuming it. */
import { lstat, opendir, realpath } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import { parseContract } from "@dancingai/feedback/history-model";
import type { CaptureTarget } from "../../../delivery/contracts.js";
import type {
  CaptureHistoryReceipts,
  CaptureHistoryResult,
  OpenCaptureHistory,
} from "../../../delivery/history-reading/index.js";
import { canonical, loadPlan, frozenBytes, readRegular } from "../journal-reading.js";
import type { ImportPlan, DeliveryJournal, PlanItem } from "../journal-reading.js";
import { hashBytes } from "../../../src/node.js";
export type CliImportHistoryRecord = {
  source: { directory: string; snapshotId: string };
  target: CaptureTarget;
  targetEvidence: "host-supplied";
  plan: ImportPlan;
  digest: string;
  state: DeliveryJournal;
};
export type CliImportHistory = {
  readonly source: CliImportHistoryRecord["source"];
  inspect(): CaptureHistoryResult<CliImportHistoryRecord>;
  bytes(index: number): CaptureHistoryResult<readonly { evidenceKey: string; bytes: Uint8Array }[]>;
  observe(
    index: number,
    receipts: CaptureHistoryReceipts,
  ): Promise<
    CaptureHistoryResult<{
      record: CliImportHistoryRecord;
      item: PlanItem;
      provider: Awaited<ReturnType<CaptureHistoryReceipts["lookup"]>>;
    }>
  >;
  close(): Promise<void>;
};
class ReadFailure extends Error {
  constructor(
    readonly reason: "invalid" | "integrity" | "limit" | "missing" | "closed",
    message: string,
  ) {
    super(message);
  }
}
function fail(reason: ReadFailure["reason"], message: string): never {
  throw new ReadFailure(reason, message);
}
const failure = (error: unknown): CaptureHistoryResult<never> => ({
  status: "unavailable",
  reason:
    error instanceof ReadFailure
      ? error.reason
      : error instanceof Error && "code" in error && error.code === "ENOENT"
        ? "missing"
        : "integrity",
  message: error instanceof Error ? error.message : String(error),
});
/** @aiPurpose Retain host-supplied original provider identity separately from the batch's encoded Project/full Actor and copy directory. @aiUsage Closed copies only; no writer lock is acquired, removed or stolen. */
export async function openCliImportHistory(input: {
  directory: string;
  target: CaptureTarget;
  limits: { maxEntries: number; maxBytes: number; maxFileBytes: number };
  verifyReceipt: OpenCaptureHistory["verifyReceipt"];
}): Promise<CaptureHistoryResult<CliImportHistory>> {
  try {
    const target = structuredClone(input.target),
      limits = input.limits;
    if (
      !isAbsolute(input.directory) ||
      !isAbsolute(target.dataDir) ||
      !["sqlite", "filesystem"].includes(target.backend) ||
      !parseContract("actor", target.actor).ok ||
      typeof input.verifyReceipt !== "function" ||
      !limits ||
      [limits.maxEntries, limits.maxBytes, limits.maxFileBytes].some((n) => !Number.isSafeInteger(n) || n < 1) ||
      limits.maxEntries > 200000 ||
      limits.maxBytes > 268435456 ||
      limits.maxFileBytes > 134217728
    )
      fail("invalid", "Explicit original target/source/verifier and finite limits required.");
    const root = await lstat(input.directory);
    if (!root.isDirectory() || root.isSymbolicLink()) fail("invalid", "Batch source must be a real directory.");
    const directory = await realpath(input.directory),
      files = new Map<string, Uint8Array>();
    let total = 0;
    for await (const entry of await opendir(directory)) {
      if (files.size >= limits.maxEntries) fail("limit", "Batch entry budget exceeded.");
      if (
        !entry.isFile() ||
        entry.isSymbolicLink() ||
        (!["plan.json", "delivery.json"].includes(entry.name) && !/^bytes-\d+-\d+\.bin$/.test(entry.name))
      )
        fail("integrity", "Batch has a writer lock, unknown entry or unsafe file.");
      const info = await lstat(join(directory, entry.name));
      if (info.size > limits.maxFileBytes || total + info.size > limits.maxBytes)
        fail("limit", "Batch byte budget exceeded.");
      const bytes = await readRegular(join(directory, entry.name), limits.maxFileBytes);
      total += bytes.length;
      files.set(entry.name, bytes);
    }
    const loaded = await loadPlan(directory),
      { plan, state } = loaded;
    if (plan.projectId !== target.projectId || canonical(plan.actor) !== canonical(target.actor))
      fail("invalid", "Batch Project or full Actor differs from original host target.");
    const expected = new Set(["plan.json", "delivery.json"]),
      owned = new Map<number, readonly { evidenceKey: string; bytes: Uint8Array }[]>();
    for (const [index, item] of plan.items.entries()) {
      const bytes = await frozenBytes(directory, item);
      for (const attachment of item.attachments) {
        expected.add(attachment.filename);
        const fact = item.request.graph.evidence.find((e) => e.evidenceKey === attachment.evidenceKey);
        if (
          !fact ||
          fact.state !== "acquired" ||
          canonical({
            digest: fact.bytes.digest,
            byteLength: fact.bytes.byteLength,
            representation: fact.bytes.representation,
          }) !==
            canonical({
              digest: { algorithm: "sha256", value: attachment.manifest.digest.slice(7) },
              byteLength: attachment.manifest.byteLength,
              representation: attachment.manifest.representation,
            }) ||
          fact.mediaType !== attachment.manifest.mediaType
        )
          fail("integrity", "Batch attachment differs from original graph.");
      }
      if (item.request.graph.evidence.filter((e) => e.state === "acquired").length !== item.attachments.length)
        fail("integrity", "Batch missing acquired bytes.");
      owned.set(
        index,
        [...bytes].map(([evidenceKey, bytes]) => ({ evidenceKey, bytes })),
      );
      const local = state.items[index]!;
      if (local.phase === "committed") {
        const valid = input.verifyReceipt(local.request!, local.receipt!);
        if (!valid.ok) fail("integrity", valid.error.message);
      }
    }
    if (files.size !== expected.size || [...expected].some((n) => !files.has(n)))
      fail("integrity", "Batch file inventory differs from original manifests.");
    for (const [name, before] of files)
      if (hashBytes(await readRegular(join(directory, name), limits.maxFileBytes)) !== hashBytes(before))
        fail("integrity", "Batch changed during read.");
    let afterCount = 0;
    for await (const entry of await opendir(directory)) {
      afterCount++;
      if (!files.has(entry.name)) fail("integrity", "Batch ownership changed during read.");
    }
    if (afterCount !== files.size) fail("integrity", "Batch entries changed.");
    const source = {
        directory,
        snapshotId: hashBytes(
          new TextEncoder().encode(canonical([...files].map(([name, b]) => [name, hashBytes(b)]).sort())),
        ),
      },
      record: CliImportHistoryRecord = { source, target, targetEvidence: "host-supplied", ...loaded };
    let closed = false,
      closing: Promise<void> | undefined;
    const active = new Set<Promise<unknown>>();
    const guard = <T>(fn: () => T): CaptureHistoryResult<T> => {
      try {
        if (closed) fail("closed", "Batch reader closed.");
        return { status: "available", value: structuredClone(fn()) };
      } catch (e) {
        return failure(e);
      }
    };
    const item = (index: number) => {
      if (!Number.isSafeInteger(index) || index < 0 || index >= plan.items.length)
        fail("missing", "Original batch item missing.");
      return plan.items[index]!;
    };
    return {
      status: "available",
      value: {
        source,
        inspect: () => guard(() => record),
        bytes: (index) =>
          guard(() => {
            item(index);
            return owned.get(index)!;
          }),
        observe(index, receipts) {
          const admitted = guard(() => item(index));
          if (admitted.status !== "available") return Promise.resolve(admitted);
          const work = (async () => {
            try {
              if (canonical(receipts.target) !== canonical(target))
                fail("invalid", "Receipt source original target differs.");
              const provider = await receipts.lookup(admitted.value.key);
              if (provider.state === "recorded") {
                const valid = input.verifyReceipt(
                  state.items[index]!.request ?? admitted.value.request,
                  provider.receipt,
                );
                if (!valid.ok) fail("integrity", valid.error.message);
              }
              return {
                status: "available" as const,
                value: structuredClone({ record, item: admitted.value, provider }),
              };
            } catch (e) {
              return failure(e);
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
      },
    };
  } catch (error) {
    return failure(error);
  }
}
