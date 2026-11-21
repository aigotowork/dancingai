/** @aiPurpose Read pinned original plans and separately selected receipts without old application/provider acquisition. */
import { openProductIntentHistory } from "@dancingai/feedback/intent-history/node";
import { observeHistoryReceipt } from "@dancingai/feedback/intent-history";
import type { ProductIntentHistory, IntentHistoryResult } from "@dancingai/feedback/intent-history";
import { openFeedbackHistory } from "@dancingai/feedback/history-reading/node";
import type { FeedbackHistoryReader } from "@dancingai/feedback/history-reading";
import { parseClientReceiptLookup } from "@dancingai/feedback/clients";
import type { CommandKey, Commands } from "@dancingai/feedback/clients";
import { createNativeLogicalPeer } from "../transport.js";
import type { NativeJsonChannel } from "../transport.js";
import { equal, record } from "../validation.js";
import { fileFailure, fileWireValue } from "../current/protocol.js";
import type { NativeFileResult } from "../current/contracts.js";
import { validateRecoveryConfiguration } from "./configuration.js";
import type { NativeRecoveryConfiguration } from "./configuration.js";
import type { RecoveryFamily } from "./contracts.js";
const unwrap = <T>(value: IntentHistoryResult<T>): T => {
  if (value.status !== "available") throw new Error(`${value.reason}: ${value.message}`);
  return value.value;
};
export async function serveNativeRecovery(
  channel: NativeJsonChannel,
  supplied: NativeRecoveryConfiguration,
  origin: string,
): Promise<NativeFileResult<void>> {
  const config = validateRecoveryConfiguration(supplied);
  if (origin !== `chrome-extension://${config.extensionId}/`) {
    channel.close();
    return fileFailure("Recovery extension differs");
  }
  const peer = createNativeLogicalPeer(channel, config.transport, config.limits),
    readers = new Map<RecoveryFamily, ProductIntentHistory>(),
    active = new Set<Promise<unknown>>();
  let history: FeedbackHistoryReader | undefined,
    profile: NativeRecoveryConfiguration["profiles"][number] | undefined,
    state: "initial" | "opening" | "ready" | "closing" = "initial",
    lastId = 0,
    opening = Promise.resolve(),
    closing: Promise<NativeFileResult<void>> | undefined,
    finish!: (r: NativeFileResult<void>) => void;
  const done = new Promise<NativeFileResult<void>>((resolve) => (finish = resolve)),
    timer = setTimeout(() => peer.close(), config.limits.requestTimeoutMs);
  const send = async (id: number, result: NativeFileResult<unknown>) => {
    try {
      await peer.send({ kind: "recovery-result/2", id, result: fileWireValue(result) });
    } catch {
      peer.close();
    }
  };
  const close = () =>
    (closing ??= (async () => {
      state = "closing";
      clearTimeout(timer);
      try {
        await opening;
        await Promise.allSettled([...active]);
        await Promise.all([...readers.values()].map((r) => r.close()));
        await history?.close();
        return { ok: true as const, value: undefined };
      } catch (e) {
        return fileFailure(String(e));
      }
    })());
  peer.onClose(() => {
    void close().then(finish);
  });
  const lookup = async <K extends keyof Commands>(key: CommandKey<K>) => {
    if (!profile) throw new Error("Original profile missing");
    const checked = parseClientReceiptLookup(key, { status: "not-found", key });
    if (!checked.ok || key.projectId !== profile.target.projectId || key.actorId !== profile.target.actor.actorId)
      throw new Error("Receipt key differs from original target");
    return history
      ? observeHistoryReceipt(history, profile.target, key)
      : {
          state: "unavailable" as const,
          reason: "No closed provider copy selected; original execution remains unresolved.",
        };
  };
  const acquire = async (id: number, raw: unknown) => {
    try {
      const value = record(raw, ["profileId", "target", "limits", "transport"]);
      profile = config.profiles.find((p) => p.id === value.profileId);
      if (
        !profile ||
        !equal(profile.target, value.target as object) ||
        !equal(config.limits, value.limits as object) ||
        !equal(config.transport, value.transport as object)
      )
        throw new Error("Original recovery profile/target/policy differs");
      for (const [family, directory] of Object.entries(profile.copies.intents)) {
        const extension =
          family === "registration" ? ".registration.json" : family === "review" ? ".review.json" : ".native.json";
        readers.set(
          family as RecoveryFamily,
          unwrap(
            await openProductIntentHistory({
              directory,
              extension,
              target: profile.target,
              limits: profile.intentLimits,
            }),
          ),
        );
      }
      if (profile.copies.history) {
        const h = await openFeedbackHistory({
          ...profile.copies.history,
          backend: profile.target.backend,
          projectId: profile.target.projectId,
        });
        if (h.status !== "available") throw new Error(`${h.reason}: ${h.description}`);
        history = h.value;
      }
      if (state !== "opening") return;
      state = "ready";
      clearTimeout(timer);
      await send(id, { ok: true, value: profile.target });
    } catch (e) {
      await send(id, fileFailure(String(e)));
      peer.close();
    }
  };
  const call = async (raw: unknown) => {
    const input = record(raw, ["method", "args"]);
    if (!Array.isArray(input.args) || input.args.length > 2) throw new Error("Finite readonly arguments required");
    const [family, reference] = input.args;
    if (input.method === "lookupReceipt") return lookup(family);
    if (
      !["list", "inspect", "observe"].includes(String(input.method)) ||
      !["registration", "review", "native"].includes(String(family))
    )
      throw new Error("Unsupported readonly recovery operation");
    const reader = readers.get(family);
    if (!reader) throw new Error("Original intent family copy not configured");
    if (input.method === "list")
      return unwrap(reader.list()).map((record) => ({ reference: record.key.clientMutationId, record }));
    if (typeof reference !== "string") throw new Error("Original opaque reference required");
    if (input.method === "inspect") return unwrap(reader.inspect(reference));
    return unwrap(await reader.observe(reference, { target: profile!.target, lookup }));
  };
  peer.onMessage((raw) => {
    try {
      const input = record(raw, ["kind", "id", "method", "input"]);
      if (input.kind !== "recovery-request/2" || !Number.isSafeInteger(input.id) || Number(input.id) <= lastId)
        throw new Error("Invalid/repeated recovery request");
      const id = (lastId = Number(input.id));
      if (input.method === "profiles" && state === "initial") {
        const policy = record(input.input, ["limits", "transport"]);
        if (!equal(policy.limits as object, config.limits) || !equal(policy.transport as object, config.transport))
          throw new Error("Recovery policy differs");
        void send(id, { ok: true, value: config.profiles.map(({ id, label, target }) => ({ id, label, target })) });
        return;
      }
      if (input.method === "acquire" && state === "initial") {
        state = "opening";
        opening = acquire(id, input.input);
        return;
      }
      if (input.method === "close") {
        void close().then(async (r) => {
          await send(id, r);
          peer.close();
          finish(r);
        });
        return;
      }
      if (input.method !== "call" || state !== "ready" || active.size >= config.limits.maxInFlight) {
        void send(id, fileFailure("Readonly session unavailable"));
        return;
      }
      const work = call(input.input);
      active.add(work);
      void work
        .then(
          (value) => send(id, { ok: true, value }),
          (error) => send(id, fileFailure(String(error))),
        )
        .finally(() => active.delete(work));
    } catch {
      peer.close();
    }
  });
  return done;
}
