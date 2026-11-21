/** @aiPurpose Offer browser-safe native file discovery and one immutable session. */
import { chromeNativeChannel } from "../channel.js";
import { createNativeLogicalPeer, validateTransportLimits } from "../transport.js";
import { equal, record, profiles, target } from "../validation.js";
import { fileFailure } from "../current/protocol.js";
import type { BrowserRecoveryHost, BrowserRecoverySession } from "./contracts.js";
import type { BrowserHostOptions as NativeFileHostOptions } from "../shared-contracts.js";
import type { NativeFileResult } from "../current/contracts.js";

/** @aiPurpose Connect trusted extension UI directly to explicitly configured current roots. @aiUsage No reconnect or mutation retry; unknown returns original attempt facts for explicit readback. */
export function createBrowserRecoveryPort(options: NativeFileHostOptions): BrowserRecoveryHost {
  if (
    !/^[a-p]{32}$/.test(options.extensionId) ||
    options.runtime.id !== options.extensionId ||
    !/^[a-z0-9_]+(?:\.[a-z0-9_]+)*$/.test(options.nativeHostName)
  )
    throw new TypeError("Explicit native extension identity required");
  const limits = Object.freeze({ ...options.limits }),
    transport = validateTransportLimits(options.transport, limits);
  const connectNative = options.runtime.connectNative.bind(options.runtime),
    name = options.nativeHostName;
  function connect() {
    const sessionId = crypto.randomUUID(),
      controller = new AbortController();
    const peer = createNativeLogicalPeer(chromeNativeChannel(connectNative(name)), transport, limits, sessionId);
    let nextId = 0,
      admitting = true;
    const pending = new Map<number, { done(value: NativeFileResult<unknown>): void; lost(message: string): void }>();
    peer.onClose(() => {
      admitting = false;
      controller.abort();
      for (const value of [...pending.values()]) value.lost("Native channel ended");
    });
    peer.onMessage((raw) => {
      try {
        const value = record(raw, ["kind", "id", "result"]);
        if (
          value.kind !== "recovery-result/2" ||
          !Number.isSafeInteger(value.id) ||
          Number(value.id) < 1 ||
          Number(value.id) > nextId
        )
          throw new TypeError("Invalid current reply");
        const result = value.result as NativeFileResult<unknown>;
        if (
          !result ||
          typeof result.ok !== "boolean" ||
          (!result.ok &&
            (!result.error ||
              typeof result.error.message !== "string" ||
              !["none", "unknown"].includes(result.error.effect)))
        )
          throw new TypeError("Invalid current result");
        pending.get(Number(value.id))?.done(result);
      } catch {
        peer.close();
      }
    });
    const request = (method: string, input: unknown): Promise<NativeFileResult<unknown>> => {
      if (!admitting || pending.size >= limits.maxInFlight)
        return Promise.resolve(fileFailure("Native admission closed or at capacity"));
      const id = ++nextId;
      return new Promise((resolve) => {
        const done = (result: NativeFileResult<unknown>) => {
          if (!pending.delete(id)) return;
          clearTimeout(timer);
          resolve(result);
        };
        const lost = (message: string) => {
          const result = fileFailure(`${message}; read original results explicitly, never replay`, "none");
          done(result);
        };
        const timer = setTimeout(
          () => {
            lost("Native request deadline");
            peer.close();
          },
          method === "close" ? limits.closeTimeoutMs + limits.requestTimeoutMs : limits.requestTimeoutMs,
        );
        pending.set(id, { done, lost });
        void peer.send({ kind: "recovery-request/2", id, method, input }).catch(() => {
          lost("Native send failed after possible dispatch");
          peer.close();
        });
      });
    };
    return {
      peer,
      controller,
      request,
      stop: () => {
        admitting = false;
      },
    };
  }
  return {
    async listProfiles() {
      let connection: ReturnType<typeof connect> | undefined;
      try {
        connection = connect();
        const result = await connection.request("profiles", { limits, transport });
        return result.ok ? { ok: true, value: profiles(result.value) } : result;
      } catch (error) {
        return fileFailure(String(error));
      } finally {
        connection?.peer.close();
      }
    },
    async acquire(raw) {
      let connection: ReturnType<typeof connect> | undefined,
        acquired = false;
      try {
        const profile = profiles([raw])[0]!;
        connection = connect();
        const result = await connection.request("acquire", {
          profileId: profile.id,
          target: profile.target,
          limits,
          transport,
        });
        if (!result.ok) return result;
        if (!equal(target(result.value), profile.target)) return fileFailure("Acquired current root differs");
        const owned = connection;
        let closing: Promise<NativeFileResult<void>> | undefined;
        const session: BrowserRecoverySession = {
          target: profile.target,
          invalidated: owned.controller.signal,
          call: ((method, ...args) => owned.request("call", { method, args })) as BrowserRecoverySession["call"],
          close: () =>
            (closing ??= (async () => {
              const result = owned.request("close", null);
              owned.stop();
              try {
                return (await result) as NativeFileResult<void>;
              } finally {
                owned.peer.close();
              }
            })()),
        };
        if (owned.controller.signal.aborted) return fileFailure("Native session ended during acquisition");
        acquired = true;
        return { ok: true, value: Object.freeze(session) };
      } catch (error) {
        return fileFailure(String(error));
      } finally {
        if (!acquired) connection?.peer.close();
      }
    },
  };
}
