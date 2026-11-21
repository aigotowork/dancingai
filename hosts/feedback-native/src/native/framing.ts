/** @aiPurpose Implements finite Chrome native stdio framing without allocating untrusted declared lengths. */
import type { Readable, Writable } from "node:stream";
import { endianness } from "node:os";
import type { NativeJsonChannel } from "../transport.js";

/** @aiPurpose Adapts native-endian length-prefixed UTF-8 JSON streams. @aiUsage stdout is exclusively framed protocol; reject malformed, partial and excess packets and release only these stream listeners. */
export function createStdioChannel(input: Readable, output: Writable, maxPacketBytes: number, timeoutMs: number): NativeJsonChannel {
  if (!Number.isSafeInteger(maxPacketBytes) || maxPacketBytes < 1 || maxPacketBytes > 1_048_576 || !Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 2_147_483_647) throw new TypeError("Invalid native framing policy");
  const little = endianness() === "LE", header = Buffer.alloc(4);
  let headerOffset = 0, body: Buffer | undefined, bodyOffset = 0, stopped = false, queued = 0, timer: ReturnType<typeof setTimeout> | undefined;
  let tail = Promise.resolve();
  const messages = new Set<(value: unknown) => void>(), closures = new Set<() => void>();
  const close = () => {
    if (stopped) return;
    stopped = true; if (timer) clearTimeout(timer);
    body = undefined;
    input.off("data", receive); input.off("end", close); input.off("error", close); output.off("error", close);
    input.pause();
    for (const listener of closures) listener();
    messages.clear(); closures.clear();
  };
  const receive = (chunk: Buffer) => {
    try {
      let offset = 0;
      while (offset < chunk.length && !stopped) {
        timer ??= setTimeout(close, timeoutMs);
        if (!body) {
          const count = Math.min(4 - headerOffset, chunk.length - offset);
          chunk.copy(header, headerOffset, offset, offset + count); headerOffset += count; offset += count;
          if (headerOffset < 4) continue;
          const length = little ? header.readUInt32LE() : header.readUInt32BE();
          if (length < 1 || length > maxPacketBytes) throw new TypeError("Native frame exceeds packet budget");
          body = Buffer.allocUnsafe(length); bodyOffset = 0;
        }
        const count = Math.min(body.length - bodyOffset, chunk.length - offset);
        chunk.copy(body, bodyOffset, offset, offset + count); bodyOffset += count; offset += count;
        if (bodyOffset === body.length) {
          const value: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(body));
          body = undefined; headerOffset = 0; clearTimeout(timer); timer = undefined;
          for (const listener of messages) listener(value);
        }
      }
    } catch { close(); }
  };
  input.on("data", receive); input.once("end", close); input.once("error", close); output.on("error", close);
  return {
    send(value) {
      if (stopped) return Promise.reject(new Error("Native stdio channel closed"));
      const bytes = Buffer.from(JSON.stringify(value), "utf8");
      if (!bytes.length || bytes.length > maxPacketBytes || queued + bytes.length > maxPacketBytes * 4) return Promise.reject(new TypeError("Native write queue exceeds budget"));
      const frame = Buffer.allocUnsafe(bytes.length + 4);
      if (little) frame.writeUInt32LE(bytes.length); else frame.writeUInt32BE(bytes.length);
      bytes.copy(frame, 4); queued += bytes.length;
      const written = tail.then(() => new Promise<void>((resolve, reject) => {
        if (stopped) { reject(new Error("Native channel closed before write")); return; }
        const deadline = setTimeout(() => { close(); reject(new Error("Native stdio write deadline expired")); }, timeoutMs);
        output.write(frame, error => { clearTimeout(deadline); if (error) { close(); reject(error); } else resolve(); });
      })).finally(() => { queued -= bytes.length; });
      tail = written.catch(() => {}); return written;
    },
    onMessage(listener) { messages.add(listener); return () => { messages.delete(listener); }; },
    onClose(listener) { if (stopped) queueMicrotask(listener); else closures.add(listener); return () => { closures.delete(listener); }; },
    close,
  };
}
