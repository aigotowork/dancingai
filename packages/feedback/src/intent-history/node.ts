/** @aiPurpose Read exact Product plans or finite original action directories without writable application dependencies. */
import { lstat, open, realpath, opendir } from "node:fs/promises";
import { constants } from "node:fs";
import { isAbsolute, dirname, join, basename } from "node:path";
import { createHash } from "node:crypto";
import { canonicalJson, isJsonObject, isJsonValue, parseContract, asProjectId } from "../model/index.js";
import { parseClientCommandResult } from "../clients/index.js";
import { checkPlanFamily } from "./families.js";
import { parsePlan, operations } from "./plan-codec.js";
import type { ActionPlanInspection, ProductPlanOperation } from "./plan-codec.js";
import { commandKey } from "./command-values.js";
import type {
  InspectProductPlan,
  IntentHistoryFailure,
  IntentHistoryLimits,
  IntentHistoryResult,
  IntentHistoryTarget,
  ProductPlanHistory,
  ProductIntentHistory,
} from "./index.js";
const json = (value: unknown) => {
  if (!isJsonValue(value)) throw new TypeError("Original plan must contain only JSON values.");
  return canonicalJson(value);
};
class ReadFailure extends Error {
  constructor(
    readonly reason: IntentHistoryFailure["reason"],
    message: string,
  ) {
    super(message);
  }
}
function fail(reason: IntentHistoryFailure["reason"], message: string): never {
  throw new ReadFailure(reason, message);
}
const failure = (error: unknown): IntentHistoryFailure => ({
  status: "unavailable",
  reason:
    error instanceof ReadFailure
      ? error.reason
      : error instanceof Error && "code" in error && error.code === "ENOENT"
        ? "missing"
        : "integrity",
  message: error instanceof Error ? error.message : String(error),
});
const sha = (value: string) => `sha256:${createHash("sha256").update(value).digest("hex")}`;
function limits(input: IntentHistoryLimits) {
  if (
    !input ||
    [input.maxEntries, input.maxFileBytes, input.maxTotalBytes].some((value) => !Number.isSafeInteger(value) || value < 1) ||
    input.maxFileBytes > 67108864 ||
    input.maxTotalBytes > 268435456 ||
    input.maxEntries > 16384
  )
    fail("invalid", "Finite Product reader limits required.");
}
function target(input: IntentHistoryTarget): IntentHistoryTarget {
  if (
    !isAbsolute(input.dataDir) ||
    !["sqlite", "filesystem"].includes(input.backend) ||
    !parseContract("actor", input.actor).ok
  )
    fail("invalid", "Original provider/full Actor required.");
  asProjectId(input.projectId);
  return structuredClone(input);
}
async function file(path: string, maximum: number, optional = false): Promise<string | undefined> {
  try {
    const info = await lstat(path);
    if (!info.isFile() || info.isSymbolicLink()) fail("integrity", "Plan/sidecars must be regular files.");
    if (info.size > maximum) fail("limit", "Plan/sidecar exceeds byte budget.");
    const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
    try {
      const before = await handle.stat();
      if (before.dev !== info.dev || before.ino !== info.ino || before.size !== info.size)
        fail("integrity", "Plan changed before opening.");
      const bytes = await handle.readFile();
      const after = await handle.stat();
      if (
        bytes.length > maximum ||
        before.size !== after.size ||
        before.mtimeMs !== after.mtimeMs ||
        before.ctimeMs !== after.ctimeMs
      )
        fail("integrity", "Plan changed while reading.");
      return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } finally {
      await handle.close();
    }
  } catch (error) {
    if (optional && error instanceof Error && "code" in error && error.code === "ENOENT") return undefined;
    throw error;
  }
}
/** @aiPurpose Inspect one exact arbitrary plan filename and adjacent sidecars. @aiUsage Without target this validates original facts only; host must separately admit them before provider observation. No directory scan or write. */
export async function inspectProductPlan(input: InspectProductPlan): Promise<IntentHistoryResult<ProductPlanHistory>> {
  try {
    limits(input.limits);
    if (!isAbsolute(input.path)) fail("invalid", "Explicit absolute plan path required.");
    const parent = await realpath(dirname(input.path)),
      path = join(parent, basename(input.path));
    const text = await file(path, input.limits.maxFileBytes);
    if (text === undefined) fail("missing", "Original plan missing.");
    let total = Buffer.byteLength(text);
    const raw: unknown = JSON.parse(text);
    if (!isJsonObject(raw) || !operations.includes(raw.operation as ProductPlanOperation))
      fail("unsupported", "Not a Product plan operation.");
    const plan = parsePlan(raw.operation as ProductPlanOperation, raw),
      key = commandKey(plan.scope, plan.operation, plan.request.clientMutationId);
    const category = checkPlanFamily(plan);
    const original = plan.location
      ? ({
          backend: plan.location.backend ?? "sqlite",
          dataDir: plan.location.dataDir,
          ...plan.scope,
        } as IntentHistoryTarget)
      : undefined;
    if (input.target && (!original || json(original) !== json(target(input.target))))
      fail("invalid", "Original full target differs; copy path cannot replace identity.");
    const texts = new Map<string, string | undefined>([["", text]]);
    for (const suffix of [".dispatch.json", ".receipt.json", ".rejected.json"]) {
      const value = await file(path + suffix, input.limits.maxFileBytes, true);
      texts.set(suffix, value);
      total += value === undefined ? 0 : Buffer.byteLength(value);
    }
    if (total > input.limits.maxTotalBytes) fail("limit", "Plan and sidecars exceed total byte budget.");
    const dispatch = texts.get(".dispatch.json");
    if (dispatch !== undefined && json(JSON.parse(dispatch)) !== json({ key, requestSignature: plan.requestSignature }))
      fail("integrity", "Dispatch marker differs from original plan.");
    let outcome: ActionPlanInspection<ProductPlanOperation>["outcome"];
    for (const [suffix, status] of [
      [".receipt.json", "committed"],
      [".rejected.json", "rejected"],
    ] as const) {
      const content = texts.get(suffix);
      if (content === undefined) continue;
      const value: unknown = JSON.parse(content);
      if (!isJsonObject(value) || json(value.key) !== json(key) || value.requestSignature !== plan.requestSignature)
        fail("integrity", "Outcome belongs to another plan.");
      const parsed = parseClientCommandResult(key, value.result);
      if (
        !parsed.ok ||
        parsed.value.status === "unknown" ||
        parsed.value.status !== status ||
        (parsed.value.status === "committed" && parsed.value.receipt.requestSignature !== plan.requestSignature) ||
        outcome
      )
        fail("integrity", "Conflicting or invalid original outcome.");
      outcome = parsed.value;
    }
    for (const [suffix, before] of texts)
      if ((await file(path + suffix, input.limits.maxFileBytes, true)) !== before)
        fail("integrity", "Original plan/sidecar changed during read.");
    return {
      status: "available",
      value: {
        category,
        source: { path, digest: sha(json([...texts].map(([suffix, value]) => [suffix, value ?? null]))) },
        inspection: {
          plan,
          dispatch: dispatch === undefined ? "prepared" : "dispatched",
          ...(outcome ? { outcome } : {}),
        },
        key,
        ...(original ? { target: original } : {}),
      },
    };
  } catch (error) {
    return failure(error);
  }
}
/** @aiPurpose Open one existing family directory and pin every bounded original plan. @aiUsage Families retain their own layouts; CLI arbitrary files use inspectProductPlan instead. */
export async function openProductIntentHistory(input: {
  directory: string;
  extension: ".review.json" | ".registration.json" | ".native.json";
  target: IntentHistoryTarget;
  limits: IntentHistoryLimits;
}): Promise<IntentHistoryResult<ProductIntentHistory>> {
  try {
    limits(input.limits);
    const original = target(input.target);
    if (!isAbsolute(input.directory) || !(await lstat(input.directory)).isDirectory())
      fail("invalid", "Existing physical intent directory required.");
    const directory = await realpath(input.directory),
      refs = new Set<string>();
    let count = 0,
      total = 0;
    const suffixes = ["", ".dispatch.json", ".receipt.json", ".rejected.json"];
    for await (const entry of await opendir(directory)) {
      if (++count > input.limits.maxEntries) fail("limit", "Intent directory entry budget exceeded.");
      if (!entry.isFile() || entry.isSymbolicLink()) fail("integrity", "Unsupported intent directory entry.");
      const suffix = suffixes.find((value) => entry.name.endsWith(input.extension + value));
      if (suffix === undefined) fail("unsupported", "Unknown original intent family entry.");
      const reference = entry.name.slice(0, -(input.extension + suffix).length);
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(reference))
        fail("integrity", "Invalid original opaque reference.");
      total += (await lstat(join(directory, entry.name))).size;
      if (total > input.limits.maxTotalBytes) fail("limit", "Intent directory byte budget exceeded.");
      refs.add(reference);
    }
    const records = new Map<string, ProductPlanHistory>();
    for (const reference of [...refs].sort()) {
      const value = await inspectProductPlan({
        path: join(directory, reference + input.extension),
        target: original,
        limits: input.limits,
      });
      if (value.status !== "available") return value;
      if (value.value.key.clientMutationId !== reference)
        fail("integrity", "Reference differs from original mutation.");
      records.set(reference, value.value);
    }
    let closed = false,
      closing: Promise<void> | undefined;
    const active = new Set<Promise<unknown>>();
    function guard<T>(work: () => T): IntentHistoryResult<T> {
      try {
        if (closed) fail("closed", "Intent reader closed.");
        return { status: "available", value: structuredClone(work()) };
      } catch (error) {
        return failure(error);
      }
    }
    function get(reference: string) {
      const value = records.get(reference);
      if (!value) fail("missing", "Original intent missing; execution remains unknown.");
      return value;
    }
    const reader: ProductIntentHistory = {
      source: { directory, target: original },
      list: () => guard(() => [...records.values()]),
      inspect: (reference) => guard(() => get(reference)),
      observe(reference, receipts) {
        const admitted = guard(() => get(reference));
        if (admitted.status !== "available") return Promise.resolve(admitted);
        const work = (async () => {
          try {
            const record = admitted.value;
            if (json(receipts.target) !== json(original)) fail("invalid", "Receipt source original target differs.");
            const provider = await receipts.lookup(record.key);
            if (
              provider.state === "recorded" &&
              (!parseClientCommandResult(record.key, { status: "committed", receipt: provider.receipt }).ok ||
                provider.receipt.requestSignature !== record.inspection.plan.requestSignature)
            )
              fail("integrity", "Provider receipt differs from original request/key/signature.");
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
  }
}
