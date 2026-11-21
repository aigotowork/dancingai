/** @aiPurpose Carries complete Client and Product control messages over finite acknowledged native JSON fragments. */
import type { BridgeLimits, BridgePeer } from "@dancingai/feedback/clients/bridge";
import type { BrowserTransportLimits } from "./shared-contracts.js";
import { base64, decodeLogical, encodeLogical, unbase64 } from "./codec.js";

/** @aiPurpose Owns one native JSON channel beneath logical fragmentation. @aiUsage Close is terminal and never reconnects or resends; send acknowledges only local write admission. */
export type NativeJsonChannel = BridgePeer & { close(): void };
/** @aiPurpose Reports terminal fragmentation state independently of Client/provider close acknowledgement. @aiUsage Await Client close before closing a healthy transport. */
export type NativeLogicalPeer = NativeJsonChannel & { readonly closed: Promise<void>; readonly error: Error | undefined };

const protocol = "icomment.browser-native/1";
const utf8 = new TextEncoder();
const integer = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n >= 0;

/** @aiPurpose Validates explicit two-way resource budgets before opening a channel. @aiUsage Packet policy is capped below Chrome’s native-output limit and must fit its base64 fragment. */
export function validateTransportLimits(value: BrowserTransportLimits, bridge: BridgeLimits): BrowserTransportLimits {
  const keys = ["maxPacketBytes", "fragmentBytes", "maxEncodedFrameBytes", "maxQueuedBytes", "maxQueuedFrames", "partialTimeoutMs"] as const;
  if (!value || Object.keys(value).length !== keys.length || keys.some(key => !integer(value[key]) || value[key] < 1)) throw new TypeError("Explicit finite transport limits required");
  if (value.maxPacketBytes > 1_048_576 || Math.ceil(value.fragmentBytes / 3) * 4 + 512 > value.maxPacketBytes || value.maxQueuedBytes < value.maxEncodedFrameBytes || value.partialTimeoutMs > 2_147_483_647) throw new TypeError("Incompatible native packet/queue policy");
  const bridgeKeys = ["maxMetadataBytes", "maxBinaryBytes", "maxInFlight", "requestTimeoutMs", "closeTimeoutMs"] as const;
  if (!bridge || Object.keys(bridge).length !== bridgeKeys.length || bridgeKeys.some(key => !integer(bridge[key]) || bridge[key] < 1) || bridge.requestTimeoutMs > 2_147_483_647 || bridge.closeTimeoutMs > 2_147_483_647) throw new TypeError("Explicit finite bridge limits required");
  if (bridge.maxBinaryBytes < 8 * 1024 * 1024 || value.maxEncodedFrameBytes < Math.ceil(bridge.maxBinaryBytes / 3) * 4 + bridge.maxMetadataBytes * 6) throw new TypeError("Policy must carry full 8 MiB acquired images plus bounded encoded metadata");
  return Object.freeze({ ...value });
}

/** @aiPurpose Serializes lossless logical frames with one partial receive and one acknowledged outgoing fragment. @aiUsage The browser chooses a fresh generation; a native peer adopts it once, then rejects duplicates, old generations and all excess explicitly. */
export function createNativeLogicalPeer(channel: NativeJsonChannel, supplied: BrowserTransportLimits, bridge: BridgeLimits, initialGeneration?: string): NativeLogicalPeer {
  const limits = validateTransportLimits(supplied, bridge);
  let generation = initialGeneration, nextSend = 0, nextReceive = 1, stopped = false, queuedBytes = 0, failure: Error | undefined;
  const messages = new Set<(message: unknown) => void>(), closures = new Set<() => void>();
  let resolveClosed!: () => void;
  const closed = new Promise<void>(resolve => { resolveClosed = resolve; });
  type Waiting = { bytes: Uint8Array; id: number; resolve(): void; reject(error: Error): void };
  const queue: Waiting[] = [];
  let sending = false, ack: { id: number; sequence: number; resolve(): void; reject(error: Error): void; timer: ReturnType<typeof setTimeout> } | undefined;
  let partial: { id: number; count: number; sequence: number; bytes: Uint8Array; offset: number; timer: ReturnType<typeof setTimeout> } | undefined;
  let offMessage = () => {}, offClose = () => {};
  const finish = (error?: unknown) => {
    if (stopped) return;
    stopped = true; failure = error instanceof Error ? error : error === undefined ? undefined : new Error(String(error));
    if (partial) clearTimeout(partial.timer);
    partial = undefined;
    if (ack) { clearTimeout(ack.timer); ack.reject(failure ?? new Error("Native channel closed")); ack = undefined; }
    for (const waiting of queue.splice(0)) waiting.reject(failure ?? new Error("Native channel closed"));
    queuedBytes = 0; offMessage(); offClose();
    try { channel.close(); } finally {
      for (const listener of closures) listener();
      closures.clear(); messages.clear(); resolveClosed();
    }
  };
  const packet = async (value: unknown) => {
    if (stopped) throw failure ?? new Error("Native channel closed");
    const text = JSON.stringify(value);
    if (utf8.encode(text).length > limits.maxPacketBytes) throw new TypeError("Native packet budget exceeded");
    await channel.send(value);
  };
  const pump = async () => {
    if (sending || stopped) return;
    sending = true;
    try {
      while (queue.length && !stopped) {
        const waiting = queue[0]!, count = Math.ceil(waiting.bytes.length / limits.fragmentBytes);
        for (let sequence = 0; sequence < count; sequence++) {
          const acknowledged = new Promise<void>((resolve, reject) => {
            ack = { id: waiting.id, sequence, resolve, reject, timer: setTimeout(() => finish(new Error("Native fragment acknowledgement deadline expired")), limits.partialTimeoutMs) };
          });
          const value = { v: protocol, g: generation, k: "part", id: waiting.id, s: sequence, n: count, total: waiting.bytes.length, data: base64(waiting.bytes.subarray(sequence * limits.fragmentBytes, (sequence + 1) * limits.fragmentBytes)) };
          try { await Promise.all([packet(value), acknowledged]); }
          catch (error) { finish(error); return; }
        }
        if (stopped) return;
        queue.shift(); queuedBytes -= waiting.bytes.length; waiting.resolve();
      }
    } finally { sending = false; }
  };
  const receive = (raw: unknown) => {
    if (stopped) return;
    try {
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new TypeError("Malformed native packet");
      const value = raw as Record<string, unknown>;
      if (utf8.encode(JSON.stringify(value)).length > limits.maxPacketBytes || value.v !== protocol || typeof value.g !== "string" || !/^[a-f0-9-]{36}$/.test(value.g)) throw new TypeError("Unsupported native envelope");
      if (generation === undefined && value.k === "part" && value.id === 1 && value.s === 0) generation = value.g;
      if (value.g !== generation) throw new TypeError("Native generation differs");
      if (value.k === "ack") {
        if (Object.keys(value).length !== 5 || !ack || value.id !== ack.id || value.s !== ack.sequence) throw new TypeError("Unexpected or duplicate fragment acknowledgement");
        const waiting = ack; ack = undefined; clearTimeout(waiting.timer); waiting.resolve(); return;
      }
      if (value.k !== "part" || Object.keys(value).length !== 8 || !integer(value.id) || !integer(value.s) || !integer(value.n) || !integer(value.total) || value.total < 1 || value.total > limits.maxEncodedFrameBytes || value.n !== Math.ceil(value.total / limits.fragmentBytes)) throw new TypeError("Malformed or oversized fragment");
      if (!partial) {
        if (value.id !== nextReceive || value.s !== 0) throw new TypeError("Duplicate or out-of-order logical frame");
        partial = { id: value.id, count: value.n, sequence: 0, bytes: new Uint8Array(value.total), offset: 0, timer: setTimeout(() => finish(new Error("Partial logical frame deadline expired")), limits.partialTimeoutMs) };
      }
      const current = partial;
      if (value.id !== current.id || value.s !== current.sequence || value.n !== current.count || value.total !== current.bytes.length) throw new TypeError("Out-of-order fragment");
      const remaining = Math.min(limits.fragmentBytes, current.bytes.length - current.offset), bytes = unbase64(value.data, remaining);
      if (bytes.length !== remaining) throw new TypeError("Fragment length differs");
      current.bytes.set(bytes, current.offset); current.offset += bytes.length; current.sequence++;
      let message: unknown, complete = false;
      if (current.sequence === current.count) {
        clearTimeout(current.timer); partial = undefined; nextReceive++;
        message = decodeLogical(current.bytes, bridge, limits.maxEncodedFrameBytes); complete = true;
      }
      void packet({ v: protocol, g: generation, k: "ack", id: value.id, s: value.s }).catch(finish);
      if (complete) for (const listener of messages) listener(message);
    } catch (error) { finish(error); }
  };
  offMessage = channel.onMessage(receive); offClose = channel.onClose(() => finish(new Error("Native channel terminated")));
  return {
    send(value) {
      if (stopped || !generation) return Promise.reject(failure ?? new Error("Native generation unavailable"));
      let bytes: Uint8Array;
      try {
        if (queue.length >= limits.maxQueuedFrames || nextSend >= Number.MAX_SAFE_INTEGER) throw new TypeError("Native queued frame limit exceeded");
        bytes = encodeLogical(value, bridge, limits.maxEncodedFrameBytes);
        if (queuedBytes + bytes.length > limits.maxQueuedBytes) throw new TypeError("Native queued byte budget exceeded");
      } catch (error) { return Promise.reject(error); }
      queuedBytes += bytes.length;
      return new Promise<void>((resolve, reject) => { queue.push({ bytes, id: ++nextSend, resolve, reject }); void pump(); });
    },
    onMessage(listener) { messages.add(listener); return () => { messages.delete(listener); }; },
    onClose(listener) { if (stopped) queueMicrotask(listener); else closures.add(listener); return () => { closures.delete(listener); }; },
    close: () => finish(), closed, get error() { return failure; },
  };
}
