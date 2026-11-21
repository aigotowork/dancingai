/** @aiPurpose Read a closed original VSCode local queue without acquiring its writer or provider. */
import { lstat, open, readdir, realpath } from "node:fs/promises";
import { constants } from "node:fs";
import { isAbsolute, join } from "node:path";
import type {
  CaptureHistoryReceipts,
  CaptureHistoryResult,
  OpenCaptureHistory,
} from "../../../delivery/history-reading/index.js";
import {
  association,
  canonical,
  checkedBytes,
  checkedConnection,
  checkedProjectTarget,
  deliveryFrom,
  digest,
  intentFrom,
  registrationFrom,
  unwrap,
  LOCAL_QUEUE_LIMITS,
} from "../delivery-codec.js";
import type {
  LocalAssociation,
  PreparedLocalIntent,
  CaptureDelivery,
  ConfirmedAssociation,
  PendingAssociation,
} from "../delivery-codec.js";
import type { VscodeProjectTarget } from "../host-contract.js";
export type VscodeHistoryRecord = {
  reference: string;
  digest: string;
  value: PreparedLocalIntent;
  delivery?: CaptureDelivery;
  targetEvidence: "requested" | "confirmed";
};
export type VscodeHistoryAssociation = {
  association: LocalAssociation;
  connection?: ConfirmedAssociation;
  registration?: PendingAssociation;
};
export type VscodeCaptureHistory = {
  readonly source: { directory: string; snapshotId: string; target?: VscodeProjectTarget };
  associations(): CaptureHistoryResult<readonly VscodeHistoryAssociation[]>;
  list(): CaptureHistoryResult<readonly string[]>;
  inspect(reference: string): CaptureHistoryResult<VscodeHistoryRecord>;
  observe(
    reference: string,
    receipts: CaptureHistoryReceipts,
  ): Promise<
    CaptureHistoryResult<{
      record: VscodeHistoryRecord;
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
/** @aiPurpose Pin only original associations for an explicit complete target and keep unconfirmed Actor identity visibly partial. @aiUsage Existing writer/recovery markers block reading; use a normally closed queue or closed copy, never remove markers here. */
export async function openVscodeCaptureHistory(input: {
  directory: string;
  target?: VscodeProjectTarget;
  limits: { maxEntries: number; maxBytes: number };
  verifyReceipt: (
    request: Parameters<OpenCaptureHistory["verifyReceipt"]>[0],
    receipt: Parameters<OpenCaptureHistory["verifyReceipt"]>[1],
    target: VscodeProjectTarget,
  ) => ReturnType<OpenCaptureHistory["verifyReceipt"]>;
}): Promise<CaptureHistoryResult<VscodeCaptureHistory>> {
  try {
    const target = input.target ? checkedProjectTarget(input.target) : undefined,
      { maxEntries, maxBytes } = input.limits;
    if (
      !isAbsolute(input.directory) ||
      !Number.isSafeInteger(maxEntries) ||
      maxEntries < 1 ||
      maxEntries > 8192 ||
      !Number.isSafeInteger(maxBytes) ||
      maxBytes < 1 ||
      maxBytes > LOCAL_QUEUE_LIMITS.totalBytes ||
      typeof input.verifyReceipt !== "function"
    )
      fail("invalid", "Explicit source, target, verifier and finite limits required.");
    const dirInfo = await lstat(input.directory);
    if (!dirInfo.isDirectory() || dirInfo.isSymbolicLink()) fail("invalid", "Queue source must be a real directory.");
    const directory = await realpath(input.directory),
      snapshots = new Map<string, Buffer>();
    let count = 0,
      total = 0;
    async function names(path: string) {
      const info = await lstat(path);
      if (!info.isDirectory() || info.isSymbolicLink()) fail("integrity", "Queue directories must be real.");
      const names = await readdir(path);
      count += names.length;
      if (count > maxEntries) fail("limit", "Queue entry budget exceeded.");
      return names.sort();
    }
    async function read(path: string, maximum: number) {
      const info = await lstat(path);
      if (!info.isFile() || info.isSymbolicLink()) fail("integrity", "Queue file must be regular.");
      if (info.size > maximum || total + info.size > maxBytes) fail("limit", "Queue byte budget exceeded.");
      const f = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
      try {
        const before = await f.stat(),
          value = await f.readFile(),
          after = await f.stat();
        if (
          before.dev !== info.dev ||
          before.ino !== info.ino ||
          before.size !== value.length ||
          before.size !== after.size ||
          before.mtimeMs !== after.mtimeMs ||
          before.ctimeMs !== after.ctimeMs
        )
          fail("integrity", "Queue changed during read.");
        total += value.length;
        snapshots.set(path, value);
        return value;
      } finally {
        await f.close();
      }
    }
    const folders = ["associations", "intents", "connections", "deliveries", "registrations"],
      rootNames = await names(directory);
    if (rootNames.some((n) => !folders.includes(n)) || folders.some((n) => !rootNames.includes(n)))
      fail("integrity", "Queue contains writer/recovery markers, unknown entries or missing folders.");
    const groups = new Map<string, string[]>();
    for (const folder of folders) groups.set(folder, await names(join(directory, folder)));
    const all = new Map<string, VscodeHistoryAssociation>();
    for (const name of groups.get("associations")!) {
      const a = association(
        unwrap(await read(join(directory, "associations", name), LOCAL_QUEUE_LIMITS.metadataBytes)),
      );
      if (name !== a.id + ".json") fail("integrity", "Association filename differs.");
      all.set(a.id, { association: a });
    }
    for (const folder of ["connections", "registrations"] as const)
      for (const name of groups.get(folder)!) {
        const a = all.get(name.slice(0, -5));
        if (!a || name !== a.association.id + ".json") fail("integrity", "Sidecar lacks original association.");
        const raw = unwrap(await read(join(directory, folder, name), LOCAL_QUEUE_LIMITS.metadataBytes));
        if (folder === "connections") a.connection = checkedConnection(raw, a.association);
        else a.registration = registrationFrom(raw, a.association);
      }
    const records = new Map<string, VscodeHistoryRecord>(),
      selected = new Map<string, VscodeHistoryAssociation>();
    for (const [id, a] of all) {
      const requested = a.association;
      if (!target) {
        selected.set(id, a);
        continue;
      }
      if (
        requested.backend !== target.backend ||
        requested.dataDir !== target.dataDir ||
        requested.projectId !== target.projectId ||
        requested.actorId !== target.actor.actorId
      )
        continue;
      for (const full of [a.connection?.target, a.registration?.target])
        if (full && canonical(full) !== canonical(target)) fail("invalid", "Original full Actor/target differs.");
      selected.set(id, a);
    }
    const deliveries = new Set(groups.get("deliveries")!);
    for (const name of groups.get("intents")!) {
      const path = join(directory, "intents", name),
        entries = await names(path),
        intent = intentFrom(unwrap(await read(join(path, "intent.json"), LOCAL_QUEUE_LIMITS.metadataBytes)));
      if (
        name !== intent.id ||
        (all.has(intent.association.id) &&
          canonical(intent.association) !== canonical(all.get(intent.association.id)!.association))
      )
        fail("integrity", "Intent original association differs.");
      if (
        entries.length !== intent.attachments.length + 1 ||
        entries.some((n) => n !== "intent.json" && !intent.attachments.some((_, i) => n === `${i}.bin`))
      )
        fail("integrity", "Intent files differ from manifest.");
      if (!all.has(intent.association.id)) {
        const a = intent.association;
        all.set(a.id, { association: a });
        if (
          !target ||
          (a.backend === target.backend &&
            a.dataDir === target.dataDir &&
            a.projectId === target.projectId &&
            a.actorId === target.actor.actorId)
        )
          selected.set(a.id, { association: a });
      }
      const bytes = [];
      for (const [i, a] of intent.attachments.entries())
        bytes.push(await read(join(path, `${i}.bin`), a.manifest.byteLength));
      const value = { intent, bytes: checkedBytes({ intent, bytes }) };
      let delivery: CaptureDelivery | undefined;
      if (deliveries.delete(name + ".json")) {
        delivery = deliveryFrom(
          unwrap(await read(join(directory, "deliveries", name + ".json"), LOCAL_QUEUE_LIMITS.metadataBytes)),
          value,
        );
        if (delivery.phase === "settled" && delivery.result.status === "committed") {
          const valid = input.verifyReceipt(
            delivery.request,
            delivery.result.receipt,
            delivery.ready.connection.target,
          );
          if (!valid.ok) fail("integrity", valid.error.message);
        }
      }
      if (selected.has(intent.association.id)) {
        if (target && delivery && canonical(delivery.ready.connection.target) !== canonical(target))
          fail("invalid", "Delivery original target differs.");
        records.set(name, {
          reference: name,
          digest: "sha256:" + digest(canonical(intent)),
          value,
          ...(delivery ? { delivery } : {}),
          targetEvidence: delivery || selected.get(intent.association.id)?.connection ? "confirmed" : "requested",
        });
      }
    }
    if (deliveries.size) fail("integrity", "Delivery lacks original intent.");
    // Re-read the pinned files and directory names to reject a concurrent writer.
    for (const [path, bytes] of snapshots) {
      const f = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
      try {
        const stat = await f.stat();
        if (!stat.isFile() || stat.size !== bytes.length || !bytes.equals(await f.readFile()))
          fail("integrity", "Queue changed while pinning.");
      } finally {
        await f.close();
      }
    }
    for (const [folder, entries] of groups)
      if (JSON.stringify((await readdir(join(directory, folder))).sort()) !== JSON.stringify(entries))
        fail("integrity", "Queue entries changed.");
    if (JSON.stringify((await readdir(directory)).sort()) !== JSON.stringify(rootNames))
      fail("integrity", "Queue ownership changed.");
    let closed = false,
      closing: Promise<void> | undefined;
    const active = new Set<Promise<unknown>>();
    const guard = <T>(fn: () => T): CaptureHistoryResult<T> => {
      try {
        if (closed) fail("closed", "Queue reader closed.");
        return { status: "available", value: structuredClone(fn()) };
      } catch (e) {
        return failure(e);
      }
    };
    const get = (ref: string) => {
      const value = records.get(ref);
      if (!value) fail("missing", "Original intent not selected or missing.");
      return value;
    };
    return {
      status: "available",
      value: {
        source: {
          directory,
          target,
          snapshotId: "sha256:" + digest(JSON.stringify([...snapshots].map(([p, b]) => [p, digest(b)]))),
        },
        associations: () => guard(() => [...selected.values()]),
        list: () => guard(() => [...records.keys()]),
        inspect: (ref) => guard(() => get(ref)),
        observe(ref, receipts) {
          const record = guard(() => get(ref));
          if (record.status !== "available") return Promise.resolve(record);
          const work = (async () => {
            try {
              const delivery = record.value.delivery;
              const original = delivery?.ready.connection.target;
              if (!original) fail("invalid", "Receipt observation requires the original confirmed full target.");
              if (canonical(receipts.target) !== canonical(original))
                fail("invalid", "Receipt original target differs.");
              if (!delivery)
                return {
                  status: "available" as const,
                  value: {
                    record: record.value,
                    provider: {
                      state: "unknown" as const,
                      reason: "Original intent has no confirmed command; no dispatch is inferred.",
                    },
                  },
                };
              const key = {
                operation: "submitCapture" as const,
                projectId: original.projectId,
                actorId: original.actor.actorId,
                clientMutationId: delivery.ready.request.clientMutationId,
              };
              const provider = await receipts.lookup(key);
              if (provider.state === "recorded") {
                const valid = input.verifyReceipt(
                  delivery.phase === "ready" ? delivery.ready.request : delivery.request,
                  provider.receipt,
                  original,
                );
                if (!valid.ok) fail("integrity", valid.error.message);
              }
              return { status: "available" as const, value: structuredClone({ record: record.value, provider }) };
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
