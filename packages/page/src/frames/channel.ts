/** Own one revocable MessagePort, bounded requests and non-replayed responses. */
import { record } from "./protocol.js";
export function createFrameChannel(port: MessagePort, notify: (value: Record<string, unknown>) => void,
  serve?: (action: string, value: unknown) => Promise<unknown>, onClose: () => void = () => {}, maxBytes = 1_048_576) {
  const withinLimit = (value: unknown) => {try {return JSON.stringify(value).length <= maxBytes;} catch {return false;}};
  let closed = false, sequence = 0, executing = 0, lastCall = 0;
  const pending = new Map<number, { resolve(value: unknown): void; reject(error: Error): void; timer: ReturnType<typeof setTimeout> }>();
  const send = (value: unknown) => {
    if (closed) throw new Error("Frame is unavailable");
    if (!withinLimit(value)) throw new Error(`Frame response exceeds the ${maxBytes} byte limit`);
    port.postMessage(value);
  };
  port.onmessage = async ({ data }) => {
    if (closed || !record(data) || !withinLimit(data)) return;
    if (data.kind === "close") { close(false); return; }
    if (data.kind === "reply" && Number.isSafeInteger(data.id)) {
      const entry = pending.get(Number(data.id));
      if (!entry) return;
      pending.delete(Number(data.id)); clearTimeout(entry.timer);
      if (data.ok === true) entry.resolve(data.value);
      else entry.reject(new Error(typeof data.error === "string" ? data.error.slice(0, 180) : "Frame request failed"));
    } else if (data.kind === "call" && serve && Number.isSafeInteger(data.id) && typeof data.action === "string") {
      if (Number(data.id) <= lastCall) return;
      lastCall = Number(data.id);
      if (executing >= 32) { send({ kind: "reply", id: data.id, ok: false, error: "Frame request limit reached" }); return; }
      executing++;
      try { const value = await serve(data.action, data.value); send({kind: "reply", id: data.id, ok: true, value}); }
      catch (error) { if (!closed) send({kind: "reply", id: data.id, ok: false, error: error instanceof Error ? error.message.slice(0, 180) : "Frame request failed"}); }
      finally { executing--; }
    } else if (data.kind === "notice") notify(data);
  };
  port.onmessageerror = () => close();
  port.start();
  function close(tellPeer = true) {
    if (closed) return;
    if (tellPeer) { try { send({kind: "close"}); } catch {} }
    closed = true;
    port.close();
    for (const entry of pending.values()) { clearTimeout(entry.timer); entry.reject(new Error("Frame is unavailable")); }
    pending.clear(); onClose();
  }
  return {
    send, close,
    call(action: string, value?: unknown, timeoutMs = 15_000): Promise<unknown> {
      if (closed || pending.size >= 32) return Promise.reject(new Error("Frame is unavailable or busy"));
      const id = ++sequence;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => { pending.delete(id); reject(new Error("Frame request timed out; no automatic replay")); close(); }, timeoutMs);
        pending.set(id, {resolve, reject, timer});
        try { send({kind: "call", id, action, value}); } catch (error) { clearTimeout(timer); pending.delete(id); reject(error); }
      });
    },
  };
}
