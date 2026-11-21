/** @aiPurpose Adapts the real Chrome native port and separates Product control from the unchanged Clients bridge. */
import type { BridgePeer } from "@dancingai/feedback/clients/bridge";
import type { BrowserNativePort } from "./shared-contracts.js";
import type { NativeJsonChannel, NativeLogicalPeer } from "./transport.js";

/** @aiPurpose Owns exactly one Chrome native port’s listeners and terminal disconnect. @aiUsage Invoke only from a trusted extension runtime; never infer process exit from disconnect. */
export function chromeNativeChannel(port: BrowserNativePort): NativeJsonChannel {
  let closed = false;
  const messages = new Set<(message: unknown) => void>(), closures = new Set<() => void>();
  const message = (value: unknown) => { for (const listener of messages) listener(value); };
  const disconnect = () => {
    if (closed) return;
    closed = true; port.onMessage.removeListener(message); port.onDisconnect.removeListener(disconnect);
    for (const listener of closures) listener();
    messages.clear(); closures.clear();
  };
  port.onMessage.addListener(message); port.onDisconnect.addListener(disconnect);
  return {
    async send(value) { if (closed) throw new Error("Native port disconnected"); port.postMessage(value); },
    onMessage(listener) { messages.add(listener); return () => { messages.delete(listener); }; },
    onClose(listener) { if (closed) queueMicrotask(listener); else closures.add(listener); return () => { closures.delete(listener); }; },
    close() { if (!closed) { disconnect(); port.disconnect(); } },
  };
}

/** @aiPurpose Keeps the canonical Client wire independent from Product acquisition/action control. @aiUsage Product control owns its own small envelope; no canonical method is interpreted or copied here. */
export function multiplex(peer: NativeLogicalPeer): {
  client: BridgePeer;
  onControl(listener: (message: unknown) => void): () => void;
  sendControl(message: unknown): Promise<void>;
} {
  const client = new Set<(message: unknown) => void>(), control = new Set<(message: unknown) => void>();
  const off = peer.onMessage(raw => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw) || Object.keys(raw).length !== 2 || !("channel" in raw) || !("value" in raw) || raw.channel !== "client" && raw.channel !== "control") { peer.close(); return; }
    for (const listener of raw.channel === "client" ? client : control) listener(raw.value);
  });
  peer.onClose(() => { off(); client.clear(); control.clear(); });
  return {
    client: { send: value => peer.send({ channel: "client", value }), onMessage(listener) { client.add(listener); return () => { client.delete(listener); }; }, onClose: listener => peer.onClose(listener) },
    onControl(listener) { control.add(listener); return () => { control.delete(listener); }; },
    sendControl: value => peer.send({ channel: "control", value }),
  };
}
