/** @aiPurpose Bind original identities and bounded closed copies independently of old writable configuration. */
import { readFile, realpath, lstat } from "node:fs/promises";
import { isAbsolute } from "node:path";
import { profiles, record } from "../validation.js";
import { validateTransportLimits } from "../transport.js";
import type { BrowserHostOptions, BrowserProjectProfile } from "../shared-contracts.js";
import type { IntentHistoryLimits } from "@dancingai/feedback/intent-history";
import type { OpenFeedbackHistory } from "@dancingai/feedback/history-reading/node";
import type { RecoveryFamily } from "./contracts.js";
export type NativeRecoveryConfiguration = Pick<BrowserHostOptions, "extensionId" | "limits" | "transport"> & {
  schemaVersion: "harness.native-recovery/2";
  runtimeExecutable: string;
  profiles: readonly (BrowserProjectProfile & {
    copies: {
      intents: Partial<Record<RecoveryFamily, string>>;
      history?: { sourceId: string; dataDirectory: string; limits: NonNullable<OpenFeedbackHistory["limits"]> };
    };
    intentLimits: IntentHistoryLimits;
  })[];
};
export function validateRecoveryConfiguration(raw: unknown): NativeRecoveryConfiguration {
  const input = record(raw, ["schemaVersion", "runtimeExecutable", "extensionId", "limits", "transport", "profiles"]);
  if (
    input.schemaVersion !== "harness.native-recovery/2" ||
    typeof input.runtimeExecutable !== "string" ||
    !isAbsolute(input.runtimeExecutable) ||
    typeof input.extensionId !== "string" ||
    !/^[a-p]{32}$/.test(input.extensionId)
  )
    throw new TypeError("Explicit native recovery v2 configuration required");
  const limits = Object.freeze({
      ...record(input.limits, [
        "maxMetadataBytes",
        "maxBinaryBytes",
        "maxInFlight",
        "requestTimeoutMs",
        "closeTimeoutMs",
      ]),
    }) as unknown as NativeRecoveryConfiguration["limits"],
    transport = validateTransportLimits(input.transport as NativeRecoveryConfiguration["transport"], limits);
  if (!Array.isArray(input.profiles)) throw new TypeError("Recovery profiles required");
  const selected = input.profiles.map((raw) => {
    const p = record(raw, ["id", "label", "target", "copies", "intentLimits"]),
      profile = profiles([{ id: p.id, label: p.label, target: p.target }])[0]!,
      copies = record(p.copies, ["intents", "history"]),
      intents = record(copies.intents, ["registration", "review", "native"]);
    if (
      !isAbsolute(profile.target.dataDir) ||
      Object.values(intents).some((path) => typeof path !== "string" || !isAbsolute(path))
    )
      throw new TypeError("Original target and read copies require absolute paths");
    const budget = record(p.intentLimits, ["maxFileBytes", "maxTotalBytes", "maxEntries"]);
    if (
      Object.values(budget).length !== 3 ||
      Object.values(budget).some((n) => !Number.isSafeInteger(n) || Number(n) < 1)
    )
      throw new TypeError("Finite intent limits required");
    let history: NativeRecoveryConfiguration["profiles"][number]["copies"]["history"];
    if (copies.history !== undefined) {
      const h = record(copies.history, ["sourceId", "dataDirectory", "limits"]);
      if (typeof h.sourceId !== "string" || typeof h.dataDirectory !== "string" || !isAbsolute(h.dataDirectory))
        throw new TypeError("Explicit history copy required");
      history = {
        sourceId: h.sourceId,
        dataDirectory: h.dataDirectory,
        limits: record(h.limits, ["metadataBytes", "records", "commits", "evidenceBytes"]),
      };
    }
    return {
      ...profile,
      copies: { intents: intents as Partial<Record<RecoveryFamily, string>>, ...(history ? { history } : {}) },
      intentLimits: budget as IntentHistoryLimits,
    };
  });
  profiles(selected.map(({ id, label, target }) => ({ id, label, target })));
  return {
    schemaVersion: "harness.native-recovery/2",
    runtimeExecutable: input.runtimeExecutable,
    extensionId: input.extensionId,
    limits,
    transport,
    profiles: selected,
  };
}
export async function readRecoveryConfiguration(path: string, origin: string): Promise<NativeRecoveryConfiguration> {
  if (!isAbsolute(path)) throw new TypeError("Absolute recovery configuration required");
  const info = await lstat(path);
  if (!info.isFile() || info.isSymbolicLink() || info.size > 1048576)
    throw new TypeError("Bounded real configuration required");
  const config = validateRecoveryConfiguration(JSON.parse(await readFile(path, "utf8")));
  if (
    origin !== `chrome-extension://${config.extensionId}/` ||
    !/^24\.(?:2[1-9]|[3-9]\d|\d{3,})\.\d+$/.test(process.versions.node) ||
    process.versions.electron ||
    (await realpath(config.runtimeExecutable)) !== (await realpath(process.execPath))
  )
    throw new TypeError("Original extension or standalone Node24 identity differs");
  return config;
}
